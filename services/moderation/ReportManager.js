const { BusinessService } = require('../business/BusinessService');
const { ErrorFactory, ValidationError } = require('../../utils/errors');

class ReportManager extends BusinessService {
  constructor() {
    super('ReportManager');
    this.reportQueue = new Map();
    this.reportCategories = new Map();
    this.moderatorAssignments = new Map();

    this.initializeReportCategories();
  }

  initializeReportCategories() {
    this.reportCategories.set('spam', {
      severity: 'medium',
      autoResolve: true,
      autoResolveThreshold: 3,
      requiresEvidence: false,
      cooldownPeriod: 3600000, // 1 hour
      description: 'Content is spam or promotional'
    });

    this.reportCategories.set('harassment', {
      severity: 'high',
      autoResolve: false,
      autoResolveThreshold: 5,
      requiresEvidence: true,
      cooldownPeriod: 7200000, // 2 hours
      description: 'Content harasses or threatens users'
    });

    this.reportCategories.set('inappropriate', {
      severity: 'medium',
      autoResolve: false,
      autoResolveThreshold: 3,
      requiresEvidence: false,
      cooldownPeriod: 1800000, // 30 minutes
      description: 'Content violates community guidelines'
    });

    this.reportCategories.set('copyright', {
      severity: 'high',
      autoResolve: false,
      autoResolveThreshold: 1,
      requiresEvidence: true,
      cooldownPeriod: 86400000, // 24 hours
      description: 'Content infringes copyright'
    });

    this.reportCategories.set('technical', {
      severity: 'low',
      autoResolve: true,
      autoResolveThreshold: 2,
      requiresEvidence: false,
      cooldownPeriod: 600000, // 10 minutes
      description: 'Technical issue or bug'
    });
  }

  async submitReport(reporterId, contentId, contentType, category, description = '', evidence = [], communityId = null) {
    // Validate input
    this.validateBusinessRules({
      reporterId,
      contentId,
      contentType,
      category,
      description
    }, {
      reporterId: { required: true, type: 'string' },
      contentId: { required: true, type: 'string' },
      contentType: { required: true, enum: ['post', 'comment', 'user', 'community'] },
      category: { required: true, enum: Array.from(this.reportCategories.keys()) },
      description: { required: false, type: 'string', maxLength: 1000 }
    });

    // Check for duplicate reports (user can't report same content multiple times)
    const existingReport = await this.getUserReportOnContent(reporterId, contentId);
    if (existingReport) {
      throw new ValidationError('You have already reported this content');
    }

    // Check cooldown period
    const lastReportTime = await this.getUserLastReportTime(reporterId, category);
    const categoryConfig = this.reportCategories.get(category);
    if (lastReportTime && (Date.now() - lastReportTime) < categoryConfig.cooldownPeriod) {
      const remainingTime = Math.ceil((categoryConfig.cooldownPeriod - (Date.now() - lastReportTime)) / 60000);
      throw new ValidationError(`Please wait ${remainingTime} minutes before submitting another ${category} report`);
    }

    const reportId = `report_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const report = {
      id: reportId,
      reporterId,
      contentId,
      contentType,
      category,
      description,
      evidence,
      communityId,
      status: 'pending',
      priority: this.calculateReportPriority(category, evidence),
      votes: { up: 1, down: 0 }, // Reporter automatically upvotes
      votedUsers: [reporterId],
      assignedModerator: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      resolvedAt: null,
      resolution: null,
      notes: []
    };

    // Store report
    await this.storeReport(report);

    // Add to appropriate queues
    await this.addToQueues(report);

    // Log report submission
    await this.logBusinessEvent('report_submitted', reporterId, {
      reportId,
      contentId,
      contentType,
      category,
      communityId
    });

    // Check for auto-resolution
    await this.checkAutoResolution(report);

    return report;
  }

  async voteOnReport(reportId, userId, vote) {
    const report = await this.getReport(reportId);
    if (!report) {
      throw ErrorFactory.notFound('Report', reportId);
    }

    if (report.status !== 'pending') {
      throw new ValidationError('Cannot vote on resolved reports');
    }

    // Check if user already voted
    if (report.votedUsers.includes(userId)) {
      throw new ValidationError('You have already voted on this report');
    }

    // Record vote
    report.votes[vote] = (report.votes[vote] || 0) + 1;
    report.votedUsers.push(userId);
    report.updatedAt = new Date().toISOString();

    // Update priority based on votes
    report.priority = this.calculateReportPriority(report.category, report.evidence, report.votes);

    await this.updateReport(report);

    // Check for auto-resolution after vote
    await this.checkAutoResolution(report);

    // Log vote
    await this.logBusinessEvent('report_voted', userId, {
      reportId,
      vote,
      newPriority: report.priority
    });

    return report;
  }

  async assignModerator(reportId, moderatorId) {
    const report = await this.getReport(reportId);
    if (!report) {
      throw ErrorFactory.notFound('Report', reportId);
    }

    if (report.assignedModerator) {
      throw new ValidationError('Report is already assigned to a moderator');
    }

    report.assignedModerator = moderatorId;
    report.status = 'in_review';
    report.updatedAt = new Date().toISOString();

    await this.updateReport(report);

    // Update moderator workload
    await this.updateModeratorWorkload(moderatorId, reportId);

    // Log assignment
    await this.logBusinessEvent('report_assigned', moderatorId, {
      reportId,
      category: report.category,
      priority: report.priority
    });

    return report;
  }

  async resolveReport(reportId, moderatorId, resolution, notes = '') {
    const report = await this.getReport(reportId);
    if (!report) {
      throw ErrorFactory.notFound('Report', reportId);
    }

    if (report.assignedModerator !== moderatorId) {
      throw new ValidationError('Report is not assigned to you');
    }

    report.status = 'resolved';
    report.resolution = resolution;
    report.resolvedAt = new Date().toISOString();
    report.updatedAt = new Date().toISOString();

    if (notes) {
      report.notes.push({
        moderatorId,
        note: notes,
        timestamp: new Date().toISOString()
      });
    }

    await this.updateReport(report);

    // Execute resolution action
    await this.executeResolution(report);

    // Update moderator workload
    await this.updateModeratorWorkload(moderatorId, null, reportId);

    // Log resolution
    await this.logBusinessEvent('report_resolved', moderatorId, {
      reportId,
      resolution,
      category: report.category
    });

    return report;
  }

  async appealReport(reportId, userId, reason) {
    const report = await this.getReport(reportId);
    if (!report) {
      throw ErrorFactory.notFound('Report', reportId);
    }

    if (report.reporterId !== userId) {
      throw new ValidationError('Only the original reporter can appeal');
    }

    if (report.status !== 'resolved') {
      throw new ValidationError('Can only appeal resolved reports');
    }

    // Check if already appealed
    const existingAppeal = await this.getReportAppeal(reportId);
    if (existingAppeal) {
      throw new ValidationError('Report has already been appealed');
    }

    const appeal = {
      id: `appeal_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      reportId,
      userId,
      reason,
      status: 'pending',
      createdAt: new Date().toISOString(),
      resolvedAt: null,
      resolution: null
    };

    await this.storeAppeal(appeal);

    // Re-queue report for review
    report.status = 'appealed';
    report.updatedAt = new Date().toISOString();
    await this.updateReport(report);

    // Log appeal
    await this.logBusinessEvent('report_appealed', userId, {
      reportId,
      appealId: appeal.id,
      reason
    });

    return appeal;
  }

  async getReports(options = {}) {
    const {
      status = 'pending',
      category,
      priority,
      assignedModerator,
      communityId,
      limit = 50,
      offset = 0
    } = options;

    let query = 'SELECT * FROM reports WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (status) {
      query += ` AND status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (category) {
      query += ` AND category = $${paramIndex}`;
      params.push(category);
      paramIndex++;
    }

    if (priority) {
      query += ` AND priority = $${paramIndex}`;
      params.push(priority);
      paramIndex++;
    }

    if (assignedModerator) {
      query += ` AND assigned_moderator = $${paramIndex}`;
      params.push(assignedModerator);
      paramIndex++;
    }

    if (communityId) {
      query += ` AND community_id = $${paramIndex}`;
      params.push(communityId);
      paramIndex++;
    }

    query += ` ORDER BY priority DESC, created_at ASC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(limit, offset);

    const result = await this.db.query(query, params);
    return result.rows.map(row => this.deserializeReport(row));
  }

  async getReportStats(timeRange = '30d') {
    const cacheKey = `report_stats:${timeRange}`;
    const cached = this.cache.get(cacheKey);

    if (cached) return cached;

    const query = `
      SELECT
        COUNT(*) as total_reports,
        COUNT(CASE WHEN status = 'pending' THEN 1 END) as pending_reports,
        COUNT(CASE WHEN status = 'resolved' THEN 1 END) as resolved_reports,
        COUNT(CASE WHEN status = 'in_review' THEN 1 END) as in_review_reports,
        AVG(EXTRACT(epoch FROM (resolved_at - created_at))/3600) as avg_resolution_time_hours,
        COUNT(DISTINCT reporter_id) as unique_reporters
      FROM reports
      WHERE created_at >= NOW() - INTERVAL '${this.formatTimeRange(timeRange)}'
    `;

    const result = await this.db.query(query);
    const stats = result.rows[0];

    const categoryStats = await this.getReportsByCategory(timeRange);

    const formattedStats = {
      totalReports: parseInt(stats.total_reports) || 0,
      pendingReports: parseInt(stats.pending_reports) || 0,
      resolvedReports: parseInt(stats.resolved_reports) || 0,
      inReviewReports: parseInt(stats.in_review_reports) || 0,
      avgResolutionTimeHours: parseFloat(stats.avg_resolution_time_hours) || 0,
      uniqueReporters: parseInt(stats.unique_reporters) || 0,
      resolutionRate: stats.total_reports > 0 ?
        (stats.resolved_reports / stats.total_reports) * 100 : 0,
      reportsByCategory: categoryStats,
      timeRange
    };

    this.cache.set(cacheKey, formattedStats, 600000); // 10 minutes
    return formattedStats;
  }

  async getReportsByCategory(timeRange = '30d') {
    const query = `
      SELECT
        category,
        COUNT(*) as count,
        COUNT(CASE WHEN status = 'resolved' THEN 1 END) as resolved,
        AVG(priority) as avg_priority
      FROM reports
      WHERE created_at >= NOW() - INTERVAL '${this.formatTimeRange(timeRange)}'
      GROUP BY category
      ORDER BY count DESC
    `;

    const result = await this.db.query(query);
    const categoryStats = {};

    result.rows.forEach(row => {
      categoryStats[row.category] = {
        count: parseInt(row.count),
        resolved: parseInt(row.resolved),
        avgPriority: parseFloat(row.avg_priority) || 0,
        resolutionRate: row.count > 0 ? (row.resolved / row.count) * 100 : 0
      };
    });

    return categoryStats;
  }

  async getModeratorWorkload(moderatorId) {
    const cacheKey = `moderator_workload:${moderatorId}`;
    const cached = this.cache.get(cacheKey);

    if (cached) return cached;

    const query = `
      SELECT
        COUNT(CASE WHEN status = 'in_review' THEN 1 END) as active_reviews,
        COUNT(CASE WHEN status = 'pending' THEN 1 END) as pending_assignments,
        AVG(EXTRACT(epoch FROM (NOW() - created_at))/3600) as avg_queue_time_hours
      FROM reports
      WHERE assigned_moderator = $1
        AND status IN ('in_review', 'pending')
        AND created_at >= NOW() - INTERVAL '7 days'
    `;

    const result = await this.db.query(query, [moderatorId]);
    const workload = result.rows[0];

    const formattedWorkload = {
      activeReviews: parseInt(workload.active_reviews) || 0,
      pendingAssignments: parseInt(workload.pending_assignments) || 0,
      totalWorkload: (parseInt(workload.active_reviews) || 0) + (parseInt(workload.pending_assignments) || 0),
      avgQueueTimeHours: parseFloat(workload.avg_queue_time_hours) || 0
    };

    this.cache.set(cacheKey, formattedWorkload, 300000); // 5 minutes
    return formattedWorkload;
  }

  // Helper methods
  calculateReportPriority(category, evidence = [], votes = { up: 0, down: 0 }) {
    const categoryConfig = this.reportCategories.get(category);
    let priority = 1; // Base priority

    // Category severity
    switch (categoryConfig.severity) {
      case 'low': priority += 1; break;
      case 'medium': priority += 2; break;
      case 'high': priority += 3; break;
    }

    // Evidence strength
    if (evidence && evidence.length > 0) {
      priority += Math.min(evidence.length, 2);
    }

    // Community votes
    const netVotes = votes.up - votes.down;
    priority += Math.max(0, Math.min(netVotes, 3));

    return Math.min(priority, 5); // Cap at 5
  }

  async checkAutoResolution(report) {
    const categoryConfig = this.reportCategories.get(report.category);

    if (!categoryConfig.autoResolve) return;

    const totalVotes = report.votes.up + report.votes.down;
    const upvoteRatio = report.votes.up / totalVotes;

    if (totalVotes >= categoryConfig.autoResolveThreshold && upvoteRatio >= 0.7) {
      // Auto-resolve as valid report
      report.status = 'auto_resolved';
      report.resolution = 'valid_report';
      report.resolvedAt = new Date().toISOString();

      await this.updateReport(report);
      await this.executeResolution(report);

      await this.logBusinessEvent('report_auto_resolved', null, {
        reportId: report.id,
        category: report.category,
        votes: report.votes
      });
    }
  }

  async executeResolution(report) {
    // Execute the resolution action based on report type and resolution
    switch (report.resolution) {
      case 'remove_content':
        await this.removeReportedContent(report);
        break;
      case 'block_user':
        await this.blockReportedUser(report);
        break;
      case 'warn_user':
        await this.warnReportedUser(report);
        break;
      case 'dismiss':
        // No action needed
        break;
      default:
        console.log(`Unknown resolution: ${report.resolution} for report ${report.id}`);
    }
  }

  async removeReportedContent(report) {
    // Implementation would remove/hide the reported content
    console.log(`Removing content ${report.contentId} (${report.contentType}) due to report ${report.id}`);
  }

  async blockReportedUser(report) {
    // Implementation would block the user who created the reported content
    console.log(`Blocking user for content ${report.contentId} due to report ${report.id}`);
  }

  async warnReportedUser(report) {
    // Implementation would send warning to user
    console.log(`Warning user for content ${report.contentId} due to report ${report.id}`);
  }

  async addToQueues(report) {
    // Add to priority queue
    const queueKey = `report_queue_${report.priority}`;
    const queue = await this.getBusinessConfig(queueKey, []);
    queue.push(report.id);
    await this.setBusinessConfig(queueKey, queue);

    // Add to category queue
    const categoryQueueKey = `category_queue_${report.category}`;
    const categoryQueue = await this.getBusinessConfig(categoryQueueKey, []);
    categoryQueue.push(report.id);
    await this.setBusinessConfig(categoryQueueKey, categoryQueue);
  }

  // Database operations
  async storeReport(report) {
    const query = `
      INSERT INTO reports (
        id, reporter_id, content_id, content_type, category, description,
        evidence, community_id, status, priority, votes, voted_users,
        assigned_moderator, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
    `;

    const values = [
      report.id,
      report.reporterId,
      report.contentId,
      report.contentType,
      report.category,
      report.description,
      JSON.stringify(report.evidence),
      report.communityId,
      report.status,
      report.priority,
      JSON.stringify(report.votes),
      JSON.stringify(report.votedUsers),
      report.assignedModerator,
      report.createdAt,
      report.updatedAt
    ];

    await this.db.query(query, values);
  }

  async updateReport(report) {
    const query = `
      UPDATE reports SET
        status = $1, priority = $2, votes = $3, voted_users = $4,
        assigned_moderator = $5, resolved_at = $6, resolution = $7,
        notes = $8, updated_at = $9
      WHERE id = $10
    `;

    const values = [
      report.status,
      report.priority,
      JSON.stringify(report.votes),
      JSON.stringify(report.votedUsers),
      report.assignedModerator,
      report.resolvedAt,
      report.resolution,
      JSON.stringify(report.notes),
      report.updatedAt,
      report.id
    ];

    await this.db.query(query, values);
  }

  async getReport(reportId) {
    const query = 'SELECT * FROM reports WHERE id = $1';
    const result = await this.db.query(query, [reportId]);

    if (result.rows.length === 0) return null;

    return this.deserializeReport(result.rows[0]);
  }

  deserializeReport(row) {
    return {
      ...row,
      votes: JSON.parse(row.votes || '{}'),
      votedUsers: JSON.parse(row.voted_users || '[]'),
      evidence: JSON.parse(row.evidence || '[]'),
      notes: JSON.parse(row.notes || '[]')
    };
  }

  async getUserReportOnContent(userId, contentId) {
    const query = 'SELECT * FROM reports WHERE reporter_id = $1 AND content_id = $2 AND status = $3';
    const result = await this.db.query(query, [userId, contentId, 'pending']);
    return result.rows[0] || null;
  }

  async getUserLastReportTime(userId, category) {
    const query = 'SELECT created_at FROM reports WHERE reporter_id = $1 AND category = $2 ORDER BY created_at DESC LIMIT 1';
    const result = await this.db.query(query, [userId, category]);
    return result.rows[0] ? new Date(result.rows[0].created_at).getTime() : null;
  }

  async updateModeratorWorkload(moderatorId, assignedReportId = null, resolvedReportId = null) {
    const workload = await this.getModeratorWorkload(moderatorId);

    if (assignedReportId) {
      workload.activeReviews++;
    }

    if (resolvedReportId) {
      workload.activeReviews = Math.max(0, workload.activeReviews - 1);
    }

    // Clear workload cache
    this.cache.delete(`moderator_workload:${moderatorId}`);
  }

  async storeAppeal(appeal) {
    const query = `
      INSERT INTO report_appeals (
        id, report_id, user_id, reason, status, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6)
    `;

    await this.db.query(query, [
      appeal.id,
      appeal.reportId,
      appeal.userId,
      appeal.reason,
      appeal.status,
      appeal.createdAt
    ]);
  }

  async getReportAppeal(reportId) {
    const query = 'SELECT * FROM report_appeals WHERE report_id = $1';
    const result = await this.db.query(query, [reportId]);
    return result.rows[0] || null;
  }

  async getCapabilities() {
    return [
      ...super.getCapabilities(),
      'report_management',
      'moderator_assignment',
      'appeals_processing',
      'auto_resolution',
      'community_reporting'
    ];
  }

  async calculateBusinessMetric(metricName, timeRange) {
    switch (metricName) {
      case 'report_resolution_efficiency':
        const stats = await this.getReportStats(timeRange);
        return {
          value: stats.resolutionRate,
          unit: 'percentage',
          description: 'Report resolution rate'
        };

      case 'moderator_workload':
        // Average workload across all moderators
        return {
          value: await this.getAverageModeratorWorkload(),
          unit: 'reports',
          description: 'Average moderator workload'
        };

      default:
        return super.calculateBusinessMetric(metricName, timeRange);
    }
  }

  async getAverageModeratorWorkload() {
    // Implementation would calculate average workload
    return 5.2; // Placeholder
  }
}

module.exports = ReportManager;
