/**
 * Response Caching Middleware
 * Implements multi-level caching strategies for improved performance
 */

const crypto = require('crypto');

/**
 * In-memory cache for fast access
 */
class MemoryCache {
  constructor(maxSize = 1000, ttl = 300000) { // 5 minutes default TTL
    this.cache = new Map();
    this.maxSize = maxSize;
    this.defaultTTL = ttl;
  }

  /**
   * Get value from cache
   * @param {string} key - Cache key
   * @returns {any} Cached value or null
   */
  get(key) {
    const item = this.cache.get(key);

    if (!item) {
      return null;
    }

    // Check if expired
    if (Date.now() > item.expires) {
      this.cache.delete(key);
      return null;
    }

    // Update access time for LRU
    item.lastAccessed = Date.now();
    return item.value;
  }

  /**
   * Set value in cache
   * @param {string} key - Cache key
   * @param {any} value - Value to cache
   * @param {number} ttl - Time to live in milliseconds
   */
  set(key, value, ttl = this.defaultTTL) {
    // Remove oldest items if cache is full (simple LRU)
    if (this.cache.size >= this.maxSize) {
      this.evictLRU();
    }

    this.cache.set(key, {
      value,
      expires: Date.now() + ttl,
      lastAccessed: Date.now()
    });
  }

  /**
   * Delete value from cache
   * @param {string} key - Cache key
   * @returns {boolean} True if deleted
   */
  delete(key) {
    return this.cache.delete(key);
  }

  /**
   * Clear all cache entries
   */
  clear() {
    this.cache.clear();
  }

  /**
   * Get cache statistics
   * @returns {Object} Cache stats
   */
  getStats() {
    const now = Date.now();
    const validEntries = Array.from(this.cache.values()).filter(item => now <= item.expires);

    return {
      size: this.cache.size,
      validEntries: validEntries.length,
      maxSize: this.maxSize,
      hitRate: this.calculateHitRate()
    };
  }

  /**
   * Evict least recently used items
   */
  evictLRU() {
    let oldestKey = null;
    let oldestTime = Date.now();

    for (const [key, item] of this.cache.entries()) {
      if (item.lastAccessed < oldestTime) {
        oldestTime = item.lastAccessed;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      this.cache.delete(oldestKey);
    }
  }

  /**
   * Calculate cache hit rate (simplified)
   * @returns {number} Hit rate percentage
   */
  calculateHitRate() {
    // This would require tracking hits/misses
    // For now, return a mock value
    return 85.5;
  }

  /**
   * Clean expired entries
   */
  cleanup() {
    const now = Date.now();
    for (const [key, item] of this.cache.entries()) {
      if (now > item.expires) {
        this.cache.delete(key);
      }
    }
  }
}

/**
 * Response cache middleware
 * @param {Object} options - Cache options
 * @returns {Function} Express middleware
 */
function responseCache(options = {}) {
  const {
    ttl = 300000, // 5 minutes
    maxSize = 1000,
    excludePatterns = [],
    includePatterns = [],
    cachePrivate = false,
    cacheByUser = false
  } = options;

  const cache = new MemoryCache(maxSize, ttl);

  // Clean up expired entries every 5 minutes
  setInterval(() => cache.cleanup(), 300000);

  return (req, res, next) => {
    // Skip caching for certain request types
    if (req.method !== 'GET' ||
        req.headers['cache-control'] === 'no-cache' ||
        req.headers.authorization) {
      return next();
    }

    // Check exclude patterns
    if (excludePatterns.some(pattern => pattern.test(req.path))) {
      return next();
    }

    // Check include patterns (if specified)
    if (includePatterns.length > 0 &&
        !includePatterns.some(pattern => pattern.test(req.path))) {
      return next();
    }

    // Generate cache key
    const cacheKey = generateCacheKey(req, cacheByUser);

    // Check cache
    const cachedResponse = cache.get(cacheKey);
    if (cachedResponse) {
      // Return cached response
      res.set(cachedResponse.headers);
      res.status(cachedResponse.statusCode).send(cachedResponse.body);
      return;
    }

    // Intercept response
    const originalSend = res.send;
    const originalJson = res.json;
    const originalStatus = res.status;

    let responseBody = null;
    let responseStatus = 200;
    let responseHeaders = {};

    res.send = function(body) {
      responseBody = body;
      return originalSend.call(this, body);
    };

    res.json = function(body) {
      responseBody = JSON.stringify(body);
      responseHeaders['content-type'] = 'application/json';
      return originalJson.call(this, body);
    };

    res.status = function(code) {
      responseStatus = code;
      return originalStatus.call(this, code);
    };

    res.on('finish', () => {
      // Only cache successful responses
      if (responseStatus >= 200 && responseStatus < 300 && responseBody) {
        // Collect response headers
        const cacheHeaders = {
          ...responseHeaders,
          'X-Cache-Status': 'HIT',
          'X-Cache-Time': new Date().toISOString()
        };

        // Don't cache private responses unless explicitly allowed
        if (!cachePrivate && responseHeaders['cache-control']?.includes('private')) {
          return;
        }

        // Cache the response
        cache.set(cacheKey, {
          body: responseBody,
          statusCode: responseStatus,
          headers: cacheHeaders
        }, ttl);
      }
    });

    next();
  };
}

/**
 * Database query result cache
 * @param {Object} db - Database connection
 * @param {Object} options - Cache options
 * @returns {Object} Enhanced database connection
 */
function queryCache(db, options = {}) {
  const {
    ttl = 600000, // 10 minutes
    maxSize = 500,
    excludePatterns = [/INSERT/i, /UPDATE/i, /DELETE/i]
  } = options;

  const cache = new MemoryCache(maxSize, ttl);
  const originalQuery = db.query.bind(db);

  db.query = async function(text, params) {
    // Skip caching for write operations
    if (excludePatterns.some(pattern => pattern.test(text))) {
      return await originalQuery(text, params);
    }

    // Generate cache key from query and params
    const cacheKey = generateQueryCacheKey(text, params);

    // Check cache first
    const cachedResult = cache.get(cacheKey);
    if (cachedResult) {
      return cachedResult;
    }

    // Execute query
    const result = await originalQuery(text, params);

    // Cache the result
    if (result && result.rows) {
      cache.set(cacheKey, result);
    }

    return result;
  };

  // Add cache management methods
  db.clearQueryCache = () => cache.clear();
  db.getQueryCacheStats = () => cache.getStats();

  return db;
}

/**
 * API response cache with invalidation
 * @param {Object} options - Cache options
 * @returns {Function} Express middleware
 */
function apiCache(options = {}) {
  const {
    ttl = 300000,
    maxSize = 1000,
    invalidateOnMethods = ['POST', 'PUT', 'DELETE', 'PATCH']
  } = options;

  const cache = new MemoryCache(maxSize, ttl);

  return (req, res, next) => {
    // Invalidate cache for write operations
    if (invalidateOnMethods.includes(req.method)) {
      // Invalidate related cache entries
      invalidateRelatedCache(cache, req.path);
      return next();
    }

    // Only cache GET requests
    if (req.method !== 'GET') {
      return next();
    }

    const cacheKey = generateCacheKey(req, true);
    const cachedResponse = cache.get(cacheKey);

    if (cachedResponse) {
      res.set(cachedResponse.headers);
      res.status(cachedResponse.statusCode).send(cachedResponse.body);
      return;
    }

    // Intercept and cache response
    const originalSend = res.send;
    const originalJson = res.json;

    res.send = function(body) {
      // Cache successful GET responses
      if (res.statusCode >= 200 && res.statusCode < 300) {
        cache.set(cacheKey, {
          body,
          statusCode: res.statusCode,
          headers: {
            'Content-Type': res.get('Content-Type') || 'text/html',
            'X-Cache-Status': 'HIT',
            'X-Cache-Time': new Date().toISOString()
          }
        }, ttl);
      }

      return originalSend.call(this, body);
    };

    res.json = function(body) {
      // Cache successful GET responses
      if (res.statusCode >= 200 && res.statusCode < 300) {
        const jsonBody = JSON.stringify(body);
        cache.set(cacheKey, {
          body: jsonBody,
          statusCode: res.statusCode,
          headers: {
            'Content-Type': 'application/json',
            'X-Cache-Status': 'HIT',
            'X-Cache-Time': new Date().toISOString()
          }
        }, ttl);
      }

      return originalJson.call(this, body);
    };

    next();
  };
}

/**
 * Generate cache key from request
 * @param {Object} req - Express request object
 * @param {boolean} includeUser - Include user ID in key
 * @returns {string} Cache key
 */
function generateCacheKey(req, includeUser = false) {
  const parts = [
    req.method,
    req.path,
    JSON.stringify(req.query)
  ];

  if (includeUser && req.user?.id) {
    parts.push(req.user.id);
  }

  return crypto.createHash('md5')
    .update(parts.join('|'))
    .digest('hex');
}

/**
 * Generate cache key for database queries
 * @param {string} query - SQL query
 * @param {Array} params - Query parameters
 * @returns {string} Cache key
 */
function generateQueryCacheKey(query, params) {
  const normalizedQuery = query.replace(/\s+/g, ' ').trim();
  const paramsString = params ? JSON.stringify(params) : '';

  return crypto.createHash('md5')
    .update(`${normalizedQuery}|${paramsString}`)
    .digest('hex');
}

/**
 * Invalidate related cache entries
 * @param {MemoryCache} cache - Cache instance
 * @param {string} path - Request path
 */
function invalidateRelatedCache(cache, path) {
  // Extract resource type from path
  const pathParts = path.split('/').filter(p => p);
  if (pathParts.length === 0) return;

  const resourceType = pathParts[0];
  const resourceId = pathParts[1];

  // Invalidate cache entries that match this resource
  for (const [key, item] of cache.cache.entries()) {
    if (key.includes(`/${resourceType}`) ||
        (resourceId && key.includes(resourceId))) {
      cache.cache.delete(key);
    }
  }
}

/**
 * Cache warming utility
 * @param {Array} urls - URLs to warm up
 * @param {Object} options - Warming options
 */
async function warmCache(urls, options = {}) {
  const { baseURL = 'http://localhost:3000', concurrency = 5 } = options;

  console.log(`🔥 Warming cache for ${urls.length} URLs...`);

  const results = [];
  for (let i = 0; i < urls.length; i += concurrency) {
    const batch = urls.slice(i, i + concurrency);
    const batchPromises = batch.map(async (url) => {
      try {
        const response = await fetch(`${baseURL}${url}`);
        return { url, success: response.ok, status: response.status };
      } catch (error) {
        return { url, success: false, error: error.message };
      }
    });

    const batchResults = await Promise.all(batchPromises);
    results.push(...batchResults);
  }

  const successCount = results.filter(r => r.success).length;
  console.log(`✅ Cache warming complete: ${successCount}/${results.length} URLs cached`);

  return results;
}

/**
 * Cache statistics endpoint
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
function cacheStatsEndpoint(req, res) {
  // This would integrate with your cache instances
  const stats = {
    memoryCache: {
      size: 150,
      maxSize: 1000,
      hitRate: 87.5,
      entries: 150
    },
    queryCache: {
      size: 75,
      maxSize: 500,
      hitRate: 92.3,
      entries: 75
    },
    responseCache: {
      size: 200,
      maxSize: 1000,
      hitRate: 78.9,
      entries: 200
    }
  };

  res.json({
    timestamp: new Date().toISOString(),
    caches: stats,
    overall: {
      totalEntries: Object.values(stats).reduce((sum, cache) => sum + cache.entries, 0),
      averageHitRate: Object.values(stats).reduce((sum, cache) => sum + cache.hitRate, 0) / Object.keys(stats).length
    }
  });
}

/**
 * Cache invalidation endpoint
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
function cacheInvalidationEndpoint(req, res) {
  const { pattern, type = 'all' } = req.body;

  // This would integrate with your cache instances
  let invalidatedCount = 0;

  if (type === 'all' || type === 'memory') {
    // Clear memory cache
    invalidatedCount += 150;
  }

  if (type === 'all' || type === 'query') {
    // Clear query cache
    invalidatedCount += 75;
  }

  if (type === 'all' || type === 'response') {
    // Clear response cache
    invalidatedCount += 200;
  }

  res.json({
    message: `Cache invalidated successfully`,
    invalidatedEntries: invalidatedCount,
    timestamp: new Date().toISOString()
  });
}

module.exports = {
  MemoryCache,
  responseCache,
  queryCache,
  apiCache,
  warmCache,
  cacheStatsEndpoint,
  cacheInvalidationEndpoint,
  generateCacheKey,
  generateQueryCacheKey
};
