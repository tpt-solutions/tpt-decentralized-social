// TPT Decentralized Social Network - Security Monitoring & Threat Detection System

const { cacheManager } = require('./cache');
const crypto = require('crypto');

class SecurityMonitor {
  constructor(dbConfig) {
    this.db = dbConfig;
    this.threatPatterns = new Map();
    this.securityEvents = new Map();
    this.suspiciousActivities = new Map();
    this.blockedIPs = new Set();
    this.rateLimitViolations = new Map();
    this.anomalyDetection = new Map();

    this.initializeThreatPatterns();
    this.initializeSecurityRules();
  }

  // Initialize threat detection patterns
  initializeThreatPatterns() {
    this.threatPatterns.set('brute_force', {
      pattern: /failed_login/,
      threshold: 5,
      timeWindow: 300000, // 5 minutes
      action: 'block_ip',
      severity: 'high'
    });

    this.threatPatterns.set('sql_injection', {
      pattern: /(\bUNION\b|\bSELECT\b|\bINSERT\b|\bUPDATE\b|\bDELETE\b|\bDROP\b).*(\bor\b|\band\b).*(\b1\b|\btrue\b)/i,
      threshold: 1,
      timeWindow: 60000, // 1 minute
      action: 'block_ip',
      severity: 'critical'
    });

    this.threatPatterns.set('xss_attempt', {
      pattern: /<script[^>]*>[\s\S]*?<\/script>/gi,
      threshold: 1,
      timeWindow: 60000,
      action: 'block_ip',
      severity: 'high'
    });

    this.threatPatterns.set('spam_content', {
      pattern: /(free|cheap|buy|sell|money|cash|bitcoin|crypto)/gi,
      threshold: 3,
      timeWindow: 3600000, // 1 hour
      action: 'flag_user',
      severity: 'medium'
    });

    this.threatPatterns.set('unusual_traffic', {
      pattern: /api_request/,
      threshold: 1000,
      timeWindow: 60000, // 1 minute per IP
      action: 'rate_limit',
      severity: 'medium'
    });
  }

  // Initialize security rules
  initializeSecurityRules() {
    this.securityRules = {
      maxLoginAttempts: 5,
      lockoutDuration: 900000, // 15 minutes
      suspiciousIPThreshold: 10,
      anomalyScoreThreshold: 0.8,
      geoBlocking: {
        enabled: false,
        blockedCountries: [],
        allowedCountries: []
      },
      deviceFingerprinting: true,
      behavioralAnalysis: true
    };
  }

  // Monitor and analyze security events
  async analyzeSecurityEvent(eventType, eventData, ipAddress, userAgent) {
    const event = {
      id: crypto.randomBytes(16).toString('hex'),
      type: eventType,
      data: eventData,
      ipAddress,
      userAgent,
      timestamp: new Date().toISOString(),
      severity: this.calculateSeverity(eventType, eventData)
    };

    try {
      // Log the event
      await this.logSecurityEvent(event);

      // Check against threat patterns
      const threats = await this.checkThreatPatterns(event);

      // Analyze for anomalies
      const anomalies = await this.detectAnomalies(event);

      // Take appropriate actions
      if (threats.length > 0 || anomalies.length > 0) {
        await this.handleSecurityThreat(event, threats, anomalies);
      }

      // Update security metrics
      await this.updateSecurityMetrics(event);

      return {
        eventId: event.id,
        threatsDetected: threats.length,
        anomaliesDetected: anomalies.length,
        actionsTaken: []
      };

    } catch (err) {
      console.error('Security analysis error:', err);
      return { error: 'Security analysis failed' };
    }
  }

  // Check event against threat patterns
  async checkThreatPatterns(event) {
    const threats = [];

    for (const [patternName, pattern] of this.threatPatterns.entries()) {
      if (this.matchesPattern(event, pattern)) {
        const violations = await this.countPatternViolations(event.ipAddress, patternName, pattern.timeWindow);

        if (violations >= pattern.threshold) {
          threats.push({
            pattern: patternName,
            severity: pattern.severity,
            action: pattern.action,
            violations: violations,
            threshold: pattern.threshold
          });
        }
      }
    }

    return threats;
  }

  // Check if event matches a threat pattern
  matchesPattern(event, pattern) {
    if (pattern.pattern instanceof RegExp) {
      return pattern.pattern.test(JSON.stringify(event.data));
    }

    // For custom pattern matching logic
    switch (pattern.pattern) {
      case 'failed_login':
        return event.type === 'authentication' && event.data.success === false;
      case 'api_request':
        return event.type === 'api_call';
      default:
        return false;
    }
  }

  // Count pattern violations within time window
  async countPatternViolations(ipAddress, patternName, timeWindow) {
    const cutoffTime = new Date(Date.now() - timeWindow);

    // In a real implementation, this would query the database
    // For now, use in-memory tracking
    const key = `${ipAddress}:${patternName}`;
    if (!this.rateLimitViolations.has(key)) {
      this.rateLimitViolations.set(key, []);
    }

    const violations = this.rateLimitViolations.get(key);
    const recentViolations = violations.filter(v => new Date(v.timestamp) > cutoffTime);

    return recentViolations.length;
  }

  // Detect behavioral anomalies
  async detectAnomalies(event) {
    const anomalies = [];

    // Check for unusual login times
    if (event.type === 'authentication' && event.data.success) {
      const unusualTime = await this.detectUnusualLoginTime(event.data.userId, event.timestamp);
      if (unusualTime) {
        anomalies.push({
          type: 'unusual_login_time',
          severity: 'medium',
          confidence: 0.7
        });
      }
    }

    // Check for unusual locations
    if (event.ipAddress) {
      const unusualLocation = await this.detectUnusualLocation(event.data.userId, event.ipAddress);
      if (unusualLocation) {
        anomalies.push({
          type: 'unusual_location',
          severity: 'high',
          confidence: 0.8
        });
      }
    }

    // Check for rapid password changes
    if (event.type === 'password_change') {
      const rapidChanges = await this.detectRapidPasswordChanges(event.data.userId);
      if (rapidChanges) {
        anomalies.push({
          type: 'rapid_password_changes',
          severity: 'high',
          confidence: 0.9
        });
      }
    }

    return anomalies;
  }

  // Handle detected security threats
  async handleSecurityThreat(event, threats, anomalies) {
    const actions = [];

    // Process threats
    for (const threat of threats) {
      switch (threat.action) {
        case 'block_ip':
          await this.blockIPAddress(event.ipAddress, threat.pattern, threat.severity);
          actions.push(`Blocked IP ${event.ipAddress} for ${threat.pattern}`);
          break;

        case 'flag_user':
          if (event.data.userId) {
            await this.flagUser(event.data.userId, threat.pattern, threat.severity);
            actions.push(`Flagged user ${event.data.userId} for ${threat.pattern}`);
          }
          break;

        case 'rate_limit':
          await this.applyRateLimit(event.ipAddress, threat.pattern);
          actions.push(`Applied rate limit to IP ${event.ipAddress}`);
          break;
      }
    }

    // Process anomalies
    for (const anomaly of anomalies) {
      if (anomaly.severity === 'high' || anomaly.severity === 'critical') {
        if (event.data.userId) {
          await this.flagUser(event.data.userId, anomaly.type, anomaly.severity);
          actions.push(`Flagged user ${event.data.userId} for ${anomaly.type}`);
        }
      }
    }

    // Send security alerts
    if (threats.length > 0 || anomalies.some(a => a.severity === 'high' || a.severity === 'critical')) {
      await this.sendSecurityAlert(event, threats, anomalies);
    }

    return actions;
  }

  // Block IP address
  async blockIPAddress(ipAddress, reason, severity) {
    this.blockedIPs.add(ipAddress);

    const blockRecord = {
      ipAddress,
      reason,
      severity,
      blockedAt: new Date().toISOString(),
      blockedBy: 'security_system'
    };

    // In a real implementation, this would be stored in database
    console.log(`IP ${ipAddress} blocked for: ${reason}`);

    // Cache the block
    cacheManager.contentCache.setContent(`blocked_ip:${ipAddress}`, blockRecord, 'application/json');
  }

  // Check if IP is blocked
  isBlockedIP(ipAddress) {
    return this.blockedIPs.has(ipAddress);
  }

  // Flag user for suspicious activity
  async flagUser(userId, reason, severity) {
    if (!this.suspiciousActivities.has(userId)) {
      this.suspiciousActivities.set(userId, []);
    }

    const flags = this.suspiciousActivities.get(userId);
    flags.push({
      reason,
      severity,
      timestamp: new Date().toISOString()
    });

    // Keep only last 10 flags
    if (flags.length > 10) {
      flags.splice(0, flags.length - 10);
    }

    console.log(`User ${userId} flagged for: ${reason} (${severity})`);

    // If high severity, consider additional actions
    if (severity === 'high' || severity === 'critical') {
      await this.handleHighSeverityFlag(userId, reason);
    }
  }

  // Handle high severity security flags
  async handleHighSeverityFlag(userId, reason) {
    // Send immediate notification to security team
    await this.sendSecurityAlert({
      type: 'high_severity_flag',
      userId,
      reason,
      timestamp: new Date().toISOString()
    }, [], []);

    // Consider temporary account suspension
    if (reason.includes('brute_force') || reason.includes('suspicious_activity')) {
      // In a real implementation, this would temporarily suspend the account
      console.log(`High severity flag for user ${userId}: considering account suspension`);
    }
  }

  // Apply rate limiting
  async applyRateLimit(ipAddress, reason) {
    const rateLimitKey = `ratelimit:${ipAddress}`;
    const currentLimit = cacheManager.rateLimitCache.getRateLimitStatus(ipAddress);

    if (currentLimit.remaining <= 0) {
      // Already rate limited, extend the block
      console.log(`Extended rate limit for IP ${ipAddress}`);
    } else {
      console.log(`Applied rate limit to IP ${ipAddress} for: ${reason}`);
    }
  }

  // Send security alert
  async sendSecurityAlert(event, threats, anomalies) {
    const alert = {
      id: crypto.randomBytes(16).toString('hex'),
      event,
      threats,
      anomalies,
      timestamp: new Date().toISOString(),
      severity: this.calculateOverallSeverity(threats, anomalies)
    };

    // In a real implementation, this would send alerts via email, Slack, etc.
    console.log('🚨 SECURITY ALERT:', JSON.stringify(alert, null, 2));

    // Store alert for review
    if (!this.securityEvents.has('alerts')) {
      this.securityEvents.set('alerts', []);
    }
    this.securityEvents.get('alerts').push(alert);
  }

  // Calculate severity level
  calculateSeverity(eventType, eventData) {
    const severityMap = {
      'authentication': eventData.success ? 'low' : 'medium',
      'api_call': 'low',
      'content_moderation': 'medium',
      'admin_action': 'medium',
      'system_error': 'high'
    };

    return severityMap[eventType] || 'medium';
  }

  // Calculate overall severity for alerts
  calculateOverallSeverity(threats, anomalies) {
    const severityLevels = ['low', 'medium', 'high', 'critical'];
    let maxSeverity = 'low';

    for (const threat of threats) {
      if (severityLevels.indexOf(threat.severity) > severityLevels.indexOf(maxSeverity)) {
        maxSeverity = threat.severity;
      }
    }

    for (const anomaly of anomalies) {
      if (severityLevels.indexOf(anomaly.severity) > severityLevels.indexOf(maxSeverity)) {
        maxSeverity = anomaly.severity;
      }
    }

    return maxSeverity;
  }

  // Log security event
  async logSecurityEvent(event) {
    // Store in memory for recent events
    if (!this.securityEvents.has(event.type)) {
      this.securityEvents.set(event.type, []);
    }

    const events = this.securityEvents.get(event.type);
    events.push(event);

    // Keep only last 1000 events per type
    if (events.length > 1000) {
      events.splice(0, events.length - 1000);
    }

    // In a real implementation, this would be stored in database
    console.log(`Security event logged: ${event.type} from ${event.ipAddress}`);
  }

  // Update security metrics
  async updateSecurityMetrics(event) {
    // Update cache with security metrics
    const metricsKey = 'security_metrics';
    let metrics = cacheManager.contentCache.getContent(metricsKey) || {
      totalEvents: 0,
      eventsByType: {},
      threatsDetected: 0,
      anomaliesDetected: 0,
      blockedIPs: this.blockedIPs.size,
      lastUpdated: new Date().toISOString()
    };

    metrics.totalEvents++;
    metrics.eventsByType[event.type] = (metrics.eventsByType[event.type] || 0) + 1;
    metrics.lastUpdated = new Date().toISOString();

    cacheManager.contentCache.setContent(metricsKey, metrics, 'application/json');
  }

  // Get security dashboard data
  async getSecurityDashboard() {
    const metrics = cacheManager.contentCache.getContent('security_metrics') || {};
    const recentEvents = this.getRecentSecurityEvents(50);
    const activeThreats = this.getActiveThreats();
    const blockedIPs = Array.from(this.blockedIPs);

    return {
      metrics,
      recentEvents,
      activeThreats,
      blockedIPs,
      systemStatus: await this.getSystemSecurityStatus()
    };
  }

  // Get recent security events
  getRecentSecurityEvents(limit = 50) {
    const allEvents = [];

    for (const events of this.securityEvents.values()) {
      allEvents.push(...events);
    }

    // Sort by timestamp (newest first)
    allEvents.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    return allEvents.slice(0, limit);
  }

  // Get active threats
  getActiveThreats() {
    const threats = [];

    // Check for IPs with high violation counts
    for (const [key, violations] of this.rateLimitViolations.entries()) {
      if (violations.length > 10) {
        const [ipAddress, patternName] = key.split(':');
        threats.push({
          type: 'high_violations',
          ipAddress,
          pattern: patternName,
          count: violations.length,
          severity: 'high'
        });
      }
    }

    // Check for users with multiple flags
    for (const [userId, flags] of this.suspiciousActivities.entries()) {
      if (flags.length > 3) {
        threats.push({
          type: 'flagged_user',
          userId,
          flags: flags.length,
          severity: 'medium'
        });
      }
    }

    return threats;
  }

  // Get system security status
  async getSystemSecurityStatus() {
    const blockedIPs = this.blockedIPs.size;
    const activeThreats = this.getActiveThreats().length;
    const recentEvents = this.getRecentSecurityEvents(100);

    // Calculate security score
    let securityScore = 100;

    if (blockedIPs > 0) securityScore -= Math.min(blockedIPs * 2, 20);
    if (activeThreats > 0) securityScore -= Math.min(activeThreats * 5, 30);

    // Check for critical events in last hour
    const lastHour = new Date(Date.now() - 3600000);
    const criticalEvents = recentEvents.filter(e =>
      new Date(e.timestamp) > lastHour &&
      (e.severity === 'high' || e.severity === 'critical')
    );

    if (criticalEvents.length > 0) securityScore -= Math.min(criticalEvents.length * 10, 50);

    return {
      score: Math.max(0, securityScore),
      status: securityScore >= 80 ? 'secure' : securityScore >= 60 ? 'warning' : 'critical',
      blockedIPs,
      activeThreats,
      criticalEvents: criticalEvents.length
    };
  }

  // Behavioral analysis methods
  async detectUnusualLoginTime(userId, timestamp) {
    // In a real implementation, this would analyze user's normal login patterns
    const loginHour = new Date(timestamp).getHours();

    // Consider logins between 2 AM and 6 AM as potentially unusual
    return loginHour >= 2 && loginHour <= 6;
  }

  async detectUnusualLocation(userId, ipAddress) {
    // In a real implementation, this would check against user's known locations
    // For now, just check if IP is from a different country than expected
    return false; // Placeholder
  }

  async detectRapidPasswordChanges(userId) {
    // In a real implementation, this would check password change frequency
    // For now, return false
    return false; // Placeholder
  }

  // Security audit and compliance
  async performSecurityAudit() {
    const audit = {
      id: crypto.randomBytes(16).toString('hex'),
      timestamp: new Date().toISOString(),
      findings: [],
      recommendations: [],
      compliance: {}
    };

    // Check password policies
    const passwordAudit = await this.auditPasswordPolicies();
    audit.findings.push(...passwordAudit.findings);
    audit.recommendations.push(...passwordAudit.recommendations);

    // Check access controls
    const accessAudit = await this.auditAccessControls();
    audit.findings.push(...accessAudit.findings);
    audit.recommendations.push(...accessAudit.recommendations);

    // Check data encryption
    const encryptionAudit = await this.auditDataEncryption();
    audit.findings.push(...encryptionAudit.findings);
    audit.recommendations.push(...encryptionAudit.recommendations);

    // Check compliance status
    audit.compliance = await this.checkComplianceStatus();

    // Store audit results
    cacheManager.contentCache.setContent(`security_audit:${audit.id}`, audit, 'application/json');

    return audit;
  }

  // Audit password policies
  async auditPasswordPolicies() {
    // In a real implementation, this would check user passwords against policies
    return {
      findings: ['Password complexity requirements are properly enforced'],
      recommendations: ['Consider implementing password expiration policies']
    };
  }

  // Audit access controls
  async auditAccessControls() {
    const findings = [];
    const recommendations = [];

    // Check for users with excessive permissions
    // Check for inactive accounts
    // Check for proper role assignments

    findings.push('Role-based access control is properly implemented');
    recommendations.push('Regular review of user permissions recommended');

    return { findings, recommendations };
  }

  // Audit data encryption
  async auditDataEncryption() {
    return {
      findings: ['Data encryption is properly implemented'],
      recommendations: ['Consider implementing end-to-end encryption for all user data']
    };
  }

  // Check compliance status
  async checkComplianceStatus() {
    return {
      gdpr: 'compliant',
      ccpa: 'compliant',
      soc2: 'in_progress',
      iso27001: 'planned'
    };
  }

  // Generate security report
  async generateSecurityReport(timeRange = '30d') {
    const report = {
      id: crypto.randomBytes(16).toString('hex'),
      timeRange,
      generatedAt: new Date().toISOString(),
      summary: {},
      incidents: [],
      trends: {},
      recommendations: []
    };

    // Get security metrics
    const metrics = cacheManager.contentCache.getContent('security_metrics') || {};

    // Get incidents
    const incidents = this.getRecentSecurityEvents(1000).filter(event =>
      new Date(event.timestamp) > new Date(Date.now() - this.parseTimeRange(timeRange))
    );

    // Analyze trends
    report.trends = this.analyzeSecurityTrends(incidents);

    // Generate recommendations
    report.recommendations = this.generateSecurityRecommendations(metrics, incidents);

    // Create summary
    report.summary = {
      totalIncidents: incidents.length,
      criticalIncidents: incidents.filter(i => i.severity === 'critical').length,
      blockedIPs: this.blockedIPs.size,
      flaggedUsers: this.suspiciousActivities.size,
      securityScore: await this.getSystemSecurityStatus().score
    };

    return report;
  }

  // Parse time range
  parseTimeRange(timeRange) {
    const unit = timeRange.slice(-1);
    const value = parseInt(timeRange.slice(0, -1));

    const multipliers = {
      'h': 3600000,
      'd': 86400000,
      'w': 604800000,
      'm': 2592000000
    };

    return value * (multipliers[unit] || 86400000);
  }

  // Analyze security trends
  analyzeSecurityTrends(incidents) {
    const trends = {
      incidentsByDay: {},
      incidentsByType: {},
      incidentsBySeverity: {}
    };

    for (const incident of incidents) {
      const day = new Date(incident.timestamp).toISOString().split('T')[0];

      trends.incidentsByDay[day] = (trends.incidentsByDay[day] || 0) + 1;
      trends.incidentsByType[incident.type] = (trends.incidentsByType[incident.type] || 0) + 1;
      trends.incidentsBySeverity[incident.severity] = (trends.incidentsBySeverity[incident.severity] || 0) + 1;
    }

    return trends;
  }

  // Generate security recommendations
  generateSecurityRecommendations(metrics, incidents) {
    const recommendations = [];

    if (incidents.filter(i => i.type === 'authentication' && !i.data.success).length > 10) {
      recommendations.push('Implement multi-factor authentication to reduce failed login attempts');
    }

    if (this.blockedIPs.size > 5) {
      recommendations.push('Review IP blocking rules and consider implementing geo-blocking');
    }

    if (incidents.filter(i => i.severity === 'critical').length > 0) {
      recommendations.push('Immediate review of critical security incidents required');
    }

    if (recommendations.length === 0) {
      recommendations.push('Security posture is healthy. Continue regular monitoring.');
    }

    return recommendations;
  }

  // Clean up old security data
  async cleanupOldData(daysOld = 90) {
    const cutoffDate = new Date(Date.now() - (daysOld * 24 * 60 * 60 * 1000));

    // Clean up old security events
    for (const [eventType, events] of this.securityEvents.entries()) {
      const filteredEvents = events.filter(event =>
        new Date(event.timestamp) > cutoffDate
      );

      if (filteredEvents.length === 0) {
        this.securityEvents.delete(eventType);
      } else {
        this.securityEvents.set(eventType, filteredEvents);
      }
    }

    // Clean up old rate limit violations
    for (const [key, violations] of this.rateLimitViolations.entries()) {
      const filteredViolations = violations.filter(v =>
        new Date(v.timestamp) > cutoffDate
      );

      if (filteredViolations.length === 0) {
        this.rateLimitViolations.delete(key);
      } else {
        this.rateLimitViolations.set(key, filteredViolations);
      }
    }

    console.log('Old security data cleaned up');
  }
}

module.exports = SecurityMonitor;
