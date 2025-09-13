const { BusinessService } = require('../business/BusinessService');
const { ContentModerator } = require('./ContentModerator');
const { ReportManager } = require('./ReportManager');
const { ErrorFactory, ValidationError } = require('../../utils/errors');

class AutoModerator extends BusinessService {
  constructor() {
    super('AutoModerator');
    this.contentModerator = new ContentModerator();
    this.reportManager = new ReportManager();
    this.autoRules = new Map();
    this.learningData = new Map();

    this.initializeAutoRules();
  }

  initializeAutoRules() {
    // Auto-moderation rules based on patterns and thresholds
    this.autoRules.set('high_confidence_block', {
      conditions: [
        { field: 'score', operator: '>', value: 40 },
        { field: 'blocked', operator: '===', value: true }
      ],
      action: 'block',
      confidence: 0.95,
      description: 'High confidence block for severe violations'
    });

    this.autoRules.set('spam_auto_flag', {
      conditions: [
        { field: 'score', operator: '>=', value: 25 },
        { field: 'reasons', operator: 'contains', value: 'spam' }
      ],
      action: 'flag',
      confidence: 0.85,
      description: 'Auto-flag spam content'
    });

    this.autoRules.set('technical_abuse_block', {
      conditions: [
        { field: 'reasons', operator: 'contains', value: 'technical_abuse' }
      ],
      action: 'block',
      confidence: 0.98,
      description: 'Block technical abuse attempts'
    });

    this.autoRules.set('low_risk_approve', {
      conditions: [
        { field: 'score', operator: '<', value: 10 },
        { field: 'blocked', operator: '===', value: false }
      ],
      action: 'approve',
      confidence: 0.90,
      description: 'Auto-approve low-risk content'
    });
  }

  async autoModerateContent(content, userId, contentType = 'post', options = {}) {
    const startTime = Date.now();

    try {
      // Get base moderation result
      const moderationResult = await this.contentModerator.moderateContent(
        content,
        userId,
        contentType,
        options
      );

      // Apply auto-moderation rules
      const autoDecision = await this.applyAutoRules(moderationResult, {
        content,
        userId,
        contentType,
        ...options
      });

      // Update result with auto-decision
      const finalResult = {
        ...moderationResult,
        autoModerated: true,
        autoDecision,
        processingTime: Date.now() - startTime,
        confidence: autoDecision.confidence
      };

      // Execute auto-actions if confidence is high enough
      if (autoDecision.confidence >= 0.8) {
        await this.executeAutoAction(finalResult, autoDecision);
      }

      // Learn from this moderation for future improvements
      await this.updateLearningData(finalResult, autoDecision);

      return finalResult;

    } catch (error) {
      console.error('Auto-moderation error:', error);

      // Fallback to manual review on error
      return {
        approved: false,
        flagged: true,
        blocked: false,
        reasons: ['Auto-moderation system error - requires manual review'],
        actions: ['flag_for_review'],
        score: 15,
        autoModerated: false,
        processingTime: Date.now() - startTime,
        error: error.message
      };
    }
  }

  async applyAutoRules(moderationResult, context) {
    const applicableRules = [];

    for (const [ruleName, rule] of this.autoRules.entries()) {
      if (await this.evaluateRule(rule, moderationResult, context)) {
        applicableRules.push({
          rule: ruleName,
          action: rule.action,
          confidence: rule.confidence,
          description: rule.description
        });
      }
    }

    // Select the highest confidence rule
    if (applicableRules.length > 0) {
      applicableRules.sort((a, b) => b.confidence - a.confidence);
      return applicableRules[0];
    }

    // Default to manual review
    return {
      rule: 'manual_review',
      action: 'review',
      confidence: 0.5,
      description: 'Requires manual review'
    };
  }

  async evaluateRule(rule, moderationResult, context) {
    for (const condition of rule.conditions) {
      if (!await this.evaluateCondition(condition, moderationResult, context)) {
        return false;
      }
    }
    return true;
  }

  async evaluateCondition(condition, moderationResult, context) {
    const { field, operator, value } = condition;
    let fieldValue;

    // Get field value from moderation result or context
    if (field in moderationResult) {
      fieldValue = moderationResult[field];
    } else if (field in context) {
      fieldValue = context[field];
    } else {
      return false;
    }

    // Evaluate based on operator
    switch (operator) {
      case '>':
        return fieldValue > value;
      case '>=':
        return fieldValue >= value;
      case '<':
        return fieldValue < value;
      case '<=':
        return fieldValue <= value;
      case '===':
        return fieldValue === value;
      case '!==':
        return fieldValue !== value;
      case 'contains':
        if (Array.isArray(fieldValue)) {
          return fieldValue.some(item =>
            typeof item === 'string' && item.toLowerCase().includes(value.toLowerCase())
          );
        }
        return typeof fieldValue === 'string' &&
               fieldValue.toLowerCase().includes(value.toLowerCase());
      case 'in':
        return Array.isArray(value) && value.includes(fieldValue);
      default:
        return false;
    }
  }

  async executeAutoAction(moderationResult, autoDecision) {
    const { contentId, contentType, userId } = moderationResult;

    switch (autoDecision.action) {
      case 'approve':
        // Content is already approved in the result
        await this.logAutoAction('approve', moderationResult, autoDecision);
        break;

      case 'flag':
        // Mark for manual review
        await this.flagForReview(moderationResult, autoDecision);
        break;

      case 'block':
        // Block the content
        await this.autoBlockContent(moderationResult, autoDecision);
        break;

      case 'review':
        // Send to manual review queue
        await this.queueForReview(moderationResult, autoDecision);
        break;

      default:
        console.log(`Unknown auto-action: ${autoDecision.action}`);
    }
  }

  async flagForReview(moderationResult, autoDecision) {
    // Implementation would flag content for manual review
    console.log(`Auto-flagged content ${moderationResult.contentId} for review`);

    await this.logAutoAction('flag', moderationResult, autoDecision);
  }

  async autoBlockContent(moderationResult, autoDecision) {
    // Implementation would automatically block content
    console.log(`Auto-blocked content ${moderationResult.contentId}`);

    await this.logAutoAction('block', moderationResult, autoDecision);
  }

  async queueForReview(moderationResult, autoDecision) {
    // Add to manual review queue
    const queueItem = {
      contentId: moderationResult.contentId,
      contentType: moderationResult.contentType,
      userId: moderationResult.userId,
      moderationResult,
      autoDecision,
      queuedAt: new Date().toISOString(),
      priority: this.calculateReviewPriority(moderationResult)
    };

    await this.addToReviewQueue(queueItem);

    await this.logAutoAction('queue', moderationResult, autoDecision);
  }

  calculateReviewPriority(moderationResult) {
    let priority = 1;

    if (moderationResult.score >= 30) priority += 2;
    if (moderationResult.reasons.includes('harassment')) priority += 1;
    if (moderationResult.reasons.includes('technical_abuse')) priority += 1;

    return Math.min(priority, 5);
  }

  async addToReviewQueue(queueItem) {
    // Implementation would add to a review queue
    const queueKey = `review_queue_${queueItem.priority}`;
    const queue = await this.getBusinessConfig(queueKey, []);
    queue.push(queueItem);
    await this.setBusinessConfig(queueKey, queue);
  }

  async logAutoAction(action, moderationResult, autoDecision) {
    await this.logBusinessEvent('auto_moderation_action', moderationResult.userId, {
      action,
      contentId: moderationResult.contentId,
      contentType: moderationResult.contentType,
      score: moderationResult.score,
      reasons: moderationResult.reasons,
      rule: autoDecision.rule,
      confidence: autoDecision.confidence,
      processingTime: moderationResult.processingTime
    });
  }

  async updateLearningData(moderationResult, autoDecision) {
    // Store data for improving auto-moderation algorithms
    const learningKey = `learning_${moderationResult.contentType}`;
    const learningData = await this.getBusinessConfig(learningKey, {
      totalProcessed: 0,
      correctDecisions: 0,
      falsePositives: 0,
      falseNegatives: 0,
      patternFrequency: {}
    });

    learningData.totalProcessed++;

    // Update pattern frequencies
    for (const reason of moderationResult.reasons) {
      learningData.patternFrequency[reason] =
        (learningData.patternFrequency[reason] || 0) + 1;
    }

    await this.setBusinessConfig(learningKey, learningData);
  }

  async getAutoModerationStats(timeRange = '24h') {
    const cacheKey = `auto_mod_stats:${timeRange}`;
    const cached = this.cache.get(cacheKey);

    if (cached) return cached;

    try {
      const query = `
        SELECT
          COUNT(*) as total_auto_moderated,
          COUNT(CASE WHEN details->>'action' = 'approve' THEN 1 END) as auto_approved,
          COUNT(CASE WHEN details->>'action' = 'flag' THEN 1 END) as auto_flagged,
          COUNT(CASE WHEN details->>'action' = 'block' THEN 1 END) as auto_blocked,
          AVG((details->>'processingTime')::numeric) as avg_processing_time,
          AVG((details->>'confidence')::numeric) as avg_confidence
        FROM business_audit_log
        WHERE event_type = 'auto_moderation_action'
          AND created_at >= NOW() - INTERVAL '${this.formatTimeRange(timeRange)}'
      `;

      const result = await this.db.query(query);
      const stats = result.rows[0];

      const formattedStats = {
        totalAutoModerated: parseInt(stats.total_auto_moderated) || 0,
        autoApproved: parseInt(stats.auto_approved) || 0,
        autoFlagged: parseInt(stats.auto_flagged) || 0,
        autoBlocked: parseInt(stats.auto_blocked) || 0,
        avgProcessingTime: parseFloat(stats.avg_processing_time) || 0,
        avgConfidence: parseFloat(stats.avg_confidence) || 0,
        automationRate: stats.total_auto_moderated > 0 ?
          (stats.auto_approved + stats.auto_flagged + stats.auto_blocked) / stats.total_auto_moderated * 100 : 0,
        timeRange
      };

      this.cache.set(cacheKey, formattedStats, 600000); // 10 minutes
      return formattedStats;

    } catch (error) {
      console.error('Failed to get auto-moderation stats:', error);
      return {
        totalAutoModerated: 0,
        autoApproved: 0,
        autoFlagged: 0,
        autoBlocked: 0,
        avgProcessingTime: 0,
        avgConfidence: 0,
        automationRate: 0,
        timeRange
      };
    }
  }

  async bulkAutoModerate(contentBatch, options = {}) {
    const results = [];
    const batchSize = options.batchSize || 10;

    // Process in batches to avoid overwhelming the system
    for (let i = 0; i < contentBatch.length; i += batchSize) {
      const batch = contentBatch.slice(i, i + batchSize);
      const batchPromises = batch.map(content =>
        this.autoModerateContent(
          content.content,
          content.userId,
          content.contentType,
          options
        )
      );

      const batchResults = await Promise.allSettled(batchPromises);

      for (let j = 0; j < batchResults.length; j++) {
        const result = batchResults[j];
        const originalContent = batch[j];

        if (result.status === 'fulfilled') {
          results.push({
            contentId: originalContent.contentId,
            success: true,
            result: result.value
          });
        } else {
          results.push({
            contentId: originalContent.contentId,
            success: false,
            error: result.reason.message,
            result: {
              approved: false,
              flagged: true,
              blocked: false,
              reasons: ['Batch processing error'],
              actions: ['flag_for_review'],
              score: 10
            }
          });
        }
      }

      // Small delay between batches to prevent system overload
      if (i + batchSize < contentBatch.length) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }

    return results;
  }

  async trainAutoModerator(trainingData) {
    // Use historical moderation data to improve auto-moderation rules
    console.log(`Training auto-moderator with ${trainingData.length} samples`);

    const improvements = {
      rulesUpdated: 0,
      accuracy: 0,
      falsePositives: 0,
      falseNegatives: 0
    };

    // Analyze training data to identify patterns
    const patternAnalysis = this.analyzeTrainingPatterns(trainingData);

    // Update auto-moderation rules based on analysis
    for (const [pattern, stats] of Object.entries(patternAnalysis)) {
      if (stats.accuracy > 0.8) {
        await this.updateAutoRule(pattern, stats);
        improvements.rulesUpdated++;
      }
    }

    improvements.accuracy = this.calculateOverallAccuracy(trainingData);

    await this.logBusinessEvent('auto_moderator_trained', null, {
      trainingSamples: trainingData.length,
      improvements,
      patternAnalysis
    });

    return improvements;
  }

  analyzeTrainingPatterns(trainingData) {
    const patterns = {};

    for (const sample of trainingData) {
      for (const reason of sample.reasons) {
        if (!patterns[reason]) {
          patterns[reason] = {
            total: 0,
            correct: 0,
            incorrect: 0,
            avgScore: 0
          };
        }

        patterns[reason].total++;
        patterns[reason].avgScore += sample.score;

        // Determine if auto-moderation would have been correct
        const wouldBlock = sample.score >= 40;
        const shouldBlock = sample.actualAction === 'block';

        if (wouldBlock === shouldBlock) {
          patterns[reason].correct++;
        } else {
          patterns[reason].incorrect++;
        }
      }
    }

    // Calculate accuracy for each pattern
    for (const pattern of Object.values(patterns)) {
      pattern.accuracy = pattern.total > 0 ? pattern.correct / pattern.total : 0;
      pattern.avgScore = pattern.avgScore / pattern.total;
    }

    return patterns;
  }

  async updateAutoRule(pattern, stats) {
    // Update existing rule or create new one based on training data
    const ruleName = `learned_${pattern}`;
    const existingRule = this.autoRules.get(ruleName);

    const newRule = {
      conditions: [
        { field: 'reasons', operator: 'contains', value: pattern },
        { field: 'score', operator: '>=', value: Math.max(10, stats.avgScore - 5) }
      ],
      action: stats.avgScore >= 30 ? 'block' : stats.avgScore >= 20 ? 'flag' : 'approve',
      confidence: stats.accuracy,
      description: `Learned rule for ${pattern} (accuracy: ${(stats.accuracy * 100).toFixed(1)}%)`
    };

    this.autoRules.set(ruleName, newRule);
  }

  calculateOverallAccuracy(trainingData) {
    let correct = 0;
    let total = 0;

    for (const sample of trainingData) {
      total++;
      const wouldBlock = sample.score >= 40;
      const shouldBlock = sample.actualAction === 'block';

      if (wouldBlock === shouldBlock) {
        correct++;
      }
    }

    return total > 0 ? correct / total : 0;
  }

  async getReviewQueue(options = {}) {
    const { priority, limit = 50 } = options;
    const queues = [];

    if (priority) {
      const queueKey = `review_queue_${priority}`;
      const queue = await this.getBusinessConfig(queueKey, []);
      queues.push(...queue);
    } else {
      // Get all priority queues
      for (let p = 5; p >= 1; p--) {
        const queueKey = `review_queue_${p}`;
        const queue = await this.getBusinessConfig(queueKey, []);
        queues.push(...queue);
      }
    }

    // Sort by priority and queue time
    queues.sort((a, b) => {
      if (a.priority !== b.priority) return b.priority - a.priority;
      return new Date(a.queuedAt) - new Date(b.queuedAt);
    });

    return queues.slice(0, limit);
  }

  async getCapabilities() {
    return [
      ...super.getCapabilities(),
      'auto_moderation',
      'machine_learning',
      'bulk_processing',
      'rule_learning',
      'queue_management'
    ];
  }

  async calculateBusinessMetric(metricName, timeRange) {
    switch (metricName) {
      case 'auto_moderation_efficiency':
        const stats = await this.getAutoModerationStats(timeRange);
        return {
          value: stats.automationRate,
          unit: 'percentage',
          description: 'Content auto-moderated without human intervention'
        };

      case 'auto_moderation_accuracy':
        const accuracyStats = await this.getAutoModerationStats(timeRange);
        return {
          value: accuracyStats.avgConfidence,
          unit: 'confidence_score',
          description: 'Average confidence in auto-moderation decisions'
        };

      default:
        return super.calculateBusinessMetric(metricName, timeRange);
    }
  }
}

module.exports = AutoModerator;
