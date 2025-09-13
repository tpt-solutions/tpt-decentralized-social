// TPT Decentralized Social Network - Caching System

class Cache {
  constructor() {
    this.cache = new Map();
    this.ttl = 5 * 60 * 1000; // 5 minutes default TTL
  }

  set(key, value, ttl = this.ttl) {
    const expiresAt = Date.now() + ttl;
    this.cache.set(key, {
      value,
      expiresAt
    });
  }

  get(key) {
    const item = this.cache.get(key);
    if (!item) return null;

    if (Date.now() > item.expiresAt) {
      this.cache.delete(key);
      return null;
    }

    return item.value;
  }

  delete(key) {
    return this.cache.delete(key);
  }

  clear() {
    this.cache.clear();
  }

  size() {
    return this.cache.size;
  }

  // Clean expired entries
  cleanup() {
    const now = Date.now();
    for (const [key, item] of this.cache.entries()) {
      if (now > item.expiresAt) {
        this.cache.delete(key);
      }
    }
  }

  // Get cache stats
  stats() {
    const now = Date.now();
    let validEntries = 0;
    let expiredEntries = 0;

    for (const [key, item] of this.cache.entries()) {
      if (now > item.expiresAt) {
        expiredEntries++;
      } else {
        validEntries++;
      }
    }

    return {
      total: this.cache.size,
      valid: validEntries,
      expired: expiredEntries
    };
  }
}

// User session cache
class SessionCache extends Cache {
  constructor() {
    super();
    this.ttl = 30 * 60 * 1000; // 30 minutes for sessions
  }

  setSession(userId, sessionData) {
    this.set(`session:${userId}`, sessionData, this.ttl);
  }

  getSession(userId) {
    return this.get(`session:${userId}`);
  }

  deleteSession(userId) {
    return this.delete(`session:${userId}`);
  }
}

// API response cache
class APICache extends Cache {
  constructor() {
    super();
    this.ttl = 10 * 60 * 1000; // 10 minutes for API responses
  }

  setAPIResponse(endpoint, params, response) {
    const key = `api:${endpoint}:${JSON.stringify(params)}`;
    this.set(key, response, this.ttl);
  }

  getAPIResponse(endpoint, params) {
    const key = `api:${endpoint}:${JSON.stringify(params)}`;
    return this.get(key);
  }
}

// Database query cache
class QueryCache extends Cache {
  constructor() {
    super();
    this.ttl = 15 * 60 * 1000; // 15 minutes for queries
  }

  setQueryResult(query, params, result) {
    const key = `query:${query}:${JSON.stringify(params)}`;
    this.set(key, result, this.ttl);
  }

  getQueryResult(query, params) {
    const key = `query:${query}:${JSON.stringify(params)}`;
    return this.get(key);
  }

  invalidateUserData(userId) {
    // Remove all cache entries related to a user
    for (const [key] of this.cache.entries()) {
      if (key.includes(`user_id:${userId}`) || key.includes(`user:${userId}`)) {
        this.cache.delete(key);
      }
    }
  }

  invalidatePostData(postId) {
    // Remove all cache entries related to a post
    for (const [key] of this.cache.entries()) {
      if (key.includes(`post:${postId}`) || key.includes(`post_id:${postId}`)) {
        this.cache.delete(key);
      }
    }
  }
}

// Content cache for static assets
class ContentCache extends Cache {
  constructor() {
    super();
    this.ttl = 60 * 60 * 1000; // 1 hour for static content
  }

  setContent(path, content, contentType) {
    this.set(`content:${path}`, {
      content,
      contentType,
      lastModified: new Date()
    }, this.ttl);
  }

  getContent(path) {
    return this.get(`content:${path}`);
  }
}

// Analytics cache
class AnalyticsCache extends Cache {
  constructor() {
    super();
    this.ttl = 30 * 60 * 1000; // 30 minutes for analytics
  }

  setUserStats(userId, stats) {
    this.set(`analytics:user:${userId}`, stats, this.ttl);
  }

  getUserStats(userId) {
    return this.get(`analytics:user:${userId}`);
  }

  setGlobalStats(stats) {
    this.set('analytics:global', stats, this.ttl);
  }

  getGlobalStats() {
    return this.get('analytics:global');
  }
}

// Rate limiting cache
class RateLimitCache extends Cache {
  constructor() {
    super();
    this.ttl = 60 * 1000; // 1 minute windows
  }

  checkRateLimit(identifier, limit = 100, windowMs = 60000) {
    const key = `ratelimit:${identifier}`;
    const now = Date.now();
    const windowStart = now - windowMs;

    let requests = this.get(key) || [];

    // Remove old requests outside the window
    requests = requests.filter(timestamp => timestamp > windowStart);

    if (requests.length >= limit) {
      return { allowed: false, remaining: 0, resetTime: requests[0] + windowMs };
    }

    requests.push(now);
    this.set(key, requests, windowMs);

    return {
      allowed: true,
      remaining: limit - requests.length,
      resetTime: now + windowMs
    };
  }

  getRateLimitStatus(identifier) {
    const key = `ratelimit:${identifier}`;
    const requests = this.get(key) || [];
    const now = Date.now();
    const windowStart = now - 60000; // 1 minute window

    const validRequests = requests.filter(timestamp => timestamp > windowStart);

    return {
      current: validRequests.length,
      remaining: Math.max(0, 100 - validRequests.length),
      resetTime: validRequests.length > 0 ? validRequests[0] + 60000 : now + 60000
    };
  }
}

// Main cache manager
class CacheManager {
  constructor() {
    this.sessionCache = new SessionCache();
    this.apiCache = new APICache();
    this.queryCache = new QueryCache();
    this.contentCache = new ContentCache();
    this.analyticsCache = new AnalyticsCache();
    this.rateLimitCache = new RateLimitCache();

    // Periodic cleanup
    setInterval(() => {
      this.cleanup();
    }, 5 * 60 * 1000); // Clean every 5 minutes
  }

  cleanup() {
    this.sessionCache.cleanup();
    this.apiCache.cleanup();
    this.queryCache.cleanup();
    this.contentCache.cleanup();
    this.analyticsCache.cleanup();
    this.rateLimitCache.cleanup();
  }

  getStats() {
    return {
      sessions: this.sessionCache.stats(),
      api: this.apiCache.stats(),
      queries: this.queryCache.stats(),
      content: this.contentCache.stats(),
      analytics: this.analyticsCache.stats(),
      rateLimits: this.rateLimitCache.stats()
    };
  }

  clearAll() {
    this.sessionCache.clear();
    this.apiCache.clear();
    this.queryCache.clear();
    this.contentCache.clear();
    this.analyticsCache.clear();
    this.rateLimitCache.clear();
  }
}

// Middleware for caching
function createCacheMiddleware(cacheManager) {
  return {
    // API response caching middleware
    apiCache: (req, res, next) => {
      const key = `${req.method} ${req.url}`;
      const cached = cacheManager.apiCache.getAPIResponse(key, req.query || {});

      if (cached) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(cached));
        return;
      }

      // Store original end function
      const originalEnd = res.end;
      let responseBody = '';

      res.end = function(chunk) {
        if (chunk) {
          responseBody += chunk;
        }

        // Cache successful responses
        if (res.statusCode === 200 && responseBody) {
          try {
            const data = JSON.parse(responseBody);
            cacheManager.apiCache.setAPIResponse(key, req.query || {}, data);
          } catch (err) {
            // Ignore parsing errors
          }
        }

        originalEnd.call(this, chunk);
      };

      next();
    },

    // Rate limiting middleware
    rateLimit: (req, res, next) => {
      const identifier = req.connection.remoteAddress || 'unknown';
      const limit = cacheManager.rateLimitCache.checkRateLimit(identifier);

      if (!limit.allowed) {
        res.writeHead(429, {
          'Content-Type': 'application/json',
          'X-RateLimit-Remaining': limit.remaining,
          'X-RateLimit-Reset': limit.resetTime
        });
        res.end(JSON.stringify({
          error: 'Too many requests',
          retryAfter: Math.ceil((limit.resetTime - Date.now()) / 1000)
        }));
        return;
      }

      res.setHeader('X-RateLimit-Remaining', limit.remaining);
      res.setHeader('X-RateLimit-Reset', limit.resetTime);
      next();
    },

    // Session caching middleware
    sessionCache: (req, res, next) => {
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.substring(7);
        const sessionData = cacheManager.sessionCache.getSession(token);

        if (sessionData) {
          req.user = sessionData.user;
          req.session = sessionData;
          return next();
        }
      }
      next();
    }
  };
}

// Export cache instances and utilities
const cacheManager = new CacheManager();
const cacheMiddleware = createCacheMiddleware(cacheManager);

module.exports = {
  Cache,
  SessionCache,
  APICache,
  QueryCache,
  ContentCache,
  AnalyticsCache,
  RateLimitCache,
  CacheManager,
  cacheManager,
  cacheMiddleware
};
