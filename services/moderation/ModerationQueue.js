const { BusinessService } = require('../business/BusinessService');
const { ErrorFactory, ValidationError } = require('../../utils/errors');

class ModerationQueue extends BusinessService {
  constructor() {
    super('ModerationQueue');
    this.queues = new Map();
    this.moderatorAssignments = new Map();
    this.queueMetrics = new Map();

    this.initializeQueues();
  }

  initializeQueues() {
    // Priority queues for different content types and urgency levels
    this.queues.set('critical', []);      // Immediate action required
    this.queues.set('high', []);          // Within 1 hour
    this.queues.set('medium', []);        // Within 4 hours
    this.queues.set('low', []);           // Within 24 hours
    this.queues.set('review', []);        // General review queue

    // Specialized queues
    this.queues.set('copyright', []);     // Copyright claims
    this.queues.set('legal', []);         // Legal/compliance issues
    this.queues.set('community', []);     // Community-specific issues
    this.queues.set('escalated', []);     // Escalated from auto-moderation
  }

  async addToQueue(contentId, contentType, userId, priority = 'medium', metadata = {}) {
    // Validate input
    this.validateBusinessRules({
      contentId,
      contentType,
      userId,
      priority
    }, {
      contentId: { required: true, type: 'string' },
      contentType: { required: true, enum: ['post', 'comment', 'user', 'community', 'message'] },
      userId: { required: true, type: 'string' },
      priority: { required: true, enum: ['critical', 'high', 'medium', 'low', 'review'] }
    });

    const queueItem = {
      id: `queue_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      contentId,
      contentType,
      userId,
      priority,
      metadata,
      status: 'queued',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      assignedTo: null,
      assignedAt: null,
      dueBy: this.calculateDueDate(priority),
      attempts: 0,
      maxAttempts: 3,
      tags: [],
      notes: []
    };

    // Add to appropriate queue
    const queue = this.queues.get(priority);
    if (!queue) {
      throw new ValidationError(`Invalid priority level: ${priority}`);
    }

    queue.push(queueItem);

    // Sort queue by priority and creation time
    this.sortQueue(priority);

    // Store in database
    await this.storeQueueItem(queueItem);

    // Update queue metrics
    await this.updateQueueMetrics(priority);

    // Log queue addition
    await this.logBusinessEvent('content_queued', userId, {
      queueItemId: queueItem.id,
      contentId,
      contentType,
      priority,
      dueBy: queueItem.dueBy
    });

    // Check for auto-assignment
    await this.checkAutoAssignment(queueItem);

    return queueItem;
  }

  async assignToModerator(queueItemId, moderatorId) {
    const queueItem = await this.findQueueItem(queueItemId);
    if (!queueItem) {
      throw ErrorFactory.notFound('Queue item', queueItemId);
    }

    if (queueItem.status !== 'queued') {
      throw new ValidationError('Item is not available for assignment');
    }

    // Check moderator capacity
    const moderatorCapacity = await this.getModeratorCapacity(moderatorId);
    if (moderatorCapacity.current >= moderatorCapacity.max) {
      throw new ValidationError('Moderator has reached maximum capacity');
    }

    // Assign the item
    queueItem.assignedTo = moderatorId;
    queueItem.assignedAt = new Date().toISOString();
    queueItem.status = 'assigned';
    queueItem.updatedAt = new Date().toISOString();

    await this.updateQueueItem(queueItem);

    // Update moderator workload
    await this.updateModeratorWorkload(moderatorId, queueItemId);

    // Remove from priority queue (will be tracked separately)
    await this.removeFromPriorityQueue(queueItem);

    // Log assignment
    await this.logBusinessEvent('moderator_assigned', moderatorId, {
      queueItemId,
      contentId: queueItem.contentId,
      contentType: queueItem.contentType,
      priority: queueItem.priority
    });

    return queueItem;
  }

  async completeModeration(queueItemId, moderatorId, decision, notes = '') {
    const queueItem = await this.findQueueItem(queueItemId);
    if (!queueItem) {
      throw ErrorFactory.notFound('Queue item', queueItemId);
    }

    if (queueItem.assignedTo !== moderatorId) {
      throw new ValidationError('Item is not assigned to you');
    }

    // Update queue item
    queueItem.status = 'completed';
    queueItem.decision = decision;
    queueItem.completedAt = new Date().toISOString();
    queueItem.updatedAt = new Date().toISOString();

    if (notes) {
      queueItem.notes.push({
        moderatorId,
        note: notes,
        timestamp: new Date().toISOString()
      });
    }

    await this.updateQueueItem(queueItem);

    // Update moderator workload
    await this.updateModeratorWorkload(moderatorId, null, queueItemId);

    // Execute decision
    await this.executeModerationDecision(queueItem, decision);

    // Update queue metrics
    await this.updateQueueMetrics(queueItem.priority, 'completed');

    // Log completion
    await this.logBusinessEvent('moderation_completed', moderatorId, {
      queueItemId,
      decision,
      contentId: queueItem.contentId,
      contentType: queueItem.contentType,
      processingTime: Date.now() - new Date(queueItem.assignedAt).getTime()
    });

    return queueItem;
  }

  async reassignQueueItem(queueItemId, newModeratorId, reason = '') {
    const queueItem = await this.findQueueItem(queueItemId);
    if (!queueItem) {
      throw ErrorFactory.notFound('Queue item', queueItemId);
    }

    const oldModeratorId = queueItem.assignedTo;

    // Update assignment
    queueItem.assignedTo = newModeratorId;
    queueItem.assignedAt = new Date().toISOString();
    queueItem.updatedAt = new Date().toISOString();

    if (reason) {
      queueItem.notes.push({
        moderatorId: oldModeratorId,
        note: `Reassigned to ${newModeratorId}: ${reason}`,
        timestamp: new Date().toISOString()
      });
    }

    await this.updateQueueItem(queueItem);

    // Update workloads
    if (oldModeratorId) {
      await this.updateModeratorWorkload(oldModeratorId, null, queueItemId);
    }
    await this.updateModeratorWorkload(newModeratorId, queueItemId);

    // Log reassignment
    await this.logBusinessEvent('queue_item_reassigned', newModeratorId, {
      queueItemId,
      oldModerator: oldModeratorId,
      newModerator: newModeratorId,
      reason
    });

    return queueItem;
  }

  async getModeratorQueue(moderatorId, options = {}) {
    const { status = 'assigned', limit = 50, offset = 0 } = options;

    const query = `
      SELECT * FROM moderation_queue
      WHERE assigned_to = $1 AND status = $2
      ORDER BY priority DESC, assigned_at ASC
      LIMIT $3 OFFSET $4
    `;

    const result = await this.db.query(query, [moderatorId, status, limit, offset]);
    return result.rows.map(row => this.deserializeQueueItem(row));
  }

  async getQueueStats(timeRange = '24h') {
    const cacheKey = `queue_stats:${timeRange}`;
    const cached = this.cache.get(cacheKey);

    if (cached) return cached;

    const query = `
      SELECT
        priority,
        status,
        COUNT(*) as count,
        AVG(EXTRACT(epoch FROM (NOW() - created_at))/3600) as avg_age_hours
      FROM moderation_queue
      WHERE created_at >= NOW() - INTERVAL '${this.formatTimeRange(timeRange)}'
      GROUP BY priority, status
      ORDER BY priority DESC, status
    `;

    const result = await this.db.query(query);
    const stats = {
      totalQueued: 0,
      byPriority: {},
      byStatus: {},
      avgProcessingTime: 0,
      timeRange
    };

    result.rows.forEach(row => {
      const priority = row.priority;
      const status = row.status;
      const count = parseInt(row.count);

      stats.totalQueued += count;

      if (!stats.byPriority[priority]) stats.byPriority[priority] = {};
      stats.byPriority[priority][status] = count;

      if (!stats.byStatus[status]) stats.byStatus[status] = 0;
      stats.byStatus[status] += count;
    });

    // Calculate overdue items
    const overdueQuery = `
      SELECT COUNT(*) as overdue_count
      FROM moderation_queue
      WHERE status IN ('queued', 'assigned') AND due_by < NOW()
    `;

    const overdueResult = await this.db.query(overdueQuery);
    stats.overdueItems = parseInt(overdueResult.rows[0].overdue_count);

    this.cache.set(cacheKey, stats, 300000); // 5 minutes
    return stats;
  }

  async getNextQueueItem(moderatorId) {
    // Get moderator's expertise/specializations
    const moderatorExpertise = await this.getModeratorExpertise(moderatorId);

    // Try to find item matching expertise first
    for (const expertise of moderatorExpertise) {
      const item = await this.findItemByExpertise(moderatorId, expertise);
      if (item) return item;
    }

    // Fall back to highest priority item
    const query = `
      SELECT * FROM moderation_queue
      WHERE status = 'queued'
        AND (assigned_to IS NULL OR assigned_to = $1)
      ORDER BY
        CASE priority
          WHEN 'critical' THEN 1
          WHEN 'high' THEN 2
          WHEN 'medium' THEN 3
          WHEN 'low' THEN 4
          WHEN 'review' THEN 5
        END,
        created_at ASC
      LIMIT 1
    `;

    const result = await this.db.query(query, [moderatorId]);

    if (result.rows.length === 0) return null;

    return this.deserializeQueueItem(result.rows[0]);
  }

  async bulkAssignModerators(queueItemIds, moderatorId) {
    const results = [];

    for (const queueItemId of queueItemIds) {
      try {
        const result = await this.assignToModerator(queueItemId, moderatorId);
        results.push({ queueItemId, success: true, result });
      } catch (error) {
        results.push({ queueItemId, success: false, error: error.message });
      }
    }

    return results;
  }

  async escalateQueueItem(queueItemId, reason = '') {
    const queueItem = await this.findQueueItem(queueItemId);
    if (!queueItem) {
      throw ErrorFactory.notFound('Queue item', queueItemId);
    }

    // Move to escalated queue
    queueItem.priority = 'critical';
    queueItem.status = 'escalated';
    queueItem.updatedAt = new Date().toISOString();

    if (reason) {
      queueItem.notes.push({
        moderatorId: queueItem.assignedTo,
        note: `Escalated: ${reason}`,
        timestamp: new Date().toISOString()
      });
    }

    await this.updateQueueItem(queueItem);

    // Add to escalated queue
    const escalatedQueue = this.queues.get('escalated');
    escalatedQueue.unshift(queueItem); // Add to front

    // Log escalation
    await this.logBusinessEvent('queue_item_escalated', queueItem.assignedTo, {
      queueItemId,
      reason,
      oldPriority: queueItem.priority
    });

    return queueItem;
  }

  async getOverdueItems(hours = 24) {
    const query = `
      SELECT * FROM moderation_queue
      WHERE status IN ('queued', 'assigned')
        AND due_by < NOW() - INTERVAL '${hours} hours'
      ORDER BY due_by ASC
    `;

    const result = await this.db.query(query);
    return result.rows.map(row => this.deserializeQueueItem(row));
  }

  async requeueExpiredItems() {
    const expiredItems = await this.getOverdueItems(48); // 48 hours overdue

    for (const item of expiredItems) {
      // Reassign to available moderator or mark for urgent review
      item.attempts++;

      if (item.attempts >= item.maxAttempts) {
        // Mark as needing supervisor review
        item.status = 'supervisor_review';
        item.tags.push('needs_supervisor');
      } else {
        // Re-queue for reassignment
        item.assignedTo = null;
        item.assignedAt = null;
        item.status = 'queued';
      }

      item.updatedAt = new Date().toISOString();
      await this.updateQueueItem(item);
    }

    return expiredItems.length;
  }

  // Helper methods
  calculateDueDate(priority) {
    const now = new Date();
    const dueTimes = {
      critical: 30 * 60 * 1000,      // 30 minutes
      high: 2 * 60 * 60 * 1000,      // 2 hours
      medium: 8 * 60 * 60 * 1000,    // 8 hours
      low: 24 * 60 * 60 * 1000,      // 24 hours
      review: 72 * 60 * 60 * 1000    // 72 hours
    };

    const dueTime = dueTimes[priority] || dueTimes.medium;
    return new Date(now.getTime() + dueTime).toISOString();
  }

  sortQueue(priority) {
    const queue = this.queues.get(priority);
    queue.sort((a, b) => {
      // Sort by creation time (oldest first)
      return new Date(a.createdAt) - new Date(b.createdAt);
    });
  }

  async checkAutoAssignment(queueItem) {
    // Find available moderator with matching expertise
    const availableModerator = await this.findAvailableModerator(queueItem);

    if (availableModerator) {
      try {
        await this.assignToModerator(queueItem.id, availableModerator.id);
      } catch (error) {
        console.error('Auto-assignment failed:', error);
      }
    }
  }

  async findAvailableModerator(queueItem) {
    // Get moderators with capacity and matching expertise
    const query = `
      SELECT m.id, m.expertise, mw.current_load, mw.max_capacity
      FROM moderators m
      JOIN moderator_workload mw ON m.id = mw.moderator_id
      WHERE mw.current_load < mw.max_capacity
        AND m.status = 'active'
      ORDER BY mw.current_load ASC
      LIMIT 5
    `;

    const result = await this.db.query(query);

    for (const moderator of result.rows) {
      const expertise = moderator.expertise || [];
      if (expertise.includes(queueItem.contentType) || expertise.includes(queueItem.priority)) {
        return moderator;
      }
    }

    // Return first available if no expertise match
    return result.rows[0] || null;
  }

  async executeModerationDecision(queueItem, decision) {
    // Implementation would execute the actual moderation decision
    console.log(`Executing moderation decision: ${decision} for content ${queueItem.contentId}`);
  }

  async updateQueueMetrics(priority, action = 'added') {
    const metrics = this.queueMetrics.get(priority) || {
      total: 0,
      completed: 0,
      avgProcessingTime: 0
    };

    if (action === 'added') {
      metrics.total++;
    } else if (action === 'completed') {
      metrics.completed++;
    }

    this.queueMetrics.set(priority, metrics);
  }

  // Database operations
  async storeQueueItem(queueItem) {
    const query = `
      INSERT INTO moderation_queue (
        id, content_id, content_type, user_id, priority, metadata,
        status, created_at, updated_at, due_by, attempts, max_attempts
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    `;

    const values = [
      queueItem.id,
      queueItem.contentId,
      queueItem.contentType,
      queueItem.userId,
      queueItem.priority,
      JSON.stringify(queueItem.metadata),
      queueItem.status,
      queueItem.createdAt,
      queueItem.updatedAt,
      queueItem.dueBy,
      queueItem.attempts,
      queueItem.maxAttempts
    ];

    await this.db.query(query, values);
  }

  async updateQueueItem(queueItem) {
    const query = `
      UPDATE moderation_queue SET
        status = $1, assigned_to = $2, assigned_at = $3, updated_at = $4,
        completed_at = $5, decision = $6, attempts = $7, notes = $8
      WHERE id = $9
    `;

    const values = [
      queueItem.status,
      queueItem.assignedTo,
      queueItem.assignedAt,
      queueItem.updatedAt,
      queueItem.completedAt,
      queueItem.decision,
      queueItem.attempts,
      JSON.stringify(queueItem.notes),
      queueItem.id
    ];

    await this.db.query(query, values);
  }

  async findQueueItem(queueItemId) {
    const query = 'SELECT * FROM moderation_queue WHERE id = $1';
    const result = await this.db.query(query, [queueItemId]);

    if (result.rows.length === 0) return null;

    return this.deserializeQueueItem(result.rows[0]);
  }

  deserializeQueueItem(row) {
    return {
      ...row,
      metadata: JSON.parse(row.metadata || '{}'),
      notes: JSON.parse(row.notes || '[]')
    };
  }

  async removeFromPriorityQueue(queueItem) {
    for (const [priority, queue] of this.queues.entries()) {
      const index = queue.findIndex(item => item.id === queueItem.id);
      if (index !== -1) {
        queue.splice(index, 1);
        break;
      }
    }
  }

  async getModeratorCapacity(moderatorId) {
    const cacheKey = `moderator_capacity:${moderatorId}`;
    const cached = this.cache.get(cacheKey);

    if (cached) return cached;

    const query = 'SELECT current_load, max_capacity FROM moderator_workload WHERE moderator_id = $1';
    const result = await this.db.query(query, [moderatorId]);

    const capacity = result.rows[0] || { current_load: 0, max_capacity: 10 };
    this.cache.set(cacheKey, capacity, 300000); // 5 minutes

    return capacity;
  }

  async updateModeratorWorkload(moderatorId, assignedItemId = null, completedItemId = null) {
    const capacity = await this.getModeratorCapacity(moderatorId);

    if (assignedItemId) {
      capacity.current_load++;
    }

    if (completedItemId) {
      capacity.current_load = Math.max(0, capacity.current_load - 1);
    }

    const query = `
      UPDATE moderator_workload
      SET current_load = $1, updated_at = NOW()
      WHERE moderator_id = $2
    `;

    await this.db.query(query, [capacity.current_load, moderatorId]);

    // Clear cache
    this.cache.delete(`moderator_capacity:${moderatorId}`);
  }

  async getModeratorExpertise(moderatorId) {
    const query = 'SELECT expertise FROM moderators WHERE id = $1';
    const result = await this.db.query(query, [moderatorId]);
    return result.rows[0]?.expertise || [];
  }

  async findItemByExpertise(moderatorId, expertise) {
    const query = `
      SELECT * FROM moderation_queue
      WHERE status = 'queued'
        AND content_type = $1
        AND assigned_to IS NULL
      ORDER BY created_at ASC
      LIMIT 1
    `;

    const result = await this.db.query(query, [expertise]);
    return result.rows.length > 0 ? this.deserializeQueueItem(result.rows[0]) : null;
  }

  async getCapabilities() {
    return [
      ...super.getCapabilities(),
      'queue_management',
      'moderator_assignment',
      'workload_balancing',
      'priority_handling',
      'escalation_management'
    ];
  }

  async calculateBusinessMetric(metricName, timeRange) {
    switch (metricName) {
      case 'queue_efficiency':
        const stats = await this.getQueueStats(timeRange);
        return {
          value: stats.totalQueued > 0 ? (stats.byStatus?.completed || 0) / stats.totalQueued * 100 : 0,
          unit: 'percentage',
          description: 'Queue processing efficiency'
        };

      case 'moderator_productivity':
        const queueStats = await this.getQueueStats(timeRange);
        return {
          value: queueStats.avgProcessingTime || 0,
          unit: 'hours',
          description: 'Average time to process queue items'
        };

      default:
        return super.calculateBusinessMetric(metricName, timeRange);
    }
  }
}

module.exports = ModerationQueue;
