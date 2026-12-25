const { cacheManager } = require('../cache');
const { ErrorFactory } = require('../utils/errors');

/**
 * Rate limiting middleware
 * Prevents abuse by limiting request frequency
 */

/**
 * In-memory rate limiter store
 * In production, consider using Redis or similar
 */
class RateLimitStore {
  constructor() {
    this.store = new Map();
  }

  get(key) {
    // resetTime 0 means "no window yet", so the first increment starts one.
    // (A current timestamp here made the window look expired a millisecond later.)
    return this.store.get(key) || { count: 0, resetTime: 0 };
  }

  set(key, data) {
    // Expired keys are removed by cleanup(), which runs on an interval.
    this.store.set(key, data);
  }

  increment(key, windowMs) {
    const now = Date.now();
    const record = this.get(key);

    // Reset if window has passed
    if (now > record.resetTime) {
      record.count = 1;
      record.resetTime = now + windowMs;
    } else {
      record.count++;
    }

    this.set(key, record);
    return record;
  }

  cleanup() {
    const now = Date.now();
    for (const [key, record] of this.store.entries()) {
      if (now > record.resetTime) {
        this.store.delete(key);
      }
    }
  }
}

const store = new RateLimitStore();

// Cleanup expired records every 5 minutes
// unref() so this timer does not keep the process alive (e.g. under test runners)
setInterval(() => store.cleanup(), 5 * 60 * 1000).unref();

/**
 * Create a rate limiter middleware
 * @param {Object} options - Rate limiting options
 * @param {number} options.windowMs - Time window in milliseconds
 * @param {number} options.maxRequests - Maximum requests per window
 * @param {Function} options.keyGenerator - Function to generate rate limit key
 * @param {Function} options.skip - Function to skip rate limiting for certain requests
 * @param {string} options.message - Error message when limit exceeded
 */
const createRateLimiter = (options = {}) => {
  const {
    windowMs = 15 * 60 * 1000, // 15 minutes
    maxRequests = 100,
    keyGenerator = defaultKeyGenerator,
    skip = () => false,
    message = 'Too many requests, please try again later'
  } = options;

  return (req, res, next) => {
    try {
      // Skip rate limiting if condition met
      if (skip(req)) {
        return next();
      }

      const key = keyGenerator(req);
      const record = store.increment(key, windowMs);

      // Set rate limit headers
      const remaining = Math.max(0, maxRequests - record.count);
      const resetTime = new Date(record.resetTime);

      res.set({
        'X-RateLimit-Limit': maxRequests,
        'X-RateLimit-Remaining': remaining,
        'X-RateLimit-Reset': resetTime.toISOString(),
        'X-RateLimit-Window': windowMs
      });

      // Check if limit exceeded
      if (record.count > maxRequests) {
        const retryAfter = Math.ceil((record.resetTime - Date.now()) / 1000);

        res.set({
          'Retry-After': retryAfter
        });

        return res.status(429).json({
          error: 'Rate limit exceeded',
          message,
          retryAfter,
          resetTime: resetTime.toISOString()
        });
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

/**
 * Default key generator for rate limiting
 * Uses IP address and optional user ID
 */
function defaultKeyGenerator(req) {
  const ip = req.ip || req.connection.remoteAddress || 'unknown';
  const userId = req.user ? req.user.id : 'anonymous';

  return `rate_limit:${ip}:${userId}`;
}

/**
 * Rate limiter for API endpoints
 * Stricter limits for API usage
 */
const apiLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 100,
  keyGenerator: (req) => {
    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    const userId = req.user ? req.user.id : 'anonymous';
    return `api:${ip}:${userId}`;
  }
});

/**
 * Rate limiter for authentication endpoints
 * Very strict to prevent brute force attacks
 */
const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 5, // Only 5 attempts per 15 minutes
  keyGenerator: (req) => {
    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    const identifier = req.body.email || req.body.username || 'unknown';
    return `auth:${ip}:${identifier}`;
  },
  message: 'Too many authentication attempts, please try again later'
});

/**
 * Rate limiter for user creation
 * Prevents spam account creation
 */
const userCreationLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  maxRequests: 3, // Max 3 accounts per hour per IP
  keyGenerator: (req) => {
    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    return `user_creation:${ip}`;
  },
  message: 'Account creation limit exceeded, please try again later'
});

/**
 * Rate limiter for content creation
 * Prevents spam content posting
 */
const contentCreationLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  maxRequests: 10, // Max 10 posts per hour per user
  keyGenerator: (req) => {
    const userId = req.user ? req.user.id : 'anonymous';
    return `content_creation:${userId}`;
  },
  skip: (req) => !req.user, // Skip for anonymous users
  message: 'Content creation limit exceeded, please slow down'
});

/**
 * Rate limiter for search endpoints
 * Prevents search abuse
 */
const searchLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 30, // Max 30 searches per minute
  keyGenerator: (req) => {
    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    const userId = req.user ? req.user.id : 'anonymous';
    return `search:${ip}:${userId}`;
  },
  message: 'Search rate limit exceeded, please try again later'
});

/**
 * Rate limiter for file uploads
 * Prevents storage abuse
 */
const uploadLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  maxRequests: 20, // Max 20 uploads per hour per user
  keyGenerator: (req) => {
    const userId = req.user ? req.user.id : 'anonymous';
    return `upload:${userId}`;
  },
  skip: (req) => !req.user,
  message: 'Upload limit exceeded, please try again later'
});

/**
 * Dynamic rate limiter based on user role
 * Different limits for different user types
 */
const roleBasedLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: (req) => {
    if (!req.user) return 50; // Anonymous users
    if (req.user.role === 'admin' || req.user.role === 'super_admin') return 1000; // Admins
    if (req.user.role === 'moderator') return 500; // Moderators
    return 200; // Regular users
  },
  keyGenerator: (req) => {
    const userId = req.user ? req.user.id : 'anonymous';
    return `role_based:${userId}`;
  }
});

/**
 * Burst rate limiter
 * Allows short bursts of requests but limits sustained usage
 */
const burstLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  maxRequests: 60, // 60 requests per minute = 1 per second sustained
  keyGenerator: (req) => {
    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    return `burst:${ip}`;
  }
});

/**
 * IP-based rate limiter
 * Simple IP-based limiting for basic protection
 */
const ipLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 200,
  keyGenerator: (req) => {
    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    return `ip:${ip}`;
  }
});

/**
 * Endpoint-specific rate limiter
 * Different limits for different endpoints
 */
const endpointLimiter = (endpointLimits = {}) => {
  return (req, res, next) => {
    const path = req.route ? req.route.path : req.path;
    const limit = endpointLimits[path];

    if (limit) {
      const limiter = createRateLimiter({
        windowMs: limit.windowMs || 15 * 60 * 1000,
        maxRequests: limit.maxRequests || 100,
        keyGenerator: limit.keyGenerator || defaultKeyGenerator,
        message: limit.message || 'Rate limit exceeded for this endpoint'
      });

      return limiter(req, res, next);
    }

    next();
  };
};

/**
 * Get rate limit status for a key
 * Useful for displaying remaining requests to users
 */
const getRateLimitStatus = (key) => {
  return store.get(key);
};

/**
 * Reset rate limit for a key
 * Useful for administrative purposes
 */
const resetRateLimit = (key) => {
  store.store.delete(key);
};

/**
 * Get all current rate limit records
 * For monitoring and debugging
 */
const getAllRateLimits = () => {
  const result = {};
  for (const [key, record] of store.store.entries()) {
    result[key] = {
      ...record,
      resetTime: new Date(record.resetTime).toISOString()
    };
  }
  return result;
};

module.exports = {
  createRateLimiter,
  apiLimiter,
  authLimiter,
  userCreationLimiter,
  contentCreationLimiter,
  searchLimiter,
  uploadLimiter,
  roleBasedLimiter,
  burstLimiter,
  ipLimiter,
  endpointLimiter,
  getRateLimitStatus,
  resetRateLimit,
  getAllRateLimits
};
