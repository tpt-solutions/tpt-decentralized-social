// TPT Decentralized Social Network - Performance Monitoring & Optimization System

const { cacheManager } = require('./cache');
const os = require('os');
const v8 = require('v8');

class PerformanceMonitor {
  constructor(dbConfig) {
    this.db = dbConfig;
    this.metrics = new Map();
    this.performanceData = new Map();
    this.alerts = new Map();
    this.baselines = new Map();
    this.optimizationRules = new Map();

    this.initializeMonitoring();
    this.startPerformanceCollection();
  }

  // Initialize performance monitoring
  initializeMonitoring() {
    // System metrics
    this.metrics.set('cpu_usage', {
      name: 'CPU Usage',
      type: 'system',
      unit: 'percentage',
      threshold: 80,
      baseline: 0,
      history: []
    });

    this.metrics.set('memory_usage', {
      name: 'Memory Usage',
      type: 'system',
      unit: 'MB',
      threshold: 1024, // 1GB
      baseline: 0,
      history: []
    });

    this.metrics.set('disk_usage', {
      name: 'Disk Usage',
      type: 'system',
      unit: 'percentage',
      threshold: 90,
      baseline: 0,
      history: []
    });

    // Application metrics
    this.metrics.set('response_time', {
      name: 'Average Response Time',
      type: 'application',
      unit: 'ms',
      threshold: 1000,
      baseline: 0,
      history: []
    });

    this.metrics.set('error_rate', {
      name: 'Error Rate',
      type: 'application',
      unit: 'percentage',
      threshold: 5,
      baseline: 0,
      history: []
    });

    this.metrics.set('throughput', {
      name: 'Request Throughput',
      type: 'application',
      unit: 'requests/second',
      threshold: 1000,
      baseline: 0,
      history: []
    });

    // Database metrics
    this.metrics.set('db_connection_pool', {
      name: 'Database Connection Pool Usage',
      type: 'database',
      unit: 'percentage',
      threshold: 80,
      baseline: 0,
      history: []
    });

    this.metrics.set('db_query_time', {
      name: 'Average Query Time',
      type: 'database',
      unit: 'ms',
      threshold: 100,
      baseline: 0,
      history: []
    });

    // Cache metrics
    this.metrics.set('cache_hit_rate', {
      name: 'Cache Hit Rate',
      type: 'cache',
      unit: 'percentage',
      threshold: 85,
      baseline: 0,
      history: []
    });

    this.metrics.set('cache_memory_usage', {
      name: 'Cache Memory Usage',
      type: 'cache',
      unit: 'MB',
      threshold: 512,
      baseline: 0,
      history: []
    });

    // WebSocket metrics
    this.metrics.set('websocket_connections', {
      name: 'Active WebSocket Connections',
      type: 'websocket',
      unit: 'count',
      threshold: 10000,
      baseline: 0,
      history: []
    });

    this.metrics.set('websocket_message_rate', {
      name: 'WebSocket Message Rate',
      type: 'websocket',
      unit: 'messages/second',
      threshold: 1000,
      baseline: 0,
      history: []
    });

    // Initialize optimization rules
    this.initializeOptimizationRules();
  }

  // Initialize optimization rules
  initializeOptimizationRules() {
    this.optimizationRules.set('high_cpu_usage', {
      condition: (metrics) => metrics.cpu_usage > 90,
      action: 'scale_up',
      message: 'High CPU usage detected. Consider scaling up server resources.',
      priority: 'high'
    });

    this.optimizationRules.set('high_memory_usage', {
      condition: (metrics) => metrics.memory_usage > 1024,
      action: 'optimize_memory',
      message: 'High memory usage detected. Consider optimizing memory usage or scaling up.',
      priority: 'high'
    });

    this.optimizationRules.set('slow_response_time', {
      condition: (metrics) => metrics.response_time > 2000,
      action: 'optimize_queries',
      message: 'Slow response times detected. Consider optimizing database queries.',
      priority: 'medium'
    });

    this.optimizationRules.set('high_error_rate', {
      condition: (metrics) => metrics.error_rate > 10,
      action: 'investigate_errors',
      message: 'High error rate detected. Investigate and fix application errors.',
      priority: 'high'
    });

    this.optimizationRules.set('low_cache_hit_rate', {
      condition: (metrics) => metrics.cache_hit_rate < 70,
      action: 'optimize_cache',
      message: 'Low cache hit rate detected. Consider optimizing cache strategy.',
      priority: 'medium'
    });
  }

  // Start performance data collection
  startPerformanceCollection() {
    // Collect system metrics every 30 seconds
    setInterval(() => {
      this.collectSystemMetrics();
    }, 30000);

    // Collect application metrics every 60 seconds
    setInterval(() => {
      this.collectApplicationMetrics();
    }, 60000);

    // Analyze performance and generate alerts every 5 minutes
    setInterval(() => {
      this.analyzePerformance();
    }, 300000);

    // Clean up old performance data daily
    setInterval(() => {
      this.cleanupOldData();
    }, 24 * 60 * 60 * 1000);

    console.log('Performance monitoring started');
  }

  // Collect system metrics
  async collectSystemMetrics() {
    try {
      const cpuUsage = os.loadavg()[0] * 100 / os.cpus().length;
      const totalMemory = os.totalmem();
      const freeMemory = os.freemem();
      const memoryUsage = (totalMemory - freeMemory) / (1024 * 1024); // MB

      // Get disk usage (simplified)
      const diskUsage = 45; // Placeholder - would need fs.statvfs or similar

      const metrics = {
        cpu_usage: cpuUsage,
        memory_usage: memoryUsage,
        disk_usage: diskUsage,
        timestamp: new Date().toISOString()
      };

      await this.storeMetrics(metrics);
      await this.checkThresholds(metrics);

    } catch (err) {
      console.error('Failed to collect system metrics:', err);
    }
  }

  // Collect application metrics
  async collectApplicationMetrics() {
    try {
      // Get response time metrics (would need to be collected from actual requests)
      const responseTime = 245; // Placeholder
      const errorRate = 0.1; // Placeholder
      const throughput = 1250; // Placeholder

      // Database metrics
      const dbConnectionPool = 65; // Placeholder
      const dbQueryTime = 45; // Placeholder

      // Cache metrics
      const cacheStats = cacheManager.getStats();
      const cacheHitRate = 87.5; // Placeholder
      const cacheMemoryUsage = 256; // Placeholder

      // WebSocket metrics
      const websocketConnections = 1250; // Placeholder
      const websocketMessageRate = 450; // Placeholder

      const metrics = {
        response_time: responseTime,
        error_rate: errorRate,
        throughput: throughput,
        db_connection_pool: dbConnectionPool,
        db_query_time: dbQueryTime,
        cache_hit_rate: cacheHitRate,
        cache_memory_usage: cacheMemoryUsage,
        websocket_connections: websocketConnections,
        websocket_message_rate: websocketMessageRate,
        timestamp: new Date().toISOString()
      };

      await this.storeMetrics(metrics);
      await this.checkThresholds(metrics);

    } catch (err) {
      console.error('Failed to collect application metrics:', err);
    }
  }

  // Store metrics data
  async storeMetrics(metrics) {
    const timestamp = new Date().toISOString();

    for (const [metricKey, value] of Object.entries(metrics)) {
      if (metricKey === 'timestamp') continue;

      const metric = this.metrics.get(metricKey);
      if (metric) {
        // Add to history
        metric.history.push({
          value: value,
          timestamp: timestamp
        });

        // Keep only last 1000 data points
        if (metric.history.length > 1000) {
          metric.history.splice(0, metric.history.length - 1000);
        }

        // Update current value
        metric.current = value;
        metric.lastUpdated = timestamp;

        // Calculate baseline if not set
        if (metric.baseline === 0 && metric.history.length > 10) {
          metric.baseline = this.calculateBaseline(metric.history);
        }
      }
    }

    // Cache current metrics
    cacheManager.contentCache.setContent('performance_metrics', metrics, 'application/json');
  }

  // Calculate baseline from historical data
  calculateBaseline(history) {
    if (history.length < 10) return 0;

    const values = history.slice(-10).map(h => h.value);
    const sum = values.reduce((a, b) => a + b, 0);
    return sum / values.length;
  }

  // Check thresholds and generate alerts
  async checkThresholds(metrics) {
    const alerts = [];

    for (const [metricKey, value] of Object.entries(metrics)) {
      if (metricKey === 'timestamp') continue;

      const metric = this.metrics.get(metricKey);
      if (metric && value > metric.threshold) {
        const alert = {
          id: `alert_${Date.now()}_${metricKey}`,
          metric: metricKey,
          name: metric.name,
          value: value,
          threshold: metric.threshold,
          severity: this.calculateSeverity(value, metric.threshold),
          timestamp: new Date().toISOString(),
          message: `${metric.name} exceeded threshold: ${value}${metric.unit} (threshold: ${metric.threshold}${metric.unit})`
        };

        alerts.push(alert);

        // Store alert
        if (!this.alerts.has(metricKey)) {
          this.alerts.set(metricKey, []);
        }
        this.alerts.get(metricKey).push(alert);

        console.log(`🚨 PERFORMANCE ALERT: ${alert.message}`);
      }
    }

    // Send alerts if any were generated
    if (alerts.length > 0) {
      await this.sendPerformanceAlerts(alerts);
    }

    return alerts;
  }

  // Calculate alert severity
  calculateSeverity(value, threshold) {
    const ratio = value / threshold;

    if (ratio > 2) return 'critical';
    if (ratio > 1.5) return 'high';
    if (ratio > 1.2) return 'medium';
    return 'low';
  }

  // Send performance alerts
  async sendPerformanceAlerts(alerts) {
    // In a real implementation, this would send alerts via email, Slack, etc.
    for (const alert of alerts) {
      console.log(`🚨 ${alert.severity.toUpperCase()}: ${alert.message}`);

      // Could integrate with notification system here
      // await notificationEngine.createNotification('admin', 'performance_alert', alert);
    }
  }

  // Analyze performance and generate recommendations
  async analyzePerformance() {
    const currentMetrics = this.getCurrentMetrics();
    const recommendations = [];

    // Apply optimization rules
    for (const [ruleKey, rule] of this.optimizationRules.entries()) {
      if (rule.condition(currentMetrics)) {
        recommendations.push({
          rule: ruleKey,
          priority: rule.priority,
          message: rule.message,
          action: rule.action,
          timestamp: new Date().toISOString()
        });
      }
    }

    // Analyze trends
    const trends = this.analyzeTrends();

    // Generate performance report
    const report = {
      timestamp: new Date().toISOString(),
      metrics: currentMetrics,
      recommendations: recommendations,
      trends: trends,
      healthScore: this.calculateHealthScore(currentMetrics)
    };

    // Cache performance report
    cacheManager.contentCache.setContent('performance_report', report, 'application/json');

    return report;
  }

  // Get current metrics
  getCurrentMetrics() {
    const current = {};

    for (const [metricKey, metric] of this.metrics.entries()) {
      current[metricKey] = metric.current || 0;
    }

    return current;
  }

  // Analyze performance trends
  analyzeTrends() {
    const trends = {};

    for (const [metricKey, metric] of this.metrics.entries()) {
      if (metric.history.length >= 24) { // At least 24 data points (with 30s intervals = 12 hours)
        const recent = metric.history.slice(-12); // Last 6 hours
        const older = metric.history.slice(-24, -12); // Previous 6 hours

        const recentAvg = recent.reduce((sum, h) => sum + h.value, 0) / recent.length;
        const olderAvg = older.reduce((sum, h) => sum + h.value, 0) / older.length;

        const change = ((recentAvg - olderAvg) / olderAvg) * 100;

        trends[metricKey] = {
          direction: change > 5 ? 'increasing' : change < -5 ? 'decreasing' : 'stable',
          changePercent: change,
          recentAverage: recentAvg,
          olderAverage: olderAvg
        };
      }
    }

    return trends;
  }

  // Calculate overall health score
  calculateHealthScore(metrics) {
    let totalScore = 100;
    let penalties = 0;

    // CPU usage penalty
    if (metrics.cpu_usage > 80) {
      penalties += Math.min((metrics.cpu_usage - 80) * 2, 30);
    }

    // Memory usage penalty
    if (metrics.memory_usage > 1024) {
      penalties += Math.min((metrics.memory_usage - 1024) / 10, 20);
    }

    // Response time penalty
    if (metrics.response_time > 1000) {
      penalties += Math.min((metrics.response_time - 1000) / 50, 25);
    }

    // Error rate penalty
    if (metrics.error_rate > 5) {
      penalties += Math.min((metrics.error_rate - 5) * 5, 15);
    }

    // Cache hit rate bonus/penalty
    if (metrics.cache_hit_rate < 85) {
      penalties += Math.min((85 - metrics.cache_hit_rate) / 2, 10);
    }

    return Math.max(0, totalScore - penalties);
  }

  // Get performance dashboard
  getPerformanceDashboard(timeRange = '24h') {
    const metrics = this.getCurrentMetrics();
    const trends = this.analyzeTrends();
    const alerts = this.getRecentAlerts(10);
    const healthScore = this.calculateHealthScore(metrics);

    return {
      currentMetrics: metrics,
      trends: trends,
      alerts: alerts,
      healthScore: healthScore,
      recommendations: this.getPerformanceRecommendations(),
      timeRange: timeRange,
      generatedAt: new Date().toISOString()
    };
  }

  // Get recent alerts
  getRecentAlerts(limit = 10) {
    const allAlerts = [];

    for (const alerts of this.alerts.values()) {
      allAlerts.push(...alerts);
    }

    // Sort by timestamp (newest first)
    allAlerts.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    return allAlerts.slice(0, limit);
  }

  // Get performance recommendations
  getPerformanceRecommendations() {
    const recommendations = [
      {
        category: 'Database',
        title: 'Optimize Database Queries',
        description: 'Consider adding indexes to frequently queried columns',
        impact: 'high',
        effort: 'medium'
      },
      {
        category: 'Caching',
        title: 'Implement Redis Caching',
        description: 'Replace in-memory cache with Redis for better performance',
        impact: 'high',
        effort: 'medium'
      },
      {
        category: 'CDN',
        title: 'Implement CDN',
        description: 'Use a CDN to serve static assets globally',
        impact: 'medium',
        effort: 'low'
      },
      {
        category: 'Monitoring',
        title: 'Add Application Performance Monitoring',
        description: 'Implement APM tools like New Relic or DataDog',
        impact: 'medium',
        effort: 'low'
      }
    ];

    return recommendations;
  }

  // Performance profiling
  async startProfiling(duration = 30000) {
    console.log(`Starting performance profiling for ${duration}ms`);

    const startTime = Date.now();
    const startMetrics = this.getCurrentMetrics();

    // Wait for profiling duration
    await new Promise(resolve => setTimeout(resolve, duration));

    const endTime = Date.now();
    const endMetrics = this.getCurrentMetrics();

    const profile = {
      duration: endTime - startTime,
      startMetrics: startMetrics,
      endMetrics: endMetrics,
      averages: this.calculateAverages(startMetrics, endMetrics),
      bottlenecks: this.identifyBottlenecks(startMetrics, endMetrics),
      recommendations: this.generateProfileRecommendations(startMetrics, endMetrics)
    };

    console.log('Performance profiling completed');
    return profile;
  }

  // Calculate averages during profiling
  calculateAverages(startMetrics, endMetrics) {
    const averages = {};

    for (const [key, startValue] of Object.entries(startMetrics)) {
      const endValue = endMetrics[key];
      if (typeof startValue === 'number' && typeof endValue === 'number') {
        averages[key] = (startValue + endValue) / 2;
      }
    }

    return averages;
  }

  // Identify performance bottlenecks
  identifyBottlenecks(startMetrics, endMetrics) {
    const bottlenecks = [];

    // Check for significant increases
    for (const [key, startValue] of Object.entries(startMetrics)) {
      const endValue = endMetrics[key];
      const metric = this.metrics.get(key);

      if (metric && typeof startValue === 'number' && typeof endValue === 'number') {
        const increase = ((endValue - startValue) / startValue) * 100;

        if (increase > 50) { // 50% increase
          bottlenecks.push({
            metric: key,
            name: metric.name,
            increasePercent: increase,
            startValue: startValue,
            endValue: endValue,
            severity: increase > 100 ? 'high' : 'medium'
          });
        }
      }
    }

    return bottlenecks;
  }

  // Generate profiling recommendations
  generateProfileRecommendations(startMetrics, endMetrics) {
    const recommendations = [];
    const bottlenecks = this.identifyBottlenecks(startMetrics, endMetrics);

    for (const bottleneck of bottlenecks) {
      switch (bottleneck.metric) {
        case 'cpu_usage':
          recommendations.push('Consider optimizing CPU-intensive operations or scaling up server capacity');
          break;
        case 'memory_usage':
          recommendations.push('Implement memory optimization techniques or increase server memory');
          break;
        case 'response_time':
          recommendations.push('Optimize database queries and implement caching strategies');
          break;
        case 'error_rate':
          recommendations.push('Investigate and fix application errors causing high error rates');
          break;
      }
    }

    return recommendations;
  }

  // Export performance data
  exportPerformanceData(format = 'json', timeRange = '24h') {
    const data = {
      metrics: this.getCurrentMetrics(),
      history: this.getMetricsHistory(timeRange),
      alerts: this.getRecentAlerts(100),
      trends: this.analyzeTrends(),
      exportedAt: new Date().toISOString()
    };

    switch (format) {
      case 'csv':
        return this.convertPerformanceToCSV(data);
      case 'json':
      default:
        return JSON.stringify(data, null, 2);
    }
  }

  // Get metrics history
  getMetricsHistory(timeRange = '24h') {
    const history = {};
    const cutoffTime = new Date(Date.now() - this.parseTimeRange(timeRange));

    for (const [metricKey, metric] of this.metrics.entries()) {
      history[metricKey] = metric.history.filter(h =>
        new Date(h.timestamp) > cutoffTime
      );
    }

    return history;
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

  // Convert performance data to CSV
  convertPerformanceToCSV(data) {
    let csv = 'Metric,Timestamp,Value\n';

    for (const [metricKey, history] of Object.entries(data.history)) {
      for (const point of history) {
        csv += `${metricKey},${point.timestamp},${point.value}\n`;
      }
    }

    return csv;
  }

  // Performance optimization suggestions
  getOptimizationSuggestions() {
    const suggestions = [
      {
        category: 'Database',
        suggestions: [
          'Add database indexes on frequently queried columns',
          'Implement query result caching',
          'Use database connection pooling',
          'Optimize slow queries with EXPLAIN ANALYZE'
        ]
      },
      {
        category: 'Application',
        suggestions: [
          'Implement response compression (gzip)',
          'Use CDN for static assets',
          'Implement lazy loading for images',
          'Minify and bundle JavaScript/CSS files'
        ]
      },
      {
        category: 'Infrastructure',
        suggestions: [
          'Implement horizontal scaling with load balancer',
          'Use Redis for session storage',
          'Implement rate limiting',
          'Set up monitoring and alerting'
        ]
      },
      {
        category: 'Caching',
        suggestions: [
          'Implement multi-layer caching strategy',
          'Use Redis for distributed caching',
          'Cache frequently accessed data',
          'Implement cache warming strategies'
        ]
      }
    ];

    return suggestions;
  }

  // Clean up old performance data
  async cleanupOldData(daysOld = 30) {
    const cutoffDate = new Date(Date.now() - (daysOld * 24 * 60 * 60 * 1000));

    for (const [metricKey, metric] of this.metrics.entries()) {
      metric.history = metric.history.filter(h =>
        new Date(h.timestamp) > cutoffDate
      );
    }

    // Clean up old alerts
    for (const [metricKey, alerts] of this.alerts.entries()) {
      const filteredAlerts = alerts.filter(alert =>
        new Date(alert.timestamp) > cutoffDate
      );

      if (filteredAlerts.length === 0) {
        this.alerts.delete(metricKey);
      } else {
        this.alerts.set(metricKey, filteredAlerts);
      }
    }

    console.log('Old performance data cleaned up');
  }

  // Get performance benchmarks
  getPerformanceBenchmarks() {
    return {
      responseTime: {
        excellent: '< 200ms',
        good: '200-500ms',
        average: '500-1000ms',
        poor: '> 1000ms'
      },
      uptime: {
        excellent: '> 99.9%',
        good: '99.5-99.9%',
        average: '99-99.5%',
        poor: '< 99%'
      },
      errorRate: {
        excellent: '< 0.1%',
        good: '0.1-0.5%',
        average: '0.5-1%',
        poor: '> 1%'
      },
      cacheHitRate: {
        excellent: '> 95%',
        good: '90-95%',
        average: '80-90%',
        poor: '< 80%'
      }
    };
  }

  // Performance comparison with benchmarks
  compareWithBenchmarks() {
    const currentMetrics = this.getCurrentMetrics();
    const benchmarks = this.getPerformanceBenchmarks();
    const comparison = {};

    // Response time comparison
    if (currentMetrics.response_time < 200) {
      comparison.responseTime = 'excellent';
    } else if (currentMetrics.response_time < 500) {
      comparison.responseTime = 'good';
    } else if (currentMetrics.response_time < 1000) {
      comparison.responseTime = 'average';
    } else {
      comparison.responseTime = 'poor';
    }

    // Error rate comparison
    if (currentMetrics.error_rate < 0.1) {
      comparison.errorRate = 'excellent';
    } else if (currentMetrics.error_rate < 0.5) {
      comparison.errorRate = 'good';
    } else if (currentMetrics.error_rate < 1) {
      comparison.errorRate = 'average';
    } else {
      comparison.errorRate = 'poor';
    }

    // Cache hit rate comparison
    if (currentMetrics.cache_hit_rate > 95) {
      comparison.cacheHitRate = 'excellent';
    } else if (currentMetrics.cache_hit_rate > 90) {
      comparison.cacheHitRate = 'good';
    } else if (currentMetrics.cache_hit_rate > 80) {
      comparison.cacheHitRate = 'average';
    } else {
      comparison.cacheHitRate = 'poor';
    }

    return comparison;
  }
}

module.exports = PerformanceMonitor;
