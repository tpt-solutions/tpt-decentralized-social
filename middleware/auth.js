const { verifyToken } = require('../utils/auth');
const { ErrorFactory, AuthenticationError } = require('../utils/errors');
const User = require('../models/User');

/**
 * Authentication middleware
 * Verifies JWT token and attaches user to request
 */
const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.substring(7)
      : null;

    if (!token) {
      throw new AuthenticationError('Access token required');
    }

    // Verify token
    const decoded = verifyToken(token);

    if (!decoded || !decoded.userId) {
      throw new AuthenticationError('Invalid access token');
    }

    // Get user from database
    const user = await User.findById(decoded.userId);

    if (!user) {
      throw new AuthenticationError('User not found');
    }

    // Check if user is active
    if (user.role === 'suspended') {
      throw new AuthenticationError('Account is suspended');
    }

    // Attach user to request
    req.user = user;
    req.tokenData = decoded;

    // Record activity
    await user.recordActivity('api_access', {
      endpoint: req.path,
      method: req.method,
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    });

    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Optional authentication middleware
 * Attaches user to request if token is present, but doesn't fail if missing
 */
const optionalAuthenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.substring(7)
      : null;

    if (token) {
      try {
        const decoded = verifyToken(token);

        if (decoded && decoded.userId) {
          const user = await User.findById(decoded.userId);
          if (user && user.role !== 'suspended') {
            req.user = user;
            req.tokenData = decoded;
          }
        }
      } catch (tokenError) {
        // Silently ignore token errors for optional auth
        console.log('Optional auth token error:', tokenError.message);
      }
    }

    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Role-based authorization middleware
 * @param {string|string[]} allowedRoles - Roles allowed to access the route
 */
const authorize = (allowedRoles) => {
  return (req, res, next) => {
    try {
      if (!req.user) {
        throw new AuthenticationError('Authentication required');
      }

      const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];

      if (!roles.includes(req.user.role)) {
        throw new AuthenticationError('Insufficient permissions');
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

/**
 * Admin-only authorization middleware
 */
const requireAdmin = authorize(['admin', 'super_admin']);

/**
 * Moderator authorization middleware
 */
const requireModerator = authorize(['moderator', 'admin', 'super_admin']);

/**
 * User ownership verification middleware
 * Ensures user can only access their own resources
 * @param {string} userIdParam - Parameter name containing user ID (default: 'userId')
 */
const requireOwnership = (userIdParam = 'userId') => {
  return (req, res, next) => {
    try {
      if (!req.user) {
        throw new AuthenticationError('Authentication required');
      }

      const resourceUserId = req.params[userIdParam] || req.body[userIdParam];

      // Allow admins to access any resource
      if (req.user.role === 'admin' || req.user.role === 'super_admin') {
        return next();
      }

      // Check ownership
      if (req.user.id !== resourceUserId) {
        throw new AuthenticationError('Access denied: resource ownership required');
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

/**
 * API key authentication middleware
 * For service-to-service or external API access
 */
const authenticateApiKey = (req, res, next) => {
  try {
    const apiKey = req.headers['x-api-key'] || req.query.apiKey;

    if (!apiKey) {
      throw new AuthenticationError('API key required');
    }

    // In production, validate against database of API keys
    const validApiKeys = process.env.VALID_API_KEYS ? process.env.VALID_API_KEYS.split(',') : [];

    if (!validApiKeys.includes(apiKey)) {
      throw new AuthenticationError('Invalid API key');
    }

    // Attach API key info to request
    req.apiKey = apiKey;
    req.isApiRequest = true;

    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Rate limiting for authenticated users
 * Tracks requests per user to prevent abuse
 */
const trackUserActivity = async (req, res, next) => {
  try {
    if (req.user) {
      // Update user's last activity
      req.user.lastActivity = new Date().toISOString();
      await req.user.update({ lastActivity: req.user.lastActivity });
    }

    next();
  } catch (error) {
    // Don't fail the request if activity tracking fails
    console.error('Activity tracking error:', error.message);
    next();
  }
};

/**
 * Session validation middleware
 * Ensures user session is still valid and not expired
 */
const validateSession = (req, res, next) => {
  try {
    if (!req.user) {
      return next();
    }

    const now = new Date();
    const lastActivity = new Date(req.user.lastActivity || req.user.createdAt);
    const sessionTimeout = 30 * 24 * 60 * 60 * 1000; // 30 days in milliseconds

    if (now - lastActivity > sessionTimeout) {
      throw new AuthenticationError('Session expired');
    }

    next();
  } catch (error) {
    next(error);
  }
};

module.exports = {
  authenticate,
  optionalAuthenticate,
  authorize,
  requireAdmin,
  requireModerator,
  requireOwnership,
  authenticateApiKey,
  trackUserActivity,
  validateSession
};
