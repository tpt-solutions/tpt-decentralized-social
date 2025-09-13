const { RealTimeAnalytics } = require('../services/analytics/RealTimeAnalytics');

/**
 * Global error handling middleware
 * Provides centralized error handling for the entire application
 */
class ErrorHandler {
  constructor() {
    this.errorLog = [];
    this.maxLogSize = 1000;
  }

  /**
   * Main error handling middleware function
   */
  handleError(err, req, res, next) {
    // Log the error
    this.logError(err, req);

    // Record error in real-time analytics if available
    if (global.realTimeAnalytics) {
      global.realTimeAnalytics.recordError(
        err.name || 'UnknownError',
        err.message,
        err.stack,
        req ? `${req.method} ${req.url}` : null,
        req?.user?.id
      );
    }

    // Determine if this is an API request or regular request
    const isApiRequest = req?.url?.startsWith('/api/') || req?.headers?.accept?.includes('application/json');

    if (isApiRequest) {
      this.handleApiError(err, req, res);
    } else {
      this.handleWebError(err, req, res);
    }
  }

  /**
   * Handle API errors (JSON responses)
   */
  handleApiError(err, req, res) {
    let statusCode = 500;
    let errorCode = 'INTERNAL_SERVER_ERROR';
    let message = 'An unexpected error occurred';

    // Determine appropriate status code and message based on error type
    if (err.name === 'ValidationError') {
      statusCode = 400;
      errorCode = 'VALIDATION_ERROR';
      message = err.message;
    } else if (err.name === 'UnauthorizedError' || err.name === 'JsonWebTokenError') {
      statusCode = 401;
      errorCode = 'UNAUTHORIZED';
      message = 'Authentication required';
    } else if (err.name === 'ForbiddenError') {
      statusCode = 403;
      errorCode = 'FORBIDDEN';
      message = 'Access denied';
    } else if (err.name === 'NotFoundError') {
      statusCode = 404;
      errorCode = 'NOT_FOUND';
      message = 'Resource not found';
    } else if (err.name === 'ConflictError') {
      statusCode = 409;
      errorCode = 'CONFLICT';
      message = err.message;
    } else if (err.code === '23505') { // PostgreSQL unique constraint violation
      statusCode = 409;
      errorCode = 'DUPLICATE_ENTRY';
      message = 'Resource already exists';
    } else if (err.code === '23503') { // PostgreSQL foreign key constraint violation
      statusCode = 400;
      errorCode = 'INVALID_REFERENCE';
      message = 'Invalid reference to related resource';
    }

    // In production, don't expose internal error details
    const isDevelopment = process.env.NODE_ENV === 'development';

    const errorResponse = {
      error: {
        code: errorCode,
        message: message,
        timestamp: new Date().toISOString(),
        path: req?.url,
        method: req?.method
      }
    };

    // Add stack trace in development
    if (isDevelopment && err.stack) {
      errorResponse.error.stack = err.stack;
    }

    res.writeHead(statusCode, {
      'Content-Type': 'application/json',
      'X-Error-Code': errorCode
    });

    res.end(JSON.stringify(errorResponse));
  }

  /**
   * Handle web page errors (HTML responses)
   */
  handleWebError(err, req, res) {
    const statusCode = this.getHttpStatusCode(err);

    // Try to serve a custom error page
    const errorPagePath = this.getErrorPagePath(statusCode);

    // For now, send a simple HTML error response
    const errorHtml = this.generateErrorHtml(statusCode, err);

    res.writeHead(statusCode, {
      'Content-Type': 'text/html',
      'X-Error-Code': this.getErrorCode(err)
    });

    res.end(errorHtml);
  }

  /**
   * Generate HTML error page
   */
  generateErrorHtml(statusCode, err) {
    const title = this.getErrorTitle(statusCode);
    const message = this.getErrorMessage(statusCode, err);
    const isDevelopment = process.env.NODE_ENV === 'development';

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${statusCode} - ${title}</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background-color: #f5f5f5;
            color: #333;
            margin: 0;
            padding: 0;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 100vh;
        }
        .error-container {
            background: white;
            border-radius: 8px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
            padding: 2rem;
            text-align: center;
            max-width: 500px;
        }
        .error-code {
            font-size: 6rem;
            font-weight: bold;
            color: #e74c3c;
            margin: 0;
            line-height: 1;
        }
        .error-title {
            font-size: 1.5rem;
            margin: 1rem 0;
            color: #2c3e50;
        }
        .error-message {
            color: #7f8c8d;
            margin-bottom: 2rem;
        }
        .error-details {
            background: #ecf0f1;
            padding: 1rem;
            border-radius: 4px;
            text-align: left;
            font-family: monospace;
            font-size: 0.9rem;
            margin-top: 1rem;
        }
        a {
            color: #3498db;
            text-decoration: none;
        }
        a:hover {
            text-decoration: underline;
        }
    </style>
</head>
<body>
    <div class="error-container">
        <h1 class="error-code">${statusCode}</h1>
        <h2 class="error-title">${title}</h2>
        <p class="error-message">${message}</p>
        <p><a href="/">Go back to homepage</a></p>
        ${isDevelopment && err.stack ? `
        <details class="error-details">
            <summary>Error Details (Development)</summary>
            <pre>${err.stack}</pre>
        </details>
        ` : ''}
    </div>
</body>
</html>`;
  }

  /**
   * Get appropriate HTTP status code for error
   */
  getHttpStatusCode(err) {
    if (err.statusCode || err.status) return err.statusCode || err.status;

    switch (err.name) {
      case 'ValidationError':
        return 400;
      case 'UnauthorizedError':
      case 'JsonWebTokenError':
        return 401;
      case 'ForbiddenError':
        return 403;
      case 'NotFoundError':
        return 404;
      case 'ConflictError':
        return 409;
      case 'TooManyRequestsError':
        return 429;
      default:
        return 500;
    }
  }

  /**
   * Get error code for logging
   */
  getErrorCode(err) {
    return err.code || err.name || 'UNKNOWN_ERROR';
  }

  /**
   * Get error title for display
   */
  getErrorTitle(statusCode) {
    const titles = {
      400: 'Bad Request',
      401: 'Unauthorized',
      403: 'Forbidden',
      404: 'Page Not Found',
      409: 'Conflict',
      429: 'Too Many Requests',
      500: 'Internal Server Error',
      502: 'Bad Gateway',
      503: 'Service Unavailable'
    };

    return titles[statusCode] || 'Error';
  }

  /**
   * Get user-friendly error message
   */
  getErrorMessage(statusCode, err) {
    const messages = {
      400: 'The request could not be understood by the server.',
      401: 'You need to be logged in to access this resource.',
      403: 'You don\'t have permission to access this resource.',
      404: 'The page you\'re looking for doesn\'t exist.',
      409: 'There was a conflict with the current state of the resource.',
      429: 'Too many requests. Please try again later.',
      500: 'Something went wrong on our end. Please try again later.',
      502: 'The server received an invalid response from an upstream server.',
      503: 'The service is temporarily unavailable. Please try again later.'
    };

    return messages[statusCode] || 'An unexpected error occurred.';
  }

  /**
   * Get custom error page path
   */
  getErrorPagePath(statusCode) {
    // Could return custom error page paths based on status code
    // For now, return null to use generated HTML
    return null;
  }

  /**
   * Log error for monitoring and debugging
   */
  logError(err, req = null) {
    const errorEntry = {
      timestamp: new Date().toISOString(),
      error: {
        name: err.name,
        message: err.message,
        stack: err.stack,
        code: err.code
      },
      request: req ? {
        method: req.method,
        url: req.url,
        userAgent: req.headers['user-agent'],
        ip: req.connection?.remoteAddress,
        userId: req.user?.id
      } : null
    };

    // Add to in-memory log
    this.errorLog.unshift(errorEntry);

    // Keep log size manageable
    if (this.errorLog.length > this.maxLogSize) {
      this.errorLog = this.errorLog.slice(0, this.maxLogSize);
    }

    // Console logging for development
    if (process.env.NODE_ENV === 'development') {
      console.error('Error occurred:', errorEntry);
    }

    // Could also send to external logging service
    // this.sendToLoggingService(errorEntry);
  }

  /**
   * Get recent errors for monitoring
   */
  getRecentErrors(limit = 50) {
    return this.errorLog.slice(0, limit);
  }

  /**
   * Clear error log
   */
  clearErrorLog() {
    this.errorLog = [];
  }

  /**
   * Get error statistics
   */
  getErrorStats(timeRange = '24 hours') {
    const now = new Date();
    const timeLimit = new Date(now.getTime() - this.parseTimeRange(timeRange));

    const recentErrors = this.errorLog.filter(entry =>
      new Date(entry.timestamp) > timeLimit
    );

    const stats = {
      total: recentErrors.length,
      byType: {},
      byStatus: {},
      timeRange
    };

    recentErrors.forEach(entry => {
      const errorName = entry.error.name || 'Unknown';
      const statusCode = entry.request?.statusCode || 500;

      stats.byType[errorName] = (stats.byType[errorName] || 0) + 1;
      stats.byStatus[statusCode] = (stats.byStatus[statusCode] || 0) + 1;
    });

    return stats;
  }

  /**
   * Parse time range string to milliseconds
   */
  parseTimeRange(timeRange) {
    const ranges = {
      '1 hour': 60 * 60 * 1000,
      '24 hours': 24 * 60 * 60 * 1000,
      '7 days': 7 * 24 * 60 * 60 * 1000,
      '30 days': 30 * 24 * 60 * 60 * 1000
    };

    return ranges[timeRange] || 24 * 60 * 60 * 1000; // Default to 24 hours
  }

  /**
   * Middleware function for Express/Connect style frameworks
   */
  middleware() {
    return (err, req, res, next) => {
      this.handleError(err, req, res, next);
    };
  }

  /**
   * Async error wrapper for routes
   */
  asyncErrorHandler(fn) {
    return (req, res, next) => {
      Promise.resolve(fn(req, res, next)).catch(next);
    };
  }
}

// Create singleton instance
const errorHandler = new ErrorHandler();

module.exports = errorHandler;
