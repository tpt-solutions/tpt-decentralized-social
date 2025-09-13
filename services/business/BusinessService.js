const { db } = require('../../config/database');
const { cacheManager } = require('../../cache');
const { ErrorFactory, ValidationError } = require('../../utils/errors');

class BusinessService {
  constructor(serviceName) {
    this.serviceName = serviceName;
    this.cache = cacheManager.analyticsCache;
    this.db = db;
  }

  // Common caching logic
  async getCachedData(cacheKey, fetchFunction, ttl = 300000) { // 5 minutes default TTL
    const cached = this.cache.get(cacheKey);
    if (cached) {
      return cached;
    }

    try {
      const data = await fetchFunction();
      this.cache.set(cacheKey, data, ttl);
      return data;
    } catch (err) {
      console.error(`Failed to fetch ${this.serviceName} data:`, err);
      return null;
    }
  }

  // Common error handling
  handleError(operation, error) {
    console.error(`${this.serviceName} ${operation} error:`, error);
    return {
      error: true,
      message: error.message,
      service: this.serviceName,
      operation: operation,
      timestamp: new Date().toISOString()
    };
  }

  // Common data validation
  validateBusinessRules(data, rules) {
    const errors = [];

    for (const [field, rule] of Object.entries(rules)) {
      const value = data[field];

      // Required field validation
      if (rule.required && (value === undefined || value === null || value === '')) {
        errors.push(`${field} is required`);
        continue;
      }

      // Skip further validation if field is not required and empty
      if (!rule.required && (value === undefined || value === null || value === '')) {
        continue;
      }

      // Type validation
      if (rule.type) {
        if (rule.type === 'number' && typeof value !== 'number') {
          errors.push(`${field} must be a number`);
        } else if (rule.type === 'string' && typeof value !== 'string') {
          errors.push(`${field} must be a string`);
        } else if (rule.type === 'boolean' && typeof value !== 'boolean') {
          errors.push(`${field} must be a boolean`);
        } else if (rule.type === 'array' && !Array.isArray(value)) {
          errors.push(`${field} must be an array`);
        } else if (rule.type === 'object' && (typeof value !== 'object' || Array.isArray(value))) {
          errors.push(`${field} must be an object`);
        }
      }

      // Range validation for numbers
      if (rule.type === 'number' && typeof value === 'number') {
        if (rule.min !== undefined && value < rule.min) {
          errors.push(`${field} must be at least ${rule.min}`);
        }
        if (rule.max !== undefined && value > rule.max) {
          errors.push(`${field} must be at most ${rule.max}`);
        }
      }

      // Length validation for strings
      if (rule.type === 'string' && typeof value === 'string') {
        if (rule.minLength !== undefined && value.length < rule.minLength) {
          errors.push(`${field} must be at least ${rule.minLength} characters long`);
        }
        if (rule.maxLength !== undefined && value.length > rule.maxLength) {
          errors.push(`${field} must be at most ${rule.maxLength} characters long`);
        }
      }

      // Pattern validation for strings
      if (rule.pattern && typeof value === 'string') {
        const regex = new RegExp(rule.pattern);
        if (!regex.test(value)) {
          errors.push(`${field} format is invalid`);
        }
      }

      // Enum validation
      if (rule.enum && Array.isArray(rule.enum)) {
        if (!rule.enum.includes(value)) {
          errors.push(`${field} must be one of: ${rule.enum.join(', ')}`);
        }
      }

      // Custom validation function
      if (rule.custom && typeof rule.custom === 'function') {
        const customResult = rule.custom(value, data);
        if (customResult !== true) {
          errors.push(typeof customResult === 'string' ? customResult : `${field} validation failed`);
        }
      }
    }

    if (errors.length > 0) {
      throw new ValidationError(`Validation failed: ${errors.join(', ')}`);
    }

    return true;
  }

  // Common date formatting for SQL queries
  formatTimeRange(timeRange) {
    // Convert shorthand to PostgreSQL interval format
    const rangeMap = {
      '1h': '1 hour',
      '24h': '24 hours',
      '7d': '7 days',
      '30d': '30 days',
      '90d': '90 days',
      '1y': '1 year'
    };

    return rangeMap[timeRange] || '30 days';
  }

  // Common metrics calculation
  calculatePercentageChange(current, previous) {
    if (previous === 0) return current > 0 ? 100 : 0;
    return ((current - previous) / previous) * 100;
  }

  calculateGrowthRate(current, total) {
    if (total === 0) return 0;
    return (current / total) * 100;
  }

  // Common business calculations
  calculateConversionRate(successful, total) {
    if (total === 0) return 0;
    return (successful / total) * 100;
  }

  calculateAverageRevenuePerUser(totalRevenue, totalUsers) {
    if (totalUsers === 0) return 0;
    return totalRevenue / totalUsers;
  }

  calculateChurnRate(lostCustomers, totalCustomers) {
    if (totalCustomers === 0) return 0;
    return (lostCustomers / totalCustomers) * 100;
  }

  calculateLifetimeValue(averageRevenuePerUser, averageLifespanMonths) {
    return averageRevenuePerUser * averageLifespanMonths;
  }

  // Common export functionality
  async exportBusinessData(data, format = 'json') {
    try {
      switch (format.toLowerCase()) {
        case 'csv':
          return this.convertToCSV(data);
        case 'json':
        default:
          return JSON.stringify(data, null, 2);
      }
    } catch (err) {
      return this.handleError('export', err);
    }
  }

  convertToCSV(data) {
    if (!Array.isArray(data) || data.length === 0) {
      return 'No data available';
    }

    const headers = Object.keys(data[0]);
    let csv = headers.join(',') + '\n';

    data.forEach(row => {
      const values = headers.map(header => {
        const value = row[header];
        // Escape commas and quotes in CSV
        if (typeof value === 'string' && (value.includes(',') || value.includes('"'))) {
          return `"${value.replace(/"/g, '""')}"`;
        }
        return value || '';
      });
      csv += values.join(',') + '\n';
    });

    return csv;
  }

  // Common cleanup functionality
  async cleanupOldBusinessData(tableName, daysOld = 90) {
    try {
      const query = `DELETE FROM ${tableName} WHERE created_at < NOW() - INTERVAL '${daysOld} days'`;
      const result = await this.db.query(query);
      console.log(`${this.serviceName}: Cleaned up ${result.rowCount} old records from ${tableName}`);
      return result.rowCount;
    } catch (err) {
      console.error(`${this.serviceName}: Failed to cleanup ${tableName}:`, err);
      return 0;
    }
  }

  // Business rules engine
  async evaluateBusinessRules(context, rules) {
    const results = {
      passed: [],
      failed: [],
      warnings: []
    };

    for (const rule of rules) {
      try {
        const ruleResult = await this.evaluateSingleRule(context, rule);

        if (ruleResult.passed) {
          results.passed.push({
            rule: rule.name,
            message: ruleResult.message,
            actions: rule.actions || []
          });
        } else {
          results.failed.push({
            rule: rule.name,
            message: ruleResult.message,
            severity: rule.severity || 'medium'
          });
        }

        if (ruleResult.warning) {
          results.warnings.push({
            rule: rule.name,
            message: ruleResult.warning
          });
        }
      } catch (error) {
        console.error(`Error evaluating business rule ${rule.name}:`, error);
        results.failed.push({
          rule: rule.name,
          message: `Rule evaluation failed: ${error.message}`,
          severity: 'high'
        });
      }
    }

    return results;
  }

  async evaluateSingleRule(context, rule) {
    // This would be implemented by subclasses with specific business logic
    // For now, return a default implementation
    return {
      passed: true,
      message: `${rule.name} evaluated successfully`,
      warning: null
    };
  }

  // Health check for the service
  async healthCheck() {
    try {
      // Test database connectivity
      await this.db.query('SELECT 1');

      // Test cache connectivity
      this.cache.set('health_check', 'ok', 1000);
      const cacheTest = this.cache.get('health_check');

      return {
        service: this.serviceName,
        status: 'healthy',
        database: 'connected',
        cache: cacheTest === 'ok' ? 'working' : 'failed',
        timestamp: new Date().toISOString()
      };
    } catch (err) {
      return {
        service: this.serviceName,
        status: 'unhealthy',
        error: err.message,
        timestamp: new Date().toISOString()
      };
    }
  }

  // Get service metadata
  getMetadata() {
    return {
      service: this.serviceName,
      version: '1.0.0',
      description: `${this.serviceName} business service`,
      capabilities: this.getCapabilities(),
      lastUpdated: new Date().toISOString()
    };
  }

  // Override in subclasses to define service capabilities
  getCapabilities() {
    return [
      'data_validation',
      'business_rules',
      'metrics_calculation',
      'data_export',
      'caching',
      'error_handling'
    ];
  }

  // Common business metrics aggregation
  async aggregateBusinessMetrics(timeRange = '30d', metrics = []) {
    const results = {};

    for (const metric of metrics) {
      try {
        const data = await this.getCachedData(
          `business_metric_${metric}_${timeRange}`,
          () => this.calculateBusinessMetric(metric, timeRange),
          600000 // 10 minutes
        );
        results[metric] = data;
      } catch (error) {
        console.error(`Failed to calculate ${metric}:`, error);
        results[metric] = { error: error.message };
      }
    }

    return results;
  }

  // Override in subclasses for specific metric calculations
  async calculateBusinessMetric(metricName, timeRange) {
    // Default implementation - override in subclasses
    return { value: 0, message: `${metricName} not implemented` };
  }

  // Common notification system integration
  async sendBusinessNotification(type, recipients, data) {
    // This would integrate with the notification service
    console.log(`Sending ${type} notification to ${recipients.length} recipients:`, data);

    // Placeholder for notification service integration
    return {
      type,
      recipients: recipients.length,
      data,
      sent: true,
      timestamp: new Date().toISOString()
    };
  }

  // Common audit logging
  async logBusinessEvent(eventType, userId, details, metadata = {}) {
    const auditEntry = {
      eventType,
      userId,
      details,
      metadata,
      service: this.serviceName,
      timestamp: new Date().toISOString(),
      ipAddress: metadata.ipAddress,
      userAgent: metadata.userAgent
    };

    try {
      const query = `
        INSERT INTO business_audit_log (
          event_type, user_id, details, metadata, service, timestamp,
          ip_address, user_agent
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `;

      await this.db.query(query, [
        auditEntry.eventType,
        auditEntry.userId,
        JSON.stringify(auditEntry.details),
        JSON.stringify(auditEntry.metadata),
        auditEntry.service,
        auditEntry.timestamp,
        auditEntry.ipAddress,
        auditEntry.userAgent
      ]);

      return auditEntry;
    } catch (error) {
      console.error('Failed to log business event:', error);
      return null;
    }
  }

  // Common configuration management
  async getBusinessConfig(configKey, defaultValue = null) {
    try {
      const query = 'SELECT config_value FROM business_config WHERE config_key = $1';
      const result = await this.db.query(query, [configKey]);

      if (result.rows.length === 0) {
        return defaultValue;
      }

      const configValue = result.rows[0].config_value;
      return JSON.parse(configValue);
    } catch (error) {
      console.error(`Failed to get business config ${configKey}:`, error);
      return defaultValue;
    }
  }

  async setBusinessConfig(configKey, value) {
    try {
      const query = `
        INSERT INTO business_config (config_key, config_value, updated_at)
        VALUES ($1, $2, NOW())
        ON CONFLICT (config_key)
        DO UPDATE SET config_value = EXCLUDED.config_value, updated_at = NOW()
      `;

      await this.db.query(query, [configKey, JSON.stringify(value)]);
      return true;
    } catch (error) {
      console.error(`Failed to set business config ${configKey}:`, error);
      return false;
    }
  }
}

module.exports = BusinessService;
