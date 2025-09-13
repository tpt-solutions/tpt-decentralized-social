const { db } = require('../../config/database');
const { cacheManager } = require('../../cache');

class AnalyticsService {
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
  validateTimeRange(timeRange) {
    const validRanges = ['1h', '24h', '7d', '30d', '90d', '1y'];
    return validRanges.includes(timeRange) ? timeRange : '30d';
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

  // Common data aggregation
  aggregateByDate(data, dateField = 'date') {
    const aggregated = {};

    data.forEach(item => {
      const date = item[dateField];
      if (!aggregated[date]) {
        aggregated[date] = { date, count: 0, ...item };
        // Remove the date field from the aggregated object to avoid duplication
        delete aggregated[date][dateField];
      }
      aggregated[date].count += 1;
    });

    return Object.values(aggregated).sort((a, b) => new Date(a.date) - new Date(b.date));
  }

  // Common export functionality
  async exportData(data, format = 'json') {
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
  async cleanupOldData(tableName, daysOld = 90) {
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
      description: `${this.serviceName} analytics service`,
      capabilities: this.getCapabilities(),
      lastUpdated: new Date().toISOString()
    };
  }

  // Override in subclasses to define service capabilities
  getCapabilities() {
    return [];
  }
}

module.exports = AnalyticsService;
