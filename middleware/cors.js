/**
 * CORS (Cross-Origin Resource Sharing) middleware
 * Handles cross-origin requests securely
 */

/**
 * Default CORS options
 */
const defaultOptions = {
  origin: process.env.CORS_ORIGIN || '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'X-Requested-With',
    'Accept',
    'Origin',
    'Access-Control-Request-Method',
    'Access-Control-Request-Headers',
    'X-API-Key',
    'X-Request-ID'
  ],
  exposedHeaders: [
    'X-RateLimit-Limit',
    'X-RateLimit-Remaining',
    'X-RateLimit-Reset',
    'X-Request-ID',
    'Content-Length'
  ],
  credentials: true,
  maxAge: 86400, // 24 hours
  optionsSuccessStatus: 204
};

/**
 * CORS middleware
 * @param {Object} options - CORS configuration options
 */
const cors = (options = {}) => {
  const config = { ...defaultOptions, ...options };

  return (req, res, next) => {
    // Handle preflight OPTIONS request
    if (req.method === 'OPTIONS') {
      handlePreflight(req, res, config);
      return;
    }

    // Set CORS headers for actual request
    setCorsHeaders(req, res, config);

    next();
  };
};

/**
 * Handle preflight OPTIONS request
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Object} config - CORS configuration
 */
function handlePreflight(req, res, config) {
  // Set CORS headers
  setCorsHeaders(req, res, config);

  // Check if origin is allowed
  const origin = req.headers.origin;
  if (!isOriginAllowed(origin, config.origin)) {
    res.status(403).json({ error: 'Origin not allowed' });
    return;
  }

  // Check if method is allowed
  const requestMethod = req.headers['access-control-request-method'];
  if (requestMethod && !config.methods.includes(requestMethod.toUpperCase())) {
    res.status(403).json({ error: 'Method not allowed' });
    return;
  }

  // Check if headers are allowed
  const requestHeaders = req.headers['access-control-request-headers'];
  if (requestHeaders) {
    const headers = requestHeaders.split(',').map(h => h.trim().toLowerCase());
    const allowedHeaders = config.allowedHeaders.map(h => h.toLowerCase());

    for (const header of headers) {
      if (!allowedHeaders.includes(header) && !allowedHeaders.includes('*')) {
        res.status(403).json({ error: 'Header not allowed' });
        return;
      }
    }
  }

  // Send success response for preflight
  res.status(config.optionsSuccessStatus).end();
}

/**
 * Set CORS headers on response
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Object} config - CORS configuration
 */
function setCorsHeaders(req, res, config) {
  const origin = req.headers.origin;

  // Set allowed origin
  if (config.origin === '*') {
    res.set('Access-Control-Allow-Origin', '*');
  } else if (isOriginAllowed(origin, config.origin)) {
    res.set('Access-Control-Allow-Origin', origin);
  }

  // Set other CORS headers
  if (config.origin !== '*') {
    res.set('Vary', 'Origin');
  }

  res.set('Access-Control-Allow-Methods', config.methods.join(', '));
  res.set('Access-Control-Allow-Headers', config.allowedHeaders.join(', '));

  if (config.exposedHeaders.length > 0) {
    res.set('Access-Control-Expose-Headers', config.exposedHeaders.join(', '));
  }

  if (config.credentials) {
    res.set('Access-Control-Allow-Credentials', 'true');
  }

  if (config.maxAge > 0) {
    res.set('Access-Control-Max-Age', config.maxAge.toString());
  }
}

/**
 * Check if origin is allowed
 * @param {string} origin - Request origin
 * @param {string|string[]} allowedOrigins - Allowed origins configuration
 */
function isOriginAllowed(origin, allowedOrigins) {
  if (!origin) return true; // Allow requests without Origin header (same-origin)

  if (typeof allowedOrigins === 'string') {
    if (allowedOrigins === '*') return true;
    return origin === allowedOrigins;
  }

  if (Array.isArray(allowedOrigins)) {
    return allowedOrigins.some(allowed => {
      if (allowed === '*') return true;
      if (allowed.startsWith('*.')) {
        // Wildcard subdomain matching
        const domain = allowed.slice(2);
        return origin.endsWith(domain);
      }
      return origin === allowed;
    });
  }

  return false;
}

/**
 * Strict CORS configuration for sensitive endpoints
 */
const strictCors = cors({
  origin: process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : false,
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
  maxAge: 3600 // 1 hour
});

/**
 * Permissive CORS configuration for public APIs
 */
const permissiveCors = cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['*'],
  credentials: false,
  maxAge: 86400 // 24 hours
});

/**
 * Development CORS configuration
 */
const devCors = cors({
  origin: [
    'http://localhost:3000',
    'http://localhost:3001',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:3001',
    'http://localhost:8080',
    'http://127.0.0.1:8080'
  ],
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['*'],
  credentials: true,
  maxAge: 3600
});

/**
 * Environment-based CORS configuration
 */
const envCors = (() => {
  const env = process.env.NODE_ENV || 'development';

  switch (env) {
    case 'production':
      return strictCors;
    case 'development':
      return devCors;
    case 'test':
      return permissiveCors;
    default:
      return cors();
  }
})();

/**
 * Dynamic CORS based on request
 * @param {Function} originCheck - Function to check if origin is allowed
 */
const dynamicCors = (originCheck) => {
  return cors({
    origin: (origin, callback) => {
      if (originCheck(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Origin not allowed'));
      }
    }
  });
};

/**
 * CORS middleware with custom origin validation
 * @param {string[]} allowedOrigins - Array of allowed origins
 */
const customCors = (allowedOrigins = []) => {
  return cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (mobile apps, etc.)
      if (!origin) return callback(null, true);

      if (allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
        callback(null, true);
      } else {
        callback(new Error('Origin not allowed by CORS policy'));
      }
    },
    credentials: true
  });
};

module.exports = {
  cors,
  strictCors,
  permissiveCors,
  devCors,
  envCors,
  dynamicCors,
  customCors,
  defaultOptions
};
