/**
 * Metrics Utilities
 * Provides comprehensive metrics collection, calculation, and analysis
 */

/**
 * Metric types
 */
const METRIC_TYPES = {
  COUNTER: 'counter',
  GAUGE: 'gauge',
  HISTOGRAM: 'histogram',
  SUMMARY: 'summary'
};

/**
 * Time ranges for metrics
 */
const TIME_RANGES = {
  MINUTE: 60 * 1000,
  HOUR: 60 * 60 * 1000,
  DAY: 24 * 60 * 60 * 1000,
  WEEK: 7 * 24 * 60 * 60 * 1000,
  MONTH: 30 * 24 * 60 * 60 * 1000,
  QUARTER: 90 * 24 * 60 * 60 * 1000,
  YEAR: 365 * 24 * 60 * 60 * 1000
};

/**
 * Metric categories
 */
const METRIC_CATEGORIES = {
  USER: 'user',
  CONTENT: 'content',
  SYSTEM: 'system',
  BUSINESS: 'business',
  PERFORMANCE: 'performance',
  SECURITY: 'security'
};

/**
 * Metrics storage (in-memory - in production use Redis/TimescaleDB)
 */
class MetricsStore {
  constructor() {
    this.metrics = new Map();
    this.buckets = new Map();
  }

  /**
   * Store a metric value
   * @param {string} key - Metric key
   * @param {number} value - Metric value
   * @param {Object} metadata - Additional metadata
   */
  set(key, value, metadata = {}) {
    const timestamp = Date.now();
    const metric = {
      key,
      value,
      timestamp,
      ...metadata
    };

    if (!this.metrics.has(key)) {
      this.metrics.set(key, []);
    }

    this.metrics.get(key).push(metric);

    // Keep only last 1000 values per metric
    const values = this.metrics.get(key);
    if (values.length > 1000) {
      values.shift();
    }
  }

  /**
   * Get metric values
   * @param {string} key - Metric key
   * @param {number} limit - Maximum number of values to return
   * @returns {Array} Metric values
   */
  get(key, limit = 100) {
    const values = this.metrics.get(key) || [];
    return values.slice(-limit);
  }

  /**
   * Get aggregated metric data
   * @param {string} key - Metric key
   * @param {string} aggregation - Aggregation type (sum, avg, min, max, count)
   * @param {number} timeRange - Time range in milliseconds
   * @returns {number} Aggregated value
   */
  getAggregated(key, aggregation = 'avg', timeRange = TIME_RANGES.HOUR) {
    const values = this.get(key);
    const cutoff = Date.now() - timeRange;

    const filteredValues = values.filter(v => v.timestamp >= cutoff);
    if (filteredValues.length === 0) return 0;

    const numbers = filteredValues.map(v => v.value);

    switch (aggregation) {
      case 'sum':
        return numbers.reduce((a, b) => a + b, 0);
      case 'avg':
        return numbers.reduce((a, b) => a + b, 0) / numbers.length;
      case 'min':
        return Math.min(...numbers);
      case 'max':
        return Math.max(...numbers);
      case 'count':
        return numbers.length;
      default:
        return 0;
    }
  }

  /**
   * Get all metrics
   * @returns {Object} All metrics
   */
  getAll() {
    const result = {};
    for (const [key, values] of this.metrics.entries()) {
      result[key] = values;
    }
    return result;
  }

  /**
   * Clear old metrics
   * @param {number} maxAge - Maximum age in milliseconds
   */
  cleanup(maxAge = TIME_RANGES.DAY) {
    const cutoff = Date.now() - maxAge;

    for (const [key, values] of this.metrics.entries()) {
      const filtered = values.filter(v => v.timestamp >= cutoff);
      if (filtered.length === 0) {
        this.metrics.delete(key);
      } else {
        this.metrics.set(key, filtered);
      }
    }
  }
}

const metricsStore = new MetricsStore();

// Cleanup old metrics every hour
setInterval(() => metricsStore.cleanup(), TIME_RANGES.HOUR);

/**
 * Record a metric
 * @param {string} key - Metric key
 * @param {number} value - Metric value
 * @param {Object} metadata - Additional metadata
 */
function recordMetric(key, value, metadata = {}) {
  metricsStore.set(key, value, metadata);
}

/**
 * Get metric data
 * @param {string} key - Metric key
 * @param {Object} options - Query options
 * @returns {Object} Metric data
 */
function getMetric(key, options = {}) {
  const { aggregation = 'avg', timeRange = TIME_RANGES.HOUR, limit = 100 } = options;

  const values = metricsStore.get(key, limit);
  const aggregated = metricsStore.getAggregated(key, aggregation, timeRange);

  return {
    key,
    values,
    aggregated,
    count: values.length,
    timeRange,
    aggregation
  };
}

/**
 * Calculate percentage change
 * @param {number} current - Current value
 * @param {number} previous - Previous value
 * @returns {number} Percentage change
 */
function calculatePercentageChange(current, previous) {
  if (previous === 0) return current > 0 ? 100 : 0;
  return ((current - previous) / previous) * 100;
}

/**
 * Calculate growth rate
 * @param {Array} values - Array of values over time
 * @returns {number} Growth rate percentage
 */
function calculateGrowthRate(values) {
  if (values.length < 2) return 0;

  const recent = values.slice(-Math.ceil(values.length / 2));
  const older = values.slice(0, Math.floor(values.length / 2));

  const recentAvg = recent.reduce((a, b) => a + b, 0) / recent.length;
  const olderAvg = older.reduce((a, b) => a + b, 0) / older.length;

  return calculatePercentageChange(recentAvg, olderAvg);
}

/**
 * Calculate moving average
 * @param {Array} values - Array of values
 * @param {number} window - Window size
 * @returns {Array} Moving averages
 */
function calculateMovingAverage(values, window = 7) {
  const result = [];

  for (let i = window - 1; i < values.length; i++) {
    const windowValues = values.slice(i - window + 1, i + 1);
    const average = windowValues.reduce((a, b) => a + b, 0) / window;
    result.push(average);
  }

  return result;
}

/**
 * Calculate statistical metrics
 * @param {Array} values - Array of numbers
 * @returns {Object} Statistical metrics
 */
function calculateStats(values) {
  if (values.length === 0) {
    return {
      count: 0,
      sum: 0,
      mean: 0,
      median: 0,
      mode: 0,
      min: 0,
      max: 0,
      range: 0,
      variance: 0,
      stdDev: 0,
      quartiles: [0, 0, 0]
    };
  }

  const sorted = [...values].sort((a, b) => a - b);
  const count = values.length;
  const sum = values.reduce((a, b) => a + b, 0);
  const mean = sum / count;

  // Median
  const median = count % 2 === 0
    ? (sorted[count / 2 - 1] + sorted[count / 2]) / 2
    : sorted[Math.floor(count / 2)];

  // Mode
  const frequency = {};
  let maxFreq = 0;
  let mode = sorted[0];

  for (const value of sorted) {
    frequency[value] = (frequency[value] || 0) + 1;
    if (frequency[value] > maxFreq) {
      maxFreq = frequency[value];
      mode = value;
    }
  }

  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const range = max - min;

  // Variance and standard deviation
  const variance = values.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / count;
  const stdDev = Math.sqrt(variance);

  // Quartiles
  const q1 = sorted[Math.floor(count * 0.25)];
  const q3 = sorted[Math.floor(count * 0.75)];
  const quartiles = [q1, median, q3];

  return {
    count,
    sum,
    mean,
    median,
    mode,
    min,
    max,
    range,
    variance,
    stdDev,
    quartiles
  };
}

/**
 * Calculate percentiles
 * @param {Array} values - Array of numbers
 * @param {Array} percentiles - Array of percentiles to calculate
 * @returns {Object} Percentile values
 */
function calculatePercentiles(values, percentiles = [25, 50, 75, 95, 99]) {
  if (values.length === 0) return {};

  const sorted = [...values].sort((a, b) => a - b);
  const result = {};

  for (const p of percentiles) {
    const index = (p / 100) * (sorted.length - 1);
    const lower = Math.floor(index);
    const upper = Math.ceil(index);

    if (lower === upper) {
      result[`p${p}`] = sorted[lower];
    } else {
      const weight = index - lower;
      result[`p${p}`] = sorted[lower] * (1 - weight) + sorted[upper] * weight;
    }
  }

  return result;
}

/**
 * User engagement metrics
 * @param {Object} userData - User activity data
 * @returns {Object} Engagement metrics
 */
function calculateUserEngagement(userData) {
  const {
    postsCount = 0,
    commentsCount = 0,
    likesReceived = 0,
    followersCount = 0,
    followingCount = 0,
    lastActivity,
    accountAge
  } = userData;

  // Engagement score calculation
  const engagementScore = (
    postsCount * 10 +
    commentsCount * 5 +
    likesReceived * 2 +
    followersCount * 3
  ) / Math.max(accountAge, 1); // Per day

  // Activity level
  let activityLevel = 'low';
  if (engagementScore > 50) activityLevel = 'high';
  else if (engagementScore > 20) activityLevel = 'medium';

  // Recency score
  const daysSinceLastActivity = lastActivity
    ? (Date.now() - new Date(lastActivity).getTime()) / TIME_RANGES.DAY
    : Infinity;

  let recencyScore = 0;
  if (daysSinceLastActivity <= 1) recencyScore = 100;
  else if (daysSinceLastActivity <= 7) recencyScore = 75;
  else if (daysSinceLastActivity <= 30) recencyScore = 50;
  else if (daysSinceLastActivity <= 90) recencyScore = 25;

  return {
    engagementScore,
    activityLevel,
    recencyScore,
    socialScore: followersCount / Math.max(followingCount, 1),
    contentScore: (postsCount + commentsCount) / Math.max(accountAge, 1),
    overallScore: (engagementScore + recencyScore) / 2
  };
}

/**
 * Content performance metrics
 * @param {Object} contentData - Content data
 * @returns {Object} Performance metrics
 */
function calculateContentPerformance(contentData) {
  const {
    views = 0,
    likes = 0,
    comments = 0,
    shares = 0,
    age = 1 // Age in days
  } = contentData;

  const totalEngagement = likes + comments + shares;
  const engagementRate = views > 0 ? (totalEngagement / views) * 100 : 0;
  const viralityScore = shares / Math.max(totalEngagement, 1);

  // Time-decayed engagement (newer content gets higher score)
  const timeDecay = Math.max(0.1, 1 / Math.sqrt(age));
  const decayedEngagement = totalEngagement * timeDecay;

  // Quality score based on engagement patterns
  let qualityScore = 0;
  if (engagementRate > 10) qualityScore = 100;
  else if (engagementRate > 5) qualityScore = 75;
  else if (engagementRate > 2) qualityScore = 50;
  else if (engagementRate > 1) qualityScore = 25;

  return {
    totalEngagement,
    engagementRate,
    viralityScore,
    decayedEngagement,
    qualityScore,
    performance: {
      views,
      likes,
      comments,
      shares,
      likeRatio: views > 0 ? (likes / views) * 100 : 0,
      commentRatio: views > 0 ? (comments / views) * 100 : 0,
      shareRatio: views > 0 ? (shares / views) * 100 : 0
    }
  };
}

/**
 * System performance metrics
 * @param {Object} systemData - System performance data
 * @returns {Object} Performance metrics
 */
function calculateSystemPerformance(systemData) {
  const {
    responseTime,
    cpuUsage,
    memoryUsage,
    diskUsage,
    networkIO,
    errorRate,
    uptime
  } = systemData;

  // Performance score (0-100, higher is better)
  let performanceScore = 100;

  // Response time penalty
  if (responseTime > 1000) performanceScore -= 30;
  else if (responseTime > 500) performanceScore -= 15;
  else if (responseTime > 200) performanceScore -= 5;

  // Resource usage penalties
  if (cpuUsage > 90) performanceScore -= 25;
  else if (cpuUsage > 70) performanceScore -= 10;

  if (memoryUsage > 90) performanceScore -= 25;
  else if (memoryUsage > 70) performanceScore -= 10;

  if (diskUsage > 90) performanceScore -= 20;
  else if (diskUsage > 70) performanceScore -= 5;

  // Error rate penalty
  if (errorRate > 5) performanceScore -= 30;
  else if (errorRate > 1) performanceScore -= 10;

  // Health status
  let healthStatus = 'healthy';
  if (performanceScore < 50) healthStatus = 'critical';
  else if (performanceScore < 70) healthStatus = 'warning';
  else if (performanceScore < 85) healthStatus = 'degraded';

  return {
    performanceScore: Math.max(0, performanceScore),
    healthStatus,
    metrics: {
      responseTime,
      cpuUsage,
      memoryUsage,
      diskUsage,
      networkIO,
      errorRate,
      uptime
    },
    recommendations: generatePerformanceRecommendations(systemData)
  };
}

/**
 * Generate performance recommendations
 * @param {Object} systemData - System data
 * @returns {Array} Recommendations
 */
function generatePerformanceRecommendations(systemData) {
  const recommendations = [];

  if (systemData.responseTime > 1000) {
    recommendations.push('Consider optimizing database queries or implementing caching');
  }

  if (systemData.cpuUsage > 80) {
    recommendations.push('High CPU usage detected - consider scaling or optimizing code');
  }

  if (systemData.memoryUsage > 80) {
    recommendations.push('High memory usage - check for memory leaks or increase resources');
  }

  if (systemData.errorRate > 2) {
    recommendations.push('High error rate detected - review error logs and fix issues');
  }

  return recommendations;
}

/**
 * Business metrics calculation
 * @param {Object} businessData - Business data
 * @returns {Object} Business metrics
 */
function calculateBusinessMetrics(businessData) {
  const {
    revenue = 0,
    users = 0,
    churnRate = 0,
    acquisitionCost = 0,
    lifetimeValue = 0
  } = businessData;

  const arpu = users > 0 ? revenue / users : 0; // Average Revenue Per User
  const clv = lifetimeValue; // Customer Lifetime Value
  const cac = acquisitionCost; // Customer Acquisition Cost
  const ltvRatio = cac > 0 ? clv / cac : 0; // LTV/CAC Ratio

  // Profitability score
  let profitabilityScore = 0;
  if (ltvRatio > 3) profitabilityScore = 100;
  else if (ltvRatio > 2) profitabilityScore = 75;
  else if (ltvRatio > 1) profitabilityScore = 50;
  else profitabilityScore = 25;

  return {
    arpu,
    clv,
    cac,
    ltvRatio,
    profitabilityScore,
    churnRate,
    retentionRate: 100 - churnRate,
    metrics: {
      revenue,
      users,
      monthlyChurn: churnRate / 12
    }
  };
}

/**
 * Create metric dashboard
 * @param {Object} data - All metric data
 * @returns {Object} Dashboard data
 */
function createMetricDashboard(data) {
  const {
    userMetrics = {},
    contentMetrics = {},
    systemMetrics = {},
    businessMetrics = {}
  } = data;

  return {
    timestamp: new Date().toISOString(),
    summary: {
      totalUsers: userMetrics.totalUsers || 0,
      activeUsers: userMetrics.activeUsers || 0,
      totalContent: contentMetrics.totalContent || 0,
      systemHealth: systemMetrics.healthStatus || 'unknown',
      revenue: businessMetrics.revenue || 0
    },
    trends: {
      userGrowth: userMetrics.growthRate || 0,
      engagement: userMetrics.engagementScore || 0,
      performance: systemMetrics.performanceScore || 0,
      profitability: businessMetrics.profitabilityScore || 0
    },
    alerts: generateMetricAlerts(data),
    recommendations: generateMetricRecommendations(data)
  };
}

/**
 * Generate metric alerts
 * @param {Object} data - Metric data
 * @returns {Array} Alerts
 */
function generateMetricAlerts(data) {
  const alerts = [];

  if (data.systemMetrics?.performanceScore < 50) {
    alerts.push({
      type: 'critical',
      message: 'System performance is critically low',
      metric: 'performanceScore',
      value: data.systemMetrics.performanceScore
    });
  }

  if (data.businessMetrics?.churnRate > 10) {
    alerts.push({
      type: 'warning',
      message: 'High churn rate detected',
      metric: 'churnRate',
      value: data.businessMetrics.churnRate
    });
  }

  if (data.userMetrics?.engagementScore < 30) {
    alerts.push({
      type: 'info',
      message: 'User engagement is below optimal levels',
      metric: 'engagementScore',
      value: data.userMetrics.engagementScore
    });
  }

  return alerts;
}

/**
 * Generate metric recommendations
 * @param {Object} data - Metric data
 * @returns {Array} Recommendations
 */
function generateMetricRecommendations(data) {
  const recommendations = [];

  if (data.userMetrics?.engagementScore < 50) {
    recommendations.push('Consider implementing user engagement campaigns');
  }

  if (data.systemMetrics?.performanceScore < 70) {
    recommendations.push('Review system performance and consider optimization');
  }

  if (data.businessMetrics?.ltvRatio < 2) {
    recommendations.push('Customer acquisition costs are too high relative to lifetime value');
  }

  return recommendations;
}

module.exports = {
  METRIC_TYPES,
  TIME_RANGES,
  METRIC_CATEGORIES,
  recordMetric,
  getMetric,
  calculatePercentageChange,
  calculateGrowthRate,
  calculateMovingAverage,
  calculateStats,
  calculatePercentiles,
  calculateUserEngagement,
  calculateContentPerformance,
  calculateSystemPerformance,
  calculateBusinessMetrics,
  createMetricDashboard,
  metricsStore
};
