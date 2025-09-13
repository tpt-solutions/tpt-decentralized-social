/**
 * Performance Monitoring Middleware
 * Tracks response times, memory usage, and system performance metrics
 */

const { recordMetric } = require('../utils/metrics');
const { formatDuration } = require('../utils/date');

/**
 * Performance monitoring middleware
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Next middleware function
 */
function performanceMonitor(req, res, next) {
  const startTime = process.hrtime.bigint();
  const startMemory = process.memoryUsage();
  const startCpu = process.cpuUsage();

  // Add performance tracking to response
  res.locals.performance = {
    startTime,
    startMemory,
    startCpu,
    requestId: generateRequestId(),
    endpoint: `${req.method} ${req.path}`,
    userAgent: req.get('User-Agent') || 'Unknown',
    ip: req.ip || req.connection.remoteAddress
  };

  // Track response finish
  res.on('finish', () => {
    const endTime = process.hrtime.bigint();
    const endMemory = process.memoryUsage();
    const endCpu = process.cpuUsage(startCpu);

    const responseTime = Number(endTime - startTime) / 1000000; // Convert to milliseconds
    const memoryDelta = {
      rss: endMemory.rss - startMemory.rss,
      heapUsed: endMemory.heapUsed - startMemory.heapUsed,
      heapTotal: endMemory.heapTotal - startMemory.heapTotal,
      external: endMemory.external - startMemory.external
    };

    const cpuDelta = {
      user: endCpu.user / 1000, // Convert to milliseconds
      system: endCpu.system / 1000
    };

    // Record performance metrics
    recordMetric('response_time', responseTime, {
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      userId: req.user?.id,
      requestId: res.locals.performance.requestId
    });

    recordMetric('memory_usage', memoryDelta.heapUsed, {
      type: 'heap_used_delta',
      requestId: res.locals.performance.requestId
    });

    recordMetric('cpu_usage', cpuDelta.user + cpuDelta.system, {
      type: 'total_cpu_time',
      requestId: res.locals.performance.requestId
    });

    // Log slow requests
    if (responseTime > 1000) { // More than 1 second
      console.warn(`🐌 Slow request detected: ${responseTime.toFixed(2)}ms - ${req.method} ${req.path}`, {
        responseTime,
        statusCode: res.statusCode,
        userId: req.user?.id,
        requestId: res.locals.performance.requestId
      });
    }

    // Log high memory usage
    if (memoryDelta.heapUsed > 10 * 1024 * 1024) { // More than 10MB
      console.warn(`📈 High memory usage: ${(memoryDelta.heapUsed / 1024 / 1024).toFixed(2)}MB - ${req.method} ${req.path}`, {
        memoryDelta,
        requestId: res.locals.performance.requestId
      });
    }
  });

  // Track request errors
  res.on('error', (error) => {
    recordMetric('request_error', 1, {
      method: req.method,
      path: req.path,
      error: error.message,
      requestId: res.locals.performance.requestId
    });
  });

  next();
}

/**
 * Database query performance monitor
 * @param {Object} db - Database connection
 * @returns {Object} Enhanced database connection with monitoring
 */
function monitorDatabaseQueries(db) {
  const originalQuery = db.query.bind(db);

  db.query = async function(text, params) {
    const startTime = process.hrtime.bigint();

    try {
      const result = await originalQuery(text, params);
      const endTime = process.hrtime.bigint();
      const queryTime = Number(endTime - startTime) / 1000000; // Convert to milliseconds

      // Record query performance
      recordMetric('db_query_time', queryTime, {
        query: text.substring(0, 100) + (text.length > 100 ? '...' : ''),
        hasParams: !!params,
        paramCount: params ? params.length : 0
      });

      // Log slow queries
      if (queryTime > 100) { // More than 100ms
        console.warn(`🐌 Slow database query: ${queryTime.toFixed(2)}ms`, {
          query: text,
          params,
          queryTime
        });
      }

      return result;
    } catch (error) {
      const endTime = process.hrtime.bigint();
      const queryTime = Number(endTime - startTime) / 1000000;

      // Record failed query
      recordMetric('db_query_error', queryTime, {
        query: text.substring(0, 100) + (text.length > 100 ? '...' : ''),
        error: error.message
      });

      throw error;
    }
  };

  return db;
}

/**
 * Cache performance monitor
 * @param {Object} cache - Cache instance
 * @returns {Object} Enhanced cache with monitoring
 */
function monitorCachePerformance(cache) {
  const originalGet = cache.get?.bind(cache);
  const originalSet = cache.set?.bind(cache);
  const originalDelete = cache.delete?.bind(cache);

  if (originalGet) {
    cache.get = async function(key) {
      const startTime = process.hrtime.bigint();

      try {
        const result = await originalGet(key);
        const endTime = process.hrtime.bigint();
        const getTime = Number(endTime - startTime) / 1000000;

        recordMetric('cache_get_time', getTime, {
          key,
          hit: result !== null && result !== undefined
        });

        return result;
      } catch (error) {
        recordMetric('cache_get_error', 1, { key, error: error.message });
        throw error;
      }
    };
  }

  if (originalSet) {
    cache.set = async function(key, value, ttl) {
      const startTime = process.hrtime.bigint();

      try {
        const result = await originalSet(key, value, ttl);
        const endTime = process.hrtime.bigint();
        const setTime = Number(endTime - startTime) / 1000000;

        recordMetric('cache_set_time', setTime, {
          key,
          hasTTL: !!ttl,
          ttl
        });

        return result;
      } catch (error) {
        recordMetric('cache_set_error', 1, { key, error: error.message });
        throw error;
      }
    };
  }

  if (originalDelete) {
    cache.delete = async function(key) {
      const startTime = process.hrtime.bigint();

      try {
        const result = await originalDelete(key);
        const endTime = process.hrtime.bigint();
        const deleteTime = Number(endTime - startTime) / 1000000;

        recordMetric('cache_delete_time', deleteTime, { key });

        return result;
      } catch (error) {
        recordMetric('cache_delete_error', 1, { key, error: error.message });
        throw error;
      }
    };
  }

  return cache;
}

/**
 * System resource monitor
 * Monitors CPU, memory, and disk usage
 */
class SystemResourceMonitor {
  constructor(intervalMs = 30000) { // 30 seconds default
    this.intervalMs = intervalMs;
    this.intervalId = null;
    this.lastCpuUsage = process.cpuUsage();
    this.lastMemoryUsage = process.memoryUsage();
  }

  /**
   * Start monitoring system resources
   */
  start() {
    this.intervalId = setInterval(() => {
      this.collectSystemMetrics();
    }, this.intervalMs);

    console.log(`📊 System resource monitoring started (interval: ${this.intervalMs}ms)`);
  }

  /**
   * Stop monitoring system resources
   */
  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      console.log('📊 System resource monitoring stopped');
    }
  }

  /**
   * Collect current system metrics
   */
  collectSystemMetrics() {
    const currentCpu = process.cpuUsage(this.lastCpuUsage);
    const currentMemory = process.memoryUsage();

    // CPU usage percentage
    const cpuUsagePercent = (currentCpu.user + currentCpu.system) / (this.intervalMs * 1000) * 100;

    // Memory usage
    const memoryUsageMB = {
      rss: currentMemory.rss / 1024 / 1024,
      heapUsed: currentMemory.heapUsed / 1024 / 1024,
      heapTotal: currentMemory.heapTotal / 1024 / 1024,
      external: currentMemory.external / 1024 / 1024
    };

    // Record metrics
    recordMetric('system_cpu_usage', cpuUsagePercent, {
      type: 'percentage',
      interval: this.intervalMs
    });

    recordMetric('system_memory_rss', memoryUsageMB.rss, {
      type: 'rss_mb',
      interval: this.intervalMs
    });

    recordMetric('system_memory_heap_used', memoryUsageMB.heapUsed, {
      type: 'heap_used_mb',
      interval: this.intervalMs
    });

    recordMetric('system_memory_heap_total', memoryUsageMB.heapTotal, {
      type: 'heap_total_mb',
      interval: this.intervalMs
    });

    // Update last values for next iteration
    this.lastCpuUsage = process.cpuUsage();
    this.lastMemoryUsage = currentMemory;

    // Log warnings for high resource usage
    if (cpuUsagePercent > 80) {
      console.warn(`⚠️ High CPU usage detected: ${cpuUsagePercent.toFixed(2)}%`);
    }

    if (memoryUsageMB.heapUsed > 500) { // More than 500MB
      console.warn(`⚠️ High memory usage detected: ${memoryUsageMB.heapUsed.toFixed(2)}MB heap used`);
    }
  }

  /**
   * Get current system status
   * @returns {Object} System status
   */
  getSystemStatus() {
    const memory = process.memoryUsage();
    const cpu = process.cpuUsage();

    return {
      memory: {
        rss: (memory.rss / 1024 / 1024).toFixed(2) + ' MB',
        heapUsed: (memory.heapUsed / 1024 / 1024).toFixed(2) + ' MB',
        heapTotal: (memory.heapTotal / 1024 / 1024).toFixed(2) + ' MB',
        external: (memory.external / 1024 / 1024).toFixed(2) + ' MB'
      },
      cpu: {
        user: (cpu.user / 1000).toFixed(2) + ' ms',
        system: (cpu.system / 1000).toFixed(2) + ' ms'
      },
      uptime: formatDuration(process.uptime() * 1000),
      pid: process.pid,
      platform: process.platform,
      nodeVersion: process.version
    };
  }
}

/**
 * Request rate limiter with performance tracking
 * @param {Object} options - Rate limiting options
 * @returns {Function} Rate limiting middleware
 */
function createRateLimiter(options = {}) {
  const {
    windowMs = 15 * 60 * 1000, // 15 minutes
    maxRequests = 100,
    skipSuccessfulRequests = false,
    skipFailedRequests = false
  } = options;

  const requests = new Map();

  return (req, res, next) => {
    const key = req.ip || req.connection.remoteAddress;
    const now = Date.now();
    const windowStart = now - windowMs;

    // Get or create request history for this key
    if (!requests.has(key)) {
      requests.set(key, []);
    }

    const requestHistory = requests.get(key);

    // Remove old requests outside the window
    const validRequests = requestHistory.filter(timestamp => timestamp > windowStart);

    // Check if rate limit exceeded
    if (validRequests.length >= maxRequests) {
      const oldestRequest = Math.min(...validRequests);
      const resetTime = oldestRequest + windowMs;
      const remainingTime = Math.ceil((resetTime - now) / 1000);

      // Record rate limit hit
      recordMetric('rate_limit_hit', 1, {
        ip: key,
        endpoint: `${req.method} ${req.path}`,
        userId: req.user?.id
      });

      return res.status(429).json({
        error: 'Too many requests',
        retryAfter: remainingTime,
        limit: maxRequests,
        windowMs
      });
    }

    // Add current request to history
    validRequests.push(now);
    requests.set(key, validRequests);

    // Track successful requests
    res.on('finish', () => {
      const isSuccessful = res.statusCode >= 200 && res.statusCode < 400;

      if ((skipSuccessfulRequests && isSuccessful) || (skipFailedRequests && !isSuccessful)) {
        return;
      }

      recordMetric('rate_limit_request', 1, {
        ip: key,
        endpoint: `${req.method} ${req.path}`,
        statusCode: res.statusCode,
        userId: req.user?.id
      });
    });

    next();
  };
}

/**
 * Generate unique request ID
 * @returns {string} Request ID
 */
function generateRequestId() {
  return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Performance health check endpoint
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
function performanceHealthCheck(req, res) {
  const systemMonitor = new SystemResourceMonitor();
  const status = systemMonitor.getSystemStatus();

  // Get recent performance metrics
  const recentResponseTimes = getRecentMetrics('response_time', 10);
  const recentMemoryUsage = getRecentMetrics('system_memory_heap_used', 5);
  const recentCpuUsage = getRecentMetrics('system_cpu_usage', 5);

  const health = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    system: status,
    performance: {
      avgResponseTime: calculateAverage(recentResponseTimes),
      maxResponseTime: Math.max(...recentResponseTimes),
      avgMemoryUsage: calculateAverage(recentMemoryUsage),
      avgCpuUsage: calculateAverage(recentCpuUsage),
      totalRequests: recentResponseTimes.length
    },
    metrics: {
      responseTimes: recentResponseTimes,
      memoryUsage: recentMemoryUsage,
      cpuUsage: recentCpuUsage
    }
  };

  // Determine health status
  if (health.performance.avgResponseTime > 2000 ||
      health.performance.avgMemoryUsage > 400 ||
      health.performance.avgCpuUsage > 70) {
    health.status = 'warning';
  }

  if (health.performance.avgResponseTime > 5000 ||
      health.performance.avgMemoryUsage > 800 ||
      health.performance.avgCpuUsage > 90) {
    health.status = 'critical';
  }

  const statusCode = health.status === 'healthy' ? 200 :
                    health.status === 'warning' ? 200 : 503;

  res.status(statusCode).json(health);
}

/**
 * Get recent metrics from the metrics store
 * @param {string} key - Metric key
 * @param {number} count - Number of recent values to get
 * @returns {Array} Recent metric values
 */
function getRecentMetrics(key, count = 10) {
  // This would integrate with your metrics store
  // For now, return mock data
  return Array.from({ length: count }, () => Math.random() * 100);
}

/**
 * Calculate average of array
 * @param {Array} values - Array of numbers
 * @returns {number} Average value
 */
function calculateAverage(values) {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

module.exports = {
  performanceMonitor,
  monitorDatabaseQueries,
  monitorCachePerformance,
  SystemResourceMonitor,
  createRateLimiter,
  performanceHealthCheck,
  generateRequestId
};
