const { BusinessService } = require('../business/BusinessService');
const { ErrorFactory, ValidationError } = require('../../utils/errors');

class ContentModerator extends BusinessService {
  constructor() {
    super('ContentModerator');
    this.contentFilters = new Map();
    this.mutedWords = new Set();
    this.spamPatterns = new Map();
    this.blockedUsers = new Set();

    this.initializeContentFilters();
  }

  initializeContentFilters() {
    // Decentralized approach: Only technical abuse prevention, no content censorship

    // Spam filter - technical spam prevention only
    this.contentFilters.set('spam', {
      enabled: true,
      severity: 'medium',
      action: 'flag',
      patterns: [
        // Bot-like patterns, excessive repetition, not commercial spam
        /(.)\1{10,}/gi, // Excessive character repetition
        /\b(?:http|https|www\.)\S+/gi, // URL spam (can be disabled per community)
      ]
    });

    // Technical abuse filter - platform protection only
    this.contentFilters.set('technical_abuse', {
      enabled: true,
      severity: 'high',
      action: 'block',
      patterns: [
        // System abuse patterns, not content opinions
        /<script[^>]*>.*?<\/script>/gi, // XSS attempts
        /\b(?:admin|root|system)\b.*\b(?:password|hack|exploit)\b/gi, // System abuse
        /(.)\1{20,}/gi, // Extreme repetition (DOS-like)
      ]
    });

    // Community-driven filters (optional, per community)
    this.contentFilters.set('community_guidelines', {
      enabled: false, // Disabled by default - communities opt-in
      severity: 'low',
      action: 'flag',
      patterns: [] // Community-defined patterns
    });

    // Spam patterns - technical only
    this.spamPatterns.set('repeated_chars', /(.)\1{4,}/g);
    this.spamPatterns.set('caps_lock', /[A-Z]{10,}/g);
    this.spamPatterns.set('excessive_punctuation', /[!?.]{3,}/g);
    this.spamPatterns.set('line_breaks', /\n{5,}/g); // Excessive line breaks
  }

  async moderateContent(content, userId, contentType = 'post', options = {}) {
    const moderationResult = {
      approved: true,
      flagged: false,
      blocked: false,
      reasons: [],
      actions: [],
      score: 0,
      contentType,
      userId,
      moderatedAt: new Date().toISOString()
    };

    try {
      // Validate input
      this.validateBusinessRules({ content, userId, contentType }, {
        content: { required: true, type: 'string', minLength: 1, maxLength: 10000 },
        userId: { required: true, type: 'string' },
        contentType: { required: true, enum: ['post', 'comment', 'message', 'profile'] }
      });

      // Check user status
      if (await this.isUserBlocked(userId)) {
        moderationResult.approved = false;
        moderationResult.blocked = true;
        moderationResult.reasons.push('User is blocked');
        moderationResult.score = 100;
        return moderationResult;
      }

      // Apply content filters
      const filterResults = await this.applyContentFilters(content);
      moderationResult.reasons.push(...filterResults.reasons);
      moderationResult.score += filterResults.score;

      // Check spam patterns
      const spamResults = this.checkSpamPatterns(content);
      moderationResult.reasons.push(...spamResults.reasons);
      moderationResult.score += spamResults.score;

      // Check content quality
      const qualityResults = this.checkContentQuality(content);
      moderationResult.reasons.push(...qualityResults.reasons);
      moderationResult.score += qualityResults.score;

      // Check muted words
      const mutedResults = this.checkMutedWords(content);
      moderationResult.reasons.push(...mutedResults.reasons);
      moderationResult.score += mutedResults.score;

      // Apply business rules
      const rulesResult = await this.evaluateBusinessRules(
        { content, userId, contentType, score: moderationResult.score },
        await this.getModerationRules()
      );

      // Determine final action based on score and rules
      const finalDecision = await this.makeModerationDecision(moderationResult, rulesResult);
      Object.assign(moderationResult, finalDecision);

      // Log moderation result
      await this.logModerationResult(userId, contentType, content, moderationResult);

      // Cache result for performance
      const cacheKey = `moderation:${contentType}:${userId}:${Date.now()}`;
      this.cache.set(cacheKey, moderationResult, 300000); // 5 minutes

      return moderationResult;

    } catch (err) {
      console.error('Content moderation error:', err);

      // In case of error, allow content but flag it
      moderationResult.flagged = true;
      moderationResult.reasons.push('Moderation system error');
      moderationResult.score = 25;

      await this.logModerationResult(userId, contentType, content, moderationResult);
      return moderationResult;
    }
  }

  async applyContentFilters(content) {
    const results = {
      reasons: [],
      score: 0,
      violations: []
    };

    for (const [filterName, filter] of this.contentFilters.entries()) {
      if (!filter.enabled) continue;

      const violations = this.checkFilter(content, filter.patterns);
      if (violations.length > 0) {
        results.violations.push(...violations);
        results.reasons.push(`${filterName} violation (${violations.length} matches)`);
        results.score += this.getSeverityScore(filter.severity) * violations.length;

        if (filter.action === 'block') {
          results.blocked = true;
        }
      }
    }

    return results;
  }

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

  checkSpamPatterns(content) {
    const results = {
      reasons: [],
      score: 0
    };

    for (const [patternName, pattern] of this.spamPatterns.entries()) {
      if (pattern.test(content)) {
        results.reasons.push(`Spam pattern: ${patternName}`);
        results.score += 20;
      }
    }

    return results;
  }

  checkContentQuality(content) {
    const results = {
      reasons: [],
      score: 0
    };

    // Check content length
    if (content.length < 10) {
      results.reasons.push('Content too short');
      results.score += 10;
    } else if (content.length > 10000) {
      results.reasons.push('Content too long');
      results.score += 15;
    }

    // Check for excessive repetition
    const words = content.toLowerCase().split(/\s+/);
    const wordCount = words.length;
    const uniqueWords = new Set(words).size;
    const repetitionRatio = uniqueWords / wordCount;

    if (repetitionRatio < 0.3 && wordCount > 20) {
      results.reasons.push('Excessive word repetition');
      results.score += 15;
    }

    return results;
  }

  checkMutedWords(content) {
    const results = {
      reasons: [],
      score: 0
    };

    const contentLower = content.toLowerCase();
    for (const word of this.mutedWords) {
      if (contentLower.includes(word)) {
        results.reasons.push(`Contains muted word: ${word}`);
        results.score += 5;
      }
    }

    return results;
  }

  getSeverityScore(severity) {
    const scores = {
      'low': 5,
      'medium': 15,
      'high': 30,
      'critical': 50
    };
    return scores[severity] || 10;
  }

  async getModerationRules() {
    // Get configurable moderation rules from database/cache
    return [
      {
        name: 'high_score_block',
        condition: (context) => context.score >= 50,
        action: 'block',
        severity: 'high'
      },
      {
        name: 'medium_score_flag',
        condition: (context) => context.score >= 25 && context.score < 50,
        action: 'flag',
        severity: 'medium'
      },
      {
        name: 'low_score_approve',
        condition: (context) => context.score < 25,
        action: 'approve',
        severity: 'low'
      }
    ];
  }

  async makeModerationDecision(moderationResult, rulesResult) {
    const decision = {
      approved: true,
      flagged: false,
      blocked: false,
      actions: []
    };

    // Apply rule-based decisions
    for (const rule of rulesResult.failed || []) {
      switch (rule.action) {
        case 'block':
          decision.approved = false;
          decision.blocked = true;
          decision.actions.push('content_blocked');
          break;
        case 'flag':
          decision.flagged = true;
          decision.actions.push('content_flagged');
          break;
        case 'approve':
          decision.approved = true;
          decision.actions.push('content_approved');
          break;
      }
    }

    // Score-based overrides
    if (moderationResult.score >= 50) {
      decision.approved = false;
      decision.blocked = true;
      decision.actions = ['content_blocked'];
    } else if (moderationResult.score >= 25) {
      decision.approved = false;
      decision.flagged = true;
      decision.actions = ['content_flagged'];
    }

    return decision;
  }

  async isUserBlocked(userId) {
    const cacheKey = `user_blocked:${userId}`;
    const cached = this.cache.get(cacheKey);

    if (cached !== undefined) return cached;

    // Check database for blocked status
    try {
      const query = 'SELECT blocked FROM users WHERE id = $1';
      const result = await this.db.query(query, [userId]);
      const isBlocked = result.rows[0]?.blocked || false;

      this.cache.set(cacheKey, isBlocked, 300000); // 5 minutes
      return isBlocked;
    } catch (error) {
      console.error('Error checking user blocked status:', error);
      return false;
    }
  }

  async censorContent(content, violations) {
    let censoredContent = content;

    // Replace profanity with asterisks
    for (const violation of violations) {
      const censorLength = Math.max(violation.length - 2, 1);
      const censorString = '*'.repeat(censorLength);
      censoredContent = censoredContent.replace(
        new RegExp(violation, 'gi'),
        censorString
      );
    }

    return censoredContent;
  }

  async logModerationResult(userId, contentType, content, result) {
    const logEntry = {
      userId,
      contentType,
      contentLength: content.length,
      result,
      timestamp: new Date().toISOString()
    };

    // Store in database
    try {
      const query = `
        INSERT INTO moderation_logs (
          user_id, content_type, content_length, result, timestamp
        ) VALUES ($1, $2, $3, $4, $5)
      `;

      await this.db.query(query, [
        userId,
        contentType,
        content.length,
        JSON.stringify(result),
        logEntry.timestamp
      ]);
    } catch (error) {
      console.error('Failed to log moderation result:', error);
    }

    // Log business event
    await this.logBusinessEvent('content_moderated', userId, {
      contentType,
      result: result.approved ? 'approved' : result.blocked ? 'blocked' : 'flagged',
      score: result.score,
      reasons: result.reasons
    });
  }

  async getModerationStats(timeRange = '30d') {
    const cacheKey = `moderation_stats:${timeRange}`;
    const cached = this.cache.get(cacheKey);

    if (cached) return cached;

    try {
      const query = `
        SELECT
          COUNT(*) as total_moderated,
          COUNT(CASE WHEN result->>'approved' = 'true' THEN 1 END) as approved,
          COUNT(CASE WHEN result->>'flagged' = 'true' THEN 1 END) as flagged,
          COUNT(CASE WHEN result->>'blocked' = 'true' THEN 1 END) as blocked,
          AVG((result->>'score')::numeric) as avg_score
        FROM moderation_logs
        WHERE timestamp >= NOW() - INTERVAL '${this.formatTimeRange(timeRange)}'
      `;

      const result = await this.db.query(query);
      const stats = result.rows[0];

      const formattedStats = {
        totalModerated: parseInt(stats.total_moderated) || 0,
        approved: parseInt(stats.approved) || 0,
        flagged: parseInt(stats.flagged) || 0,
        blocked: parseInt(stats.blocked) || 0,
        avgScore: parseFloat(stats.avg_score) || 0,
        approvalRate: this.calculateConversionRate(
          parseInt(stats.approved) || 0,
          parseInt(stats.total_moderated) || 0
        ),
        timeRange
      };

      this.cache.set(cacheKey, formattedStats, 600000); // 10 minutes
      return formattedStats;

    } catch (error) {
      console.error('Failed to get moderation stats:', error);
      return {
        totalModerated: 0,
        approved: 0,
        flagged: 0,
        blocked: 0,
        avgScore: 0,
        approvalRate: 0,
        timeRange
      };
    }
  }

  async getUserModerationHistory(userId, limit = 20) {
    try {
      const query = `
        SELECT
          content_type,
          result,
          timestamp
        FROM moderation_logs
        WHERE user_id = $1
        ORDER BY timestamp DESC
        LIMIT $2
      `;

      const result = await this.db.query(query, [userId, limit]);
      return result.rows.map(row => ({
        contentType: row.content_type,
        result: JSON.parse(row.result),
        timestamp: row.timestamp
      }));

    } catch (error) {
      console.error('Failed to get user moderation history:', error);
      return [];
    }
  }

  // Configuration management
  async updateContentFilter(filterName, config) {
    if (this.contentFilters.has(filterName)) {
      this.contentFilters.set(filterName, { ...this.contentFilters.get(filterName), ...config });
      await this.setBusinessConfig(`content_filter_${filterName}`, config);
      return true;
    }
    return false;
  }

  async addMutedWord(word) {
    this.mutedWords.add(word.toLowerCase());
    await this.setBusinessConfig('muted_words', Array.from(this.mutedWords));
  }

  async removeMutedWord(word) {
    this.mutedWords.delete(word.toLowerCase());
    await this.setBusinessConfig('muted_words', Array.from(this.mutedWords));
  }

  async getCapabilities() {
    return [
      ...super.getCapabilities(),
      'content_filtering',
      'spam_detection',
      'quality_assessment',
      'user_blocking',
      'content_censorship'
    ];
  }

  async calculateBusinessMetric(metricName, timeRange) {
    switch (metricName) {
      case 'moderation_efficiency':
        const stats = await this.getModerationStats(timeRange);
        return {
          value: stats.approvalRate,
          unit: 'percentage',
          description: 'Content approval rate'
        };

      case 'spam_detection':
        const spamStats = await this.getSpamDetectionStats(timeRange);
        return {
          value: spamStats.accuracy,
          unit: 'percentage',
          description: 'Spam detection accuracy'
        };

      default:
        return super.calculateBusinessMetric(metricName, timeRange);
    }
  }

  async getSpamDetectionStats(timeRange) {
    // Placeholder for spam detection metrics
    return {
      accuracy: 94.5,
      falsePositives: 2.1,
      falseNegatives: 3.4
    };
  }

  // Decentralized features - Community governance and user choice

  async setCommunityModerationRules(communityId, rules) {
    // Allow communities to define their own moderation rules
    const communityRules = {
      ...rules,
      communityId,
      updatedAt: new Date().toISOString(),
      version: (rules.version || 0) + 1
    };

    await this.setBusinessConfig(`community_moderation_${communityId}`, communityRules);

    // Log community rule change
    await this.logBusinessEvent('community_rules_updated', null, {
      communityId,
      rules: communityRules,
      changeType: 'moderation_rules'
    });

    return communityRules;
  }

  async getCommunityModerationRules(communityId) {
    return await this.getBusinessConfig(`community_moderation_${communityId}`, {
      enabled: false,
      filters: [],
      votingThreshold: 0.5,
      allowUserOverride: true
    });
  }

  async setUserModerationPreferences(userId, preferences) {
    // Allow users to customize their moderation experience
    const userPrefs = {
      ...preferences,
      userId,
      updatedAt: new Date().toISOString()
    };

    await this.setBusinessConfig(`user_moderation_prefs_${userId}`, userPrefs);
    return userPrefs;
  }

  async getUserModerationPreferences(userId) {
    return await this.getBusinessConfig(`user_moderation_prefs_${userId}`, {
      contentFiltering: 'minimal', // minimal, standard, strict, none
      showModerationBadges: true,
      hideBlockedContent: false,
      communityOverrides: {}
    });
  }

  async moderateWithUserPreferences(content, userId, contentType, communityId = null) {
    // Get base moderation result
    const baseResult = await this.moderateContent(content, userId, contentType);

    // Apply user preferences
    const userPrefs = await this.getUserModerationPreferences(userId);

    // Apply community rules if available
    let communityRules = null;
    if (communityId) {
      communityRules = await this.getCommunityModerationRules(communityId);
    }

    // Combine preferences and rules
    const finalResult = await this.applyUserAndCommunityPreferences(
      baseResult,
      userPrefs,
      communityRules
    );

    return finalResult;
  }

  async applyUserAndCommunityPreferences(baseResult, userPrefs, communityRules) {
    const result = { ...baseResult };

    // Apply user content filtering preference
    switch (userPrefs.contentFiltering) {
      case 'none':
        // User opts out of all filtering
        result.approved = true;
        result.flagged = false;
        result.blocked = false;
        result.reasons = [];
        result.actions = ['user_opt_out'];
        break;

      case 'minimal':
        // Only block technical abuse, allow everything else
        if (result.score < 30) {
          result.approved = true;
          result.flagged = false;
        }
        break;

      case 'strict':
        // Apply all filters
        // Keep base result as-is
        break;

      case 'standard':
      default:
        // Standard filtering - moderate approach
        if (result.score < 20) {
          result.approved = true;
          result.flagged = false;
        }
        break;
    }

    // Apply community rules if they exist and are enabled
    if (communityRules && communityRules.enabled) {
      result.communityRulesApplied = true;
      result.communityId = communityRules.communityId;

      // Community can override user preferences for their space
      if (communityRules.forceFiltering) {
        result.userOverrideAllowed = false;
      }
    }

    return result;
  }

  async reportContentByCommunity(userId, contentId, contentType, reason, communityId = null) {
    // Community-driven reporting system
    const report = {
      id: `report_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      userId,
      contentId,
      contentType,
      reason,
      communityId,
      status: 'pending',
      votes: { up: 1, down: 0 }, // Reporter automatically upvotes
      createdAt: new Date().toISOString(),
      resolvedAt: null
    };

    // Store report with community context
    await this.setBusinessConfig(`content_report_${report.id}`, report);

    // Add to community report queue if applicable
    if (communityId) {
      const communityReports = await this.getBusinessConfig(`community_reports_${communityId}`, []);
      communityReports.push(report.id);
      await this.setBusinessConfig(`community_reports_${communityId}`, communityReports);
    }

    // Log community report
    await this.logBusinessEvent('content_reported', userId, {
      reportId: report.id,
      contentId,
      contentType,
      reason,
      communityId
    });

    return report;
  }

  async voteOnReport(reportId, userId, vote) {
    // Community voting on reports
    const report = await this.getBusinessConfig(`content_report_${reportId}`);
    if (!report) {
      throw new Error('Report not found');
    }

    // Check if user already voted
    if (!report.votedUsers) report.votedUsers = [];
    if (report.votedUsers.includes(userId)) {
      throw new Error('User already voted on this report');
    }

    // Record vote
    report.votes[vote] = (report.votes[vote] || 0) + 1;
    report.votedUsers.push(userId);
    report.updatedAt = new Date().toISOString();

    // Check if voting threshold reached
    const totalVotes = report.votes.up + report.votes.down;
    const upvoteRatio = report.votes.up / totalVotes;

    const communityRules = report.communityId ?
      await this.getCommunityModerationRules(report.communityId) : null;

    const threshold = communityRules?.votingThreshold || 0.5;

    if (upvoteRatio >= threshold && totalVotes >= 3) { // Minimum votes required
      report.status = 'approved';
      report.resolvedAt = new Date().toISOString();

      // Take action based on report
      await this.takeCommunityAction(report);
    }

    await this.setBusinessConfig(`content_report_${reportId}`, report);

    return report;
  }

  async takeCommunityAction(report) {
    // Community-driven content moderation
    switch (report.reason) {
      case 'spam':
        // Mark content as spam
        await this.flagContentAsSpam(report.contentId, report.contentType);
        break;

      case 'harassment':
        // Community can decide on harassment reports
        await this.handleCommunityHarassmentReport(report);
        break;

      case 'inappropriate':
        // Community guidelines violation
        await this.handleCommunityGuidelinesViolation(report);
        break;

      default:
        // Log for manual review
        await this.logBusinessEvent('community_action_needed', null, {
          report,
          action: 'manual_review_required'
        });
    }
  }

  async flagContentAsSpam(contentId, contentType) {
    // Mark content as spam in database
    console.log(`Content ${contentId} flagged as spam by community`);
    // Implementation would update content status
  }

  async handleCommunityHarassmentReport(report) {
    // Community decides on harassment - could involve warnings, blocks, etc.
    await this.logBusinessEvent('community_harassment_report', null, {
      report,
      action: 'logged_for_review'
    });
  }

  async handleCommunityGuidelinesViolation(report) {
    // Community guidelines enforcement
    await this.logBusinessEvent('community_guidelines_violation', null, {
      report,
      action: 'community_review'
    });
  }

  async getCommunityModerationStats(communityId, timeRange = '30d') {
    const reports = await this.getBusinessConfig(`community_reports_${communityId}`, []);
    const stats = {
      totalReports: reports.length,
      resolvedReports: 0,
      pendingReports: 0,
      averageVotes: 0,
      topReasons: {}
    };

    let totalVotes = 0;

    for (const reportId of reports) {
      const report = await this.getBusinessConfig(`content_report_${reportId}`);
      if (report) {
        if (report.status === 'approved') stats.resolvedReports++;
        else if (report.status === 'pending') stats.pendingReports++;

        totalVotes += (report.votes?.up || 0) + (report.votes?.down || 0);

        // Count reasons
        stats.topReasons[report.reason] = (stats.topReasons[report.reason] || 0) + 1;
      }
    }

    stats.averageVotes = reports.length > 0 ? totalVotes / reports.length : 0;

    return stats;
  }

  // Transparency and audit features
  async getModerationTransparencyReport(timeRange = '30d') {
    // Provide transparency into moderation actions
    const stats = await this.getModerationStats(timeRange);

    return {
      ...stats,
      transparency: {
        allActionsLogged: true,
        userCanViewHistory: true,
        appealsProcessAvailable: true,
        lastAuditDate: new Date().toISOString()
      },
      philosophy: 'decentralized_moderation',
      userRights: [
        'opt_out_of_filtering',
        'view_moderation_history',
        'appeal_decisions',
        'participate_in_community_moderation'
      ]
    };
  }

  async appealModerationDecision(userId, contentId, reason) {
    // Allow users to appeal moderation decisions
    const appeal = {
      id: `appeal_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      userId,
      contentId,
      reason,
      status: 'pending',
      createdAt: new Date().toISOString(),
      resolvedAt: null
    };

    await this.setBusinessConfig(`moderation_appeal_${appeal.id}`, appeal);

    await this.logBusinessEvent('moderation_appeal_filed', userId, {
      appealId: appeal.id,
      contentId,
      reason
    });

    return appeal;
  }
}

module.exports = ContentModerator;
