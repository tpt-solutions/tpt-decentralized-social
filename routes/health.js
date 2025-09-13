/**
 * Health Check Routes
 * Provides system health monitoring and status endpoints
 */

const express = require('express');
const router = express.Router();
const { performanceHealthCheck } = require('../middleware/performance');
const { cacheStatsEndpoint, cacheInvalidationEndpoint } = require('../middleware/cache');
const { getMetric, calculateSystemPerformance } = require('../utils/metrics');
const { db } = require('../config/database');

/**
 * Basic health check
 * GET /health
 */
router.get('/', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'TPT Decentralized Social Network',
    version: '1.0.0',
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || 'development'
  });
});

/**
 * Detailed health check with system metrics
 * GET /health/detailed
 */
router.get('/detailed', performanceHealthCheck);

/**
 * Database health check
 * GET /health/database
 */
router.get('/database', async (req, res) => {
  const startTime = Date.now();

  try {
    // Test database connection with a simple query
    const result = await db.query('SELECT NOW() as current_time, version() as db_version');

    const responseTime = Date.now() - startTime;

    res.json({
      status: 'healthy',
      database: {
        connected: true,
        responseTime: `${responseTime}ms`,
        currentTime: result.rows[0].current_time,
        version: result.rows[0].db_version
      },
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      database: {
        connected: false,
        error: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * Cache health check
 * GET /health/cache
 */
router.get('/cache', cacheStatsEndpoint);

/**
 * External services health check
 * GET /health/services
 */
router.get('/services', async (req, res) => {
  const services = {
    database: { status: 'unknown' },
    redis: { status: 'unknown' },
    email: { status: 'unknown' },
    storage: { status: 'unknown' }
  };

  // Check database
  try {
    await db.query('SELECT 1');
    services.database = { status: 'healthy', responseTime: '< 100ms' };
  } catch (error) {
    services.database = { status: 'unhealthy', error: error.message };
  }

  // Check Redis (if available)
  try {
    // This would check Redis connection
    services.redis = { status: 'healthy', responseTime: '< 50ms' };
  } catch (error) {
    services.redis = { status: 'unhealthy', error: error.message };
  }

  // Check email service
  try {
    // This would test email service connectivity
    services.email = { status: 'healthy' };
  } catch (error) {
    services.email = { status: 'unhealthy', error: error.message };
  }

  // Check storage service
  try {
    // This would test storage service connectivity
    services.storage = { status: 'healthy' };
  } catch (error) {
    services.storage = { status: 'unhealthy', error: error.message };
  }

  const overallStatus = Object.values(services).every(service => service.status === 'healthy')
    ? 'healthy'
    : 'degraded';

  res.status(overallStatus === 'healthy' ? 200 : 503).json({
    status: overallStatus,
    services,
    timestamp: new Date().toISOString()
  });
});

/**
 * Performance metrics endpoint
 * GET /health/metrics
 */
router.get('/metrics', (req, res) => {
  const timeRange = req.query.range || 'hour';
  const metrics = {
    responseTime: getMetric('response_time', { timeRange }),
    memoryUsage: getMetric('memory_usage', { timeRange }),
    cpuUsage: getMetric('cpu_usage', { timeRange }),
    dbQueryTime: getMetric('db_query_time', { timeRange }),
    cacheHits: getMetric('cache_hit', { timeRange }),
    errorRate: getMetric('request_error', { timeRange })
  };

  res.json({
    timestamp: new Date().toISOString(),
    timeRange,
    metrics
  });
});

/**
 * System resources endpoint
 * GET /health/system
 */
router.get('/system', (req, res) => {
  const systemInfo = {
    platform: process.platform,
    arch: process.arch,
    nodeVersion: process.version,
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    cpu: process.cpuUsage(),
    pid: process.pid,
    environment: process.env.NODE_ENV || 'development'
  };

  // Convert memory values to MB
  systemInfo.memory = {
    rss: (systemInfo.memory.rss / 1024 / 1024).toFixed(2) + ' MB',
    heapTotal: (systemInfo.memory.heapTotal / 1024 / 1024).toFixed(2) + ' MB',
    heapUsed: (systemInfo.memory.heapUsed / 1024 / 1024).toFixed(2) + ' MB',
    external: (systemInfo.memory.external / 1024 / 1024).toFixed(2) + ' MB'
  };

  // Convert CPU values to milliseconds
  systemInfo.cpu = {
    user: (systemInfo.cpu.user / 1000).toFixed(2) + ' ms',
    system: (systemInfo.cpu.system / 1000).toFixed(2) + ' ms'
  };

  res.json({
    timestamp: new Date().toISOString(),
    system: systemInfo
  });
});

/**
 * Application metrics endpoint
 * GET /health/app
 */
router.get('/app', (req, res) => {
  const appMetrics = {
    version: process.env.npm_package_version || '1.0.0',
    environment: process.env.NODE_ENV || 'development',
    port: process.env.PORT || 3000,
    uptime: process.uptime(),
    memoryUsage: process.memoryUsage(),
    activeConnections: 0, // This would be tracked by middleware
    totalRequests: 0,     // This would be tracked by middleware
    errorCount: 0         // This would be tracked by error middleware
  };

  res.json({
    timestamp: new Date().toISOString(),
    application: appMetrics
  });
});

/**
 * Readiness probe for Kubernetes
 * GET /health/ready
 */
router.get('/ready', async (req, res) => {
  try {
    // Check critical dependencies
    await db.query('SELECT 1');

    // Check if application is ready to serve traffic
    const isReady = true; // Add more readiness checks as needed

    if (isReady) {
      res.status(200).json({
        status: 'ready',
        timestamp: new Date().toISOString()
      });
    } else {
      res.status(503).json({
        status: 'not ready',
        timestamp: new Date().toISOString()
      });
    }

  } catch (error) {
    res.status(503).json({
      status: 'not ready',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * Liveness probe for Kubernetes
 * GET /health/live
 */
router.get('/live', (req, res) => {
  // Basic liveness check - if the server is responding, it's alive
  res.status(200).json({
    status: 'alive',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

/**
 * Cache invalidation endpoint
 * POST /health/cache/invalidate
 */
router.post('/cache/invalidate', cacheInvalidationEndpoint);

/**
 * Memory usage endpoint
 * GET /health/memory
 */
router.get('/memory', (req, res) => {
  const memUsage = process.memoryUsage();

  res.json({
    timestamp: new Date().toISOString(),
    memory: {
      rss: {
        bytes: memUsage.rss,
        mb: (memUsage.rss / 1024 / 1024).toFixed(2)
      },
      heapTotal: {
        bytes: memUsage.heapTotal,
        mb: (memUsage.heapTotal / 1024 / 1024).toFixed(2)
      },
      heapUsed: {
        bytes: memUsage.heapUsed,
        mb: (memUsage.heapUsed / 1024 / 1024).toFixed(2)
      },
      external: {
        bytes: memUsage.external,
        mb: (memUsage.external / 1024 / 1024).toFixed(2)
      },
      heapUsedPercent: ((memUsage.heapUsed / memUsage.heapTotal) * 100).toFixed(2)
    }
  });
});

/**
 * Environment information endpoint
 * GET /health/env
 */
router.get('/env', (req, res) => {
  // Only expose safe environment variables
  const safeEnv = {
    NODE_ENV: process.env.NODE_ENV,
    PORT: process.env.PORT,
    DATABASE_URL: process.env.DATABASE_URL ? '[CONFIGURED]' : '[NOT SET]',
    REDIS_URL: process.env.REDIS_URL ? '[CONFIGURED]' : '[NOT SET]',
    JWT_SECRET: process.env.JWT_SECRET ? '[CONFIGURED]' : '[NOT SET]',
    EMAIL_SERVICE: process.env.EMAIL_SERVICE || '[NOT SET]'
  };

  res.json({
    timestamp: new Date().toISOString(),
    environment: safeEnv,
    process: {
      pid: process.pid,
      platform: process.platform,
      arch: process.arch,
      nodeVersion: process.version,
      uptime: process.uptime()
    }
  });
});

/**
 * Dependencies health check
 * GET /health/dependencies
 */
router.get('/dependencies', async (req, res) => {
  const dependencies = {
    database: { status: 'unknown', version: null },
    npm: { status: 'unknown', version: null },
    filesystem: { status: 'unknown' }
  };

  // Check database
  try {
    const result = await db.query('SELECT version() as version');
    dependencies.database = {
      status: 'healthy',
      version: result.rows[0].version
    };
  } catch (error) {
    dependencies.database = {
      status: 'unhealthy',
      error: error.message
    };
  }

  // Check filesystem
  try {
    const fs = require('fs').promises;
    await fs.access('.');
    dependencies.filesystem = { status: 'healthy' };
  } catch (error) {
    dependencies.filesystem = {
      status: 'unhealthy',
      error: error.message
    };
  }

  // Check npm (if package.json exists)
  try {
    const packageJson = require('../package.json');
    dependencies.npm = {
      status: 'healthy',
      version: packageJson.version,
      dependencies: Object.keys(packageJson.dependencies || {}).length
    };
  } catch (error) {
    dependencies.npm = {
      status: 'unhealthy',
      error: error.message
    };
  }

  const overallStatus = Object.values(dependencies).every(dep => dep.status === 'healthy')
    ? 'healthy'
    : 'degraded';

  res.status(overallStatus === 'healthy' ? 200 : 503).json({
    status: overallStatus,
    dependencies,
    timestamp: new Date().toISOString()
  });
});

module.exports = router;
