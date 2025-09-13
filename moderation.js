// TPT Decentralized Social Network - Content Moderation System

const { cacheManager } = require('./cache');

class ContentModerationEngine {
  constructor(dbConfig) {
    this.db = dbConfig;
    this.moderationRules = new Map();
    this.contentFilters = new Map();
    this.reportedContent = new Map();
    this.blockedUsers = new Set();
    this.mutedWords = new Set();
    this.spamPatterns = new Map();

    this.initializeModerationRules();
  }

  // Initialize default moderation rules
  initializeModerationRules() {
    // Content filters
    this.contentFilters.set('profanity', {
      enabled: true,
      severity: 'high',
      action: 'censor',
      patterns: [
        /\b(fuck|shit|cunt|damn|bitch|asshole)\b/gi,
        /\b(nigger|chink|spic|wetback)\b/gi,
        /\b(retard|idiot|stupid|dumb)\b/gi
      ]
    });

    this.contentFilters.set('spam', {
      enabled: true,
      severity: 'medium',
      action: 'flag',
      patterns: [
        /(\b(?:buy|sell|purchase|order)\b.*\b(?:now|today|immediately)\b)/gi,
        /(\b(?:free|cheap|discount)\b.*\b(?:money|cash|bitcoin|crypto)\b)/gi,
        /(https?:\/\/[^\s]+)/gi // URL detection
      ]
    });

    this.contentFilters.set('harassment', {
      enabled: true,
      severity: 'high',
      action: 'block',
      patterns: [
        /\b(threat|kill|hurt|damage)\b.*\b(you|your|them|their)\b/gi,
        /\b(stalk|harass|bully)\b/gi,
        /\b(suicide|self-harm|cutting)\b/gi
      ]
    });

    // Muted words (less severe)
    this.mutedWords.add('politics');
    this.mutedWords.add('religion');
    this.mutedWords.add('nsfw');
    this.mutedWords.add('adult');

    // Spam patterns
    this.spamPatterns.set('repeated_chars', /(.)\1{4,}/g);
    this.spamPatterns.set('caps_lock', /[A-Z]{10,}/g);
    this.spamPatterns.set('excessive_punctuation', /[!?.]{3,}/g);
  }

  // Moderate content before posting
  async moderateContent(content, userId, contentType = 'post') {
    const moderationResult = {
      approved: true,
      flagged: false,
      blocked: false,
      reasons: [],
      actions: [],
      score: 0
    };

    try {
      // Check user status
      if (this.blockedUsers.has(userId)) {
        moderationResult.approved = false;
        moderationResult.blocked = true;
        moderationResult.reasons.push('User is blocked');
        return moderationResult;
      }

      // Apply content filters
      for (const [filterName, filter] of this.contentFilters.entries()) {
        if (filter.enabled) {
          const violations = this.checkFilter(content, filter.patterns);
          if (violations.length > 0) {
            moderationResult.flagged = true;
            moderationResult.reasons.push(`${filterName} violation`);
            moderationResult.score += this.getSeverityScore(filter.severity);

            if (filter.action === 'block') {
              moderationResult.approved = false;
              moderationResult.blocked = true;
            }
          }
        }
      }

      // Check for spam patterns
      for (const [patternName, pattern] of this.spamPatterns.entries()) {
        if (pattern.test(content)) {
          moderationResult.flagged = true;
          moderationResult.reasons.push(`Spam pattern: ${patternName}`);
          moderationResult.score += 20;
        }
      }

      // Check content length
      if (content.length < 10) {
        moderationResult.flagged = true;
        moderationResult.reasons.push('Content too short');
        moderationResult.score += 10;
      } else if (content.length > 10000) {
        moderationResult.flagged = true;
        moderationResult.reasons.push('Content too long');
        moderationResult.score += 15;
      }

      // Check for muted words
      for (const word of this.mutedWords) {
        if (content.toLowerCase().includes(word)) {
          moderationResult.flagged = true;
          moderationResult.reasons.push(`Contains muted word: ${word}`);
          moderationResult.score += 5;
        }
      }

      // Determine final action based on score
      if (moderationResult.score >= 50) {
        moderationResult.approved = false;
        moderationResult.blocked = true;
        moderationResult.actions.push('content_blocked');
      } else if (moderationResult.score >= 25) {
        moderationResult.approved = false;
        moderationResult.actions.push('content_flagged');
      }

      // Log moderation result
      await this.logModerationResult(userId, contentType, content, moderationResult);

      return moderationResult;

    } catch (err) {
      console.error('Content moderation error:', err);
      // In case of error, allow content but flag it
      moderationResult.flagged = true;
      moderationResult.reasons.push('Moderation system error');
      return moderationResult;
    }
  }

  // Check content against filter patterns
  checkFilter(content, patterns) {
    const violations = [];

    for (const pattern of patterns) {
      const matches = content.match(pattern);
      if (matches) {
        violations.push(...matches);
      }
    }

    return violations;
  }

  // Get severity score
  getSeverityScore(severity) {
    const scores = {
      'low': 5,
      'medium': 15,
      'high': 30,
      'critical': 50
    };
    return scores[severity] || 10;
  }

  // Report content for moderation
  async reportContent(reporterId, contentId, contentType, reason, description = '') {
    const reportId = Date.now().toString();

    const report = {
      id: reportId,
      reporterId,
      contentId,
      contentType,
      reason,
      description,
      status: 'pending',
      createdAt: new Date().toISOString(),
      reviewedAt: null,
      reviewedBy: null,
      action: null
    };

    // Store report
    if (!this.reportedContent.has(contentId)) {
      this.reportedContent.set(contentId, []);
    }
    this.reportedContent.get(contentId).push(report);

    // Cache report
    cacheManager.contentCache.setContent(`report:${reportId}`, report, 'application/json');

    // Log report
    console.log(`Content reported: ${contentType}:${contentId} by user ${reporterId} for ${reason}`);

    return reportId;
  }

  // Review reported content
  async reviewReport(reportId, moderatorId, action, notes = '') {
    // Find report
    let report = null;
    for (const [contentId, reports] of this.reportedContent.entries()) {
      report = reports.find(r => r.id === reportId);
      if (report) break;
    }

    if (!report) {
      throw new Error('Report not found');
    }

    // Update report
    report.status = 'reviewed';
    report.reviewedAt = new Date().toISOString();
    report.reviewedBy = moderatorId;
    report.action = action;
    report.notes = notes;

    // Take action based on decision
    switch (action) {
      case 'approve':
        await this.approveContent(report.contentId, report.contentType);
        break;
      case 'remove':
        await this.removeContent(report.contentId, report.contentType);
        break;
      case 'block_user':
        await this.blockUser(report.reporterId);
        break;
      case 'warn_user':
        await this.warnUser(report.reporterId, notes);
        break;
    }

    // Update cache
    cacheManager.contentCache.setContent(`report:${reportId}`, report, 'application/json');

    return report;
  }

  // Approve content
  async approveContent(contentId, contentType) {
    // In a real implementation, this would update the database
    console.log(`Content approved: ${contentType}:${contentId}`);
  }

  // Remove content
  async removeContent(contentId, contentType) {
    // In a real implementation, this would remove from database and IPFS
    console.log(`Content removed: ${contentType}:${contentId}`);
  }

  // Block user
  async blockUser(userId) {
    this.blockedUsers.add(userId);
    console.log(`User blocked: ${userId}`);
  }

  // Warn user
  async warnUser(userId, message) {
    // In a real implementation, this would send a notification
    console.log(`User warned: ${userId} - ${message}`);
  }

  // Get moderation statistics
  async getModerationStats(timeRange = '24h') {
    const stats = {
      totalReports: 0,
      pendingReports: 0,
      resolvedReports: 0,
      blockedUsers: this.blockedUsers.size,
      flaggedContent: 0,
      moderationActions: {
        approved: 0,
        removed: 0,
        blocked: 0,
        warned: 0
      }
    };

    // Count reports
    for (const reports of this.reportedContent.values()) {
      stats.totalReports += reports.length;
      for (const report of reports) {
        if (report.status === 'pending') {
          stats.pendingReports++;
        } else {
          stats.resolvedReports++;
        }

        if (report.action) {
          stats.moderationActions[report.action] =
            (stats.moderationActions[report.action] || 0) + 1;
        }
      }
    }

    return stats;
  }

  // Get reported content
  async getReportedContent(status = 'pending', limit = 50) {
    const reports = [];

    for (const [contentId, contentReports] of this.reportedContent.entries()) {
      for (const report of contentReports) {
        if (report.status === status) {
          reports.push({
            ...report,
            contentId
          });
        }
      }
    }

    // Sort by creation date (newest first)
    reports.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return reports.slice(0, limit);
  }

  // Auto-moderate content (for high-volume scenarios)
  async autoModerate(content, userId, contentType) {
    const result = await this.moderateContent(content, userId, contentType);

    // Auto-approve low-risk content
    if (result.score < 10 && !result.blocked) {
      result.approved = true;
      result.flagged = false;
    }

    // Auto-block high-risk content
    if (result.score > 40) {
      result.approved = false;
      result.blocked = true;
    }

    return result;
  }

  // Train moderation model (placeholder for ML integration)
  async trainModerationModel(trainingData) {
    // In a real implementation, this would train an ML model
    console.log('Training moderation model with', trainingData.length, 'samples');

    // Placeholder for ML training logic
    return {
      accuracy: 0.95,
      precision: 0.92,
      recall: 0.88,
      trainedAt: new Date().toISOString()
    };
  }

  // Log moderation result
  async logModerationResult(userId, contentType, content, result) {
    const logEntry = {
      userId,
      contentType,
      contentLength: content.length,
      result,
      timestamp: new Date().toISOString()
    };

    // In a real implementation, this would be stored in a database
    console.log('Moderation log:', logEntry);

    // Cache recent logs
    const cacheKey = `moderation_log:${userId}:${Date.now()}`;
    cacheManager.contentCache.setContent(cacheKey, logEntry, 'application/json');
  }

  // Get user moderation history
  async getUserModerationHistory(userId, limit = 20) {
    // In a real implementation, this would query a database
    // For now, return mock data
    return [
      {
        id: '1',
        type: 'warning',
        reason: 'Inappropriate language',
        timestamp: new Date(Date.now() - 86400000).toISOString()
      },
      {
        id: '2',
        type: 'flag',
        reason: 'Spam content',
        timestamp: new Date(Date.now() - 172800000).toISOString()
      }
    ].slice(0, limit);
  }

  // Bulk moderate content
  async bulkModerate(contentIds, action, moderatorId, reason = '') {
    const results = [];

    for (const contentId of contentIds) {
      try {
        const result = await this.reviewReport(contentId, moderatorId, action, reason);
        results.push({ contentId, success: true, result });
      } catch (err) {
        results.push({ contentId, success: false, error: err.message });
      }
    }

    return results;
  }

  // Export moderation data
  async exportModerationData(format = 'json', timeRange = '30d') {
    const data = {
      reports: await this.getReportedContent('all'),
      stats: await this.getModerationStats(timeRange),
      blockedUsers: Array.from(this.blockedUsers),
      exportedAt: new Date().toISOString()
    };

    switch (format) {
      case 'csv':
        return this.convertModerationToCSV(data);
      case 'json':
      default:
        return JSON.stringify(data, null, 2);
    }
  }

  convertModerationToCSV(data) {
    let csv = 'Report ID,Reporter ID,Content ID,Reason,Status,Created At\n';

    for (const report of data.reports) {
      csv += `${report.id},${report.reporterId},${report.contentId},${report.reason},${report.status},${report.createdAt}\n`;
    }

    return csv;
  }

  // Clean up old moderation data
  async cleanupOldData(daysOld = 90) {
    const cutoffDate = new Date(Date.now() - (daysOld * 24 * 60 * 60 * 1000));

    // Clean up old reports
    for (const [contentId, reports] of this.reportedContent.entries()) {
      const filteredReports = reports.filter(report =>
        new Date(report.createdAt) > cutoffDate
      );

      if (filteredReports.length === 0) {
        this.reportedContent.delete(contentId);
      } else {
        this.reportedContent.set(contentId, filteredReports);
      }
    }

    console.log('Old moderation data cleaned up');
  }
}

module.exports = ContentModerationEngine;
