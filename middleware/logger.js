/**
 * Logging middleware
 * Provides comprehensive request/response logging
 */

/**
 * Request logging levels
 */
const LOG_LEVELS = {
  ERROR: 0,
  WARN: 1,
  INFO: 2,
  DEBUG: 3
};

/**
 * Current log level (can be set via environment variable)
 */
const CURRENT_LOG_LEVEL = LOG_LEVELS[process.env.LOG_LEVEL] || LOG_LEVELS.INFO;

/**
 * Log a message if level is enabled
 * @param {number} level - Log level
 * @param {string} message - Log message
 * @param {Object} data - Additional data to log
 */
function log(level, message, data = {}) {
  if (level > CURRENT_LOG_LEVEL) return;

  const timestamp = new Date().toISOString();
  const levelName = Object.keys(LOG_LEVELS)[level];

  const logEntry = {
    timestamp,
    level: levelName,
    message,
    ...data
  };

  // In production, you might want to use a proper logging library
  // like Winston, Bunyan, or Pino
  if (level <= LOG_LEVELS.ERROR) {
    console.error(JSON.stringify(logEntry));
  } else if (level <= LOG_LEVELS.WARN) {
    console.warn(JSON.stringify(logEntry));
  } else {
    console.log(JSON.stringify(logEntry));
  }
}

/**
 * Request logging middleware
 * Logs incoming requests with details
 */
const requestLogger = (req, res, next) => {
  const startTime = Date.now();

  // Extract request details
  const requestData = {
    method: req.method,
    url: req.url,
    path: req.path,
    query: req.query,
    headers: {
      'user-agent': req.get('User-Agent'),
      'content-type': req.get('Content-Type'),
      'content-length': req.get('Content-Length'),
      'x-forwarded-for': req.get('X-Forwarded-For'),
      'x-real-ip': req.get('X-Real-IP'),
      'referer': req.get('Referer')
    },
    ip: req.ip || req.connection.remoteAddress,
    userId: req.user ? req.user.id : null,
    userAgent: req.get('User-Agent'),
    timestamp: new Date().toISOString()
  };

  // Log the incoming request
  log(LOG_LEVELS.INFO, 'Request received', {
    type: 'request',
    ...requestData
  });

  // Override res.end to log response
  const originalEnd = res.end;
  res.end = function(...args) {
    const duration = Date.now() - startTime;

    const responseData = {
      statusCode: res.statusCode,
      statusMessage: res.statusMessage,
      duration,
      contentLength: res.get('Content-Length'),
      contentType: res.get('Content-Type'),
      timestamp: new Date().toISOString()
    };

    // Determine log level based on status code
    let logLevel = LOG_LEVELS.INFO;
    if (res.statusCode >= 500) {
      logLevel = LOG_LEVELS.ERROR;
    } else if (res.statusCode >= 400) {
      logLevel = LOG_LEVELS.WARN;
    }

    // Log the response
    log(logLevel, 'Response sent', {
      type: 'response',
      request: requestData,
      response: responseData
    });

    // Call original end method
    originalEnd.apply(this, args);
  };

  next();
};

/**
 * Error logging middleware
 * Logs errors with full context
 */
const errorLogger = (error, req, res, next) => {
  const errorData = {
    message: error.message,
    stack: error.stack,
    name: error.name,
    code: error.code,
    statusCode: error.statusCode || 500,
    request: {
      method: req.method,
      url: req.url,
      path: req.path,
      query: req.query,
      body: req.method !== 'GET' ? req.body : undefined,
      headers: req.headers,
      ip: req.ip || req.connection.remoteAddress,
      userId: req.user ? req.user.id : null,
      userAgent: req.get('User-Agent')
    },
    timestamp: new Date().toISOString()
  };

  log(LOG_LEVELS.ERROR, 'Error occurred', {
    type: 'error',
    ...errorData
  });

  next(error);
};

/**
 * Security event logging middleware
 * Logs security-related events
 */
const securityLogger = (req, res, next) => {
  // Log suspicious activities
  const suspiciousPatterns = [
    /\.\./,  // Directory traversal
    /<script/i,  // XSS attempts
    /union.*select/i,  // SQL injection
    /eval\(/i,  // Code injection
    /base64/i  // Potential encoded attacks
  ];

  const checkForSuspicious = (data, location) => {
    if (!data) return;

    const dataString = typeof data === 'object' ? JSON.stringify(data) : String(data);

    for (const pattern of suspiciousPatterns) {
      if (pattern.test(dataString)) {
        log(LOG_LEVELS.WARN, 'Suspicious activity detected', {
          type: 'security',
          pattern: pattern.source,
          location,
          data: dataString.substring(0, 200), // Limit logged data
          ip: req.ip || req.connection.remoteAddress,
          userId: req.user ? req.user.id : null,
          userAgent: req.get('User-Agent'),
          url: req.url,
          method: req.method
        });
        break;
      }
    }
  };

  // Check various input sources
  checkForSuspicious(req.query, 'query');
  checkForSuspicious(req.body, 'body');
  checkForSuspicious(req.params, 'params');
  checkForSuspicious(req.headers, 'headers');

  // Log authentication failures
  if (req.path.includes('/auth') && res.statusCode === 401) {
    log(LOG_LEVELS.WARN, 'Authentication failure', {
      type: 'auth_failure',
      ip: req.ip || req.connection.remoteAddress,
      userAgent: req.get('User-Agent'),
      attemptedUser: req.body?.email || req.body?.username || 'unknown',
      url: req.url
    });
  }

  // Log rate limit hits
  if (res.statusCode === 429) {
    log(LOG_LEVELS.WARN, 'Rate limit exceeded', {
      type: 'rate_limit',
      ip: req.ip || req.connection.remoteAddress,
      userId: req.user ? req.user.id : null,
      url: req.url,
      method: req.method
    });
  }

  next();
};

/**
 * Performance logging middleware
 * Logs slow requests and performance metrics
 */
const performanceLogger = (req, res, next) => {
  const startTime = process.hrtime.bigint();
  const startMemory = process.memoryUsage();

  // Override res.end to capture performance metrics
  const originalEnd = res.end;
  res.end = function(...args) {
    const endTime = process.hrtime.bigint();
    const endMemory = process.memoryUsage();

    const duration = Number(endTime - startTime) / 1e6; // Convert to milliseconds
    const memoryDelta = {
      rss: endMemory.rss - startMemory.rss,
      heapUsed: endMemory.heapUsed - startMemory.heapUsed,
      heapTotal: endMemory.heapTotal - startMemory.heapTotal,
      external: endMemory.external - startMemory.external
    };

    // Log slow requests
    if (duration > 1000) { // More than 1 second
      log(LOG_LEVELS.WARN, 'Slow request detected', {
        type: 'performance',
        method: req.method,
        url: req.url,
        duration,
        memoryDelta,
        statusCode: res.statusCode,
        userId: req.user ? req.user.id : null
      });
    }

    // Log performance metrics for all requests in debug mode
    if (CURRENT_LOG_LEVEL >= LOG_LEVELS.DEBUG) {
      log(LOG_LEVELS.DEBUG, 'Request performance', {
        type: 'performance',
        method: req.method,
        url: req.url,
        duration,
        memoryDelta,
        statusCode: res.statusCode
      });
    }

    originalEnd.apply(this, args);
  };

  next();
};

/**
 * Database query logging middleware
 * Logs database operations (requires database wrapper)
 */
const databaseLogger = (req, res, next) => {
  // This would need to be integrated with your database layer
  // For now, just pass through
  next();
};

/**
 * User activity logging middleware
 * Logs user actions for audit purposes
 */
const activityLogger = (req, res, next) => {
  // Log significant user actions
  const significantActions = [
    'POST /api/auth/login',
    'POST /api/auth/register',
    'POST /api/posts',
    'DELETE /api/posts',
    'POST /api/admin',
    'PUT /api/users',
    'DELETE /api/users'
  ];

  const actionKey = `${req.method} ${req.path}`;

  if (significantActions.some(action => actionKey.includes(action.split(' ')[1]))) {
    log(LOG_LEVELS.INFO, 'User action performed', {
      type: 'activity',
      userId: req.user ? req.user.id : null,
      action: actionKey,
      ip: req.ip || req.connection.remoteAddress,
      userAgent: req.get('User-Agent'),
      timestamp: new Date().toISOString()
    });
  }

  next();
};

/**
 * API usage logging middleware
 * Tracks API usage for billing/analytics
 */
const apiUsageLogger = (req, res, next) => {
  // This would typically integrate with your analytics service
  const usageData = {
    endpoint: req.path,
    method: req.method,
    userId: req.user ? req.user.id : null,
    ip: req.ip || req.connection.remoteAddress,
    timestamp: new Date().toISOString(),
    userAgent: req.get('User-Agent')
  };

  // Log API usage (you might want to batch these or use a queue)
  log(LOG_LEVELS.DEBUG, 'API usage', {
    type: 'api_usage',
    ...usageData
  });

  next();
};

/**
 * Request ID middleware
 * Adds a unique ID to each request for tracing
 */
const requestId = (req, res, next) => {
  req.id = req.headers['x-request-id'] ||
           req.headers['x-trace-id'] ||
           generateRequestId();

  res.set('X-Request-ID', req.id);

  next();
};

/**
 * Generate a unique request ID
 */
function generateRequestId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

/**
 * Structured logging utility
 * @param {string} level - Log level (error, warn, info, debug)
 * @param {string} message - Log message
 * @param {Object} data - Additional data
 */
const structuredLog = (level, message, data = {}) => {
  const levelNum = LOG_LEVELS[level.toUpperCase()];
  if (levelNum !== undefined) {
    log(levelNum, message, data);
  }
};

/**
 * Create a child logger with context
 * @param {Object} context - Context to include in all logs
 */
const createChildLogger = (context = {}) => {
  return {
    error: (message, data = {}) => structuredLog('error', message, { ...context, ...data }),
    warn: (message, data = {}) => structuredLog('warn', message, { ...context, ...data }),
    info: (message, data = {}) => structuredLog('info', message, { ...context, ...data }),
    debug: (message, data = {}) => structuredLog('debug', message, { ...context, ...data })
  };
};

module.exports = {
  requestLogger,
  errorLogger,
  securityLogger,
  performanceLogger,
  databaseLogger,
  activityLogger,
  apiUsageLogger,
  requestId,
  structuredLog,
  createChildLogger,
  LOG_LEVELS
};
