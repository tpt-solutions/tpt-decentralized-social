/**
 * Environment-Specific Configurations
 * Manages configuration for different deployment environments
 */

const path = require('path');

/**
 * Environment types
 */
const ENVIRONMENTS = {
  DEVELOPMENT: 'development',
  STAGING: 'staging',
  PRODUCTION: 'production',
  TESTING: 'testing'
};

/**
 * Base configuration
 */
const baseConfig = {
  // Server configuration
  server: {
    port: process.env.PORT || 3000,
    host: process.env.HOST || 'localhost',
    timeout: 30000,
    keepAliveTimeout: 65000
  },

  // Database configuration
  database: {
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME || 'tpt_social',
    username: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD,
    ssl: false,
    maxConnections: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000
  },

  // JWT configuration
  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: '24h',
    refreshExpiresIn: '7d',
    issuer: 'tpt-social-network',
    audience: 'tpt-users'
  },

  // Redis configuration (optional)
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: process.env.REDIS_PORT || 6379,
    password: process.env.REDIS_PASSWORD,
    db: process.env.REDIS_DB || 0,
    ttl: 3600
  },

  // Email configuration
  email: {
    provider: process.env.EMAIL_PROVIDER || 'smtp',
    smtp: {
      host: process.env.SMTP_HOST,
      port: process.env.SMTP_PORT || 587,
      secure: false,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD
      }
    },
    sendgrid: {
      apiKey: process.env.SENDGRID_API_KEY
    }
  },

  // File upload configuration
  upload: {
    maxFileSize: 10 * 1024 * 1024, // 10MB
    allowedTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
    uploadDir: path.join(__dirname, '..', 'uploads'),
    tempDir: path.join(__dirname, '..', 'temp')
  },

  // Security configuration
  security: {
    bcryptRounds: 12,
    rateLimit: {
      windowMs: 15 * 60 * 1000, // 15 minutes
      maxRequests: 100
    },
    cors: {
      origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
      credentials: true
    }
  },

  // Logging configuration
  logging: {
    level: 'info',
    format: 'json',
    transports: ['console', 'file'],
    logDir: path.join(__dirname, '..', 'logs')
  },

  // Cache configuration
  cache: {
    defaultTTL: 300000, // 5 minutes
    maxSize: 1000,
    compression: true
  },

  // Monitoring configuration
  monitoring: {
    enabled: true,
    metricsInterval: 30000, // 30 seconds
    healthCheckInterval: 60000, // 1 minute
    alertThresholds: {
      responseTime: 2000, // 2 seconds
      memoryUsage: 80, // 80%
      cpuUsage: 70 // 70%
    }
  },

  // External services
  services: {
    ipfs: {
      gateway: process.env.IPFS_GATEWAY || 'https://ipfs.io/ipfs/',
      api: process.env.IPFS_API || 'http://localhost:5001'
    },
    web3: {
      provider: process.env.WEB3_PROVIDER || 'http://localhost:8545',
      chainId: process.env.CHAIN_ID || 1
    }
  },

  // Feature flags
  features: {
    analytics: true,
    notifications: true,
    moderation: true,
    payments: false,
    blockchain: false
  }
};

/**
 * Environment-specific overrides
 */
const environmentConfigs = {
  [ENVIRONMENTS.DEVELOPMENT]: {
    server: {
      port: 3000,
      host: 'localhost'
    },
    database: {
      database: 'tpt_social_dev',
      ssl: false
    },
    logging: {
      level: 'debug'
    },
    security: {
      bcryptRounds: 8 // Faster for development
    },
    features: {
      analytics: true,
      notifications: true,
      moderation: true,
      payments: false,
      blockchain: false
    }
  },

  [ENVIRONMENTS.STAGING]: {
    server: {
      port: process.env.PORT || 3001,
      host: '0.0.0.0'
    },
    database: {
      database: 'tpt_social_staging',
      ssl: true,
      maxConnections: 10
    },
    logging: {
      level: 'warn'
    },
    monitoring: {
      alertThresholds: {
        responseTime: 1500,
        memoryUsage: 75,
        cpuUsage: 60
      }
    },
    features: {
      analytics: true,
      notifications: true,
      moderation: true,
      payments: true,
      blockchain: false
    }
  },

  [ENVIRONMENTS.PRODUCTION]: {
    server: {
      port: process.env.PORT || 3000,
      host: '0.0.0.0',
      timeout: 60000,
      keepAliveTimeout: 75000
    },
    database: {
      ssl: true,
      maxConnections: 50,
      idleTimeoutMillis: 60000,
      connectionTimeoutMillis: 10000
    },
    jwt: {
      expiresIn: '12h',
      refreshExpiresIn: '30d'
    },
    security: {
      rateLimit: {
        windowMs: 15 * 60 * 1000,
        maxRequests: 1000
      }
    },
    logging: {
      level: 'error'
    },
    cache: {
      defaultTTL: 600000, // 10 minutes
      maxSize: 5000
    },
    monitoring: {
      alertThresholds: {
        responseTime: 1000,
        memoryUsage: 85,
        cpuUsage: 80
      }
    },
    features: {
      analytics: true,
      notifications: true,
      moderation: true,
      payments: true,
      blockchain: true
    }
  },

  [ENVIRONMENTS.TESTING]: {
    server: {
      port: 3002,
      host: 'localhost'
    },
    database: {
      database: 'tpt_social_test',
      ssl: false,
      maxConnections: 5
    },
    jwt: {
      secret: 'test_jwt_secret_key_for_testing_only'
    },
    logging: {
      level: 'error',
      transports: ['console']
    },
    cache: {
      defaultTTL: 1000, // 1 second for testing
      maxSize: 100
    },
    monitoring: {
      enabled: false
    },
    features: {
      analytics: false,
      notifications: false,
      moderation: false,
      payments: false,
      blockchain: false
    }
  }
};

/**
 * Get current environment
 * @returns {string} Current environment
 */
function getCurrentEnvironment() {
  return process.env.NODE_ENV || ENVIRONMENTS.DEVELOPMENT;
}

/**
 * Load configuration for current environment
 * @returns {Object} Merged configuration
 */
function loadConfig() {
  const currentEnv = getCurrentEnvironment();

  if (!Object.values(ENVIRONMENTS).includes(currentEnv)) {
    throw new Error(`Invalid environment: ${currentEnv}`);
  }

  const envConfig = environmentConfigs[currentEnv] || {};
  const config = mergeConfigs(baseConfig, envConfig);

  // Validate required configuration
  validateConfig(config, currentEnv);

  return config;
}

/**
 * Merge configuration objects
 * @param {Object} base - Base configuration
 * @param {Object} override - Override configuration
 * @returns {Object} Merged configuration
 */
function mergeConfigs(base, override) {
  const result = { ...base };

  for (const [key, value] of Object.entries(override)) {
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      result[key] = mergeConfigs(result[key] || {}, value);
    } else {
      result[key] = value;
    }
  }

  return result;
}

/**
 * Validate configuration
 * @param {Object} config - Configuration to validate
 * @param {string} environment - Current environment
 */
function validateConfig(config, environment) {
  const errors = [];

  // Required configurations
  if (!config.jwt.secret) {
    errors.push('JWT_SECRET is required');
  }

  if (!config.database.password && environment !== ENVIRONMENTS.TESTING) {
    errors.push('DB_PASSWORD is required');
  }

  // Environment-specific validations
  if (environment === ENVIRONMENTS.PRODUCTION) {
    if (config.security.bcryptRounds < 12) {
      errors.push('bcryptRounds should be at least 12 in production');
    }

    if (!config.database.ssl) {
      errors.push('SSL should be enabled for database in production');
    }
  }

  if (errors.length > 0) {
    throw new Error(`Configuration validation failed:\n${errors.join('\n')}`);
  }
}

/**
 * Get configuration value by path
 * @param {string} path - Configuration path (e.g., 'database.host')
 * @param {any} defaultValue - Default value if not found
 * @returns {any} Configuration value
 */
function getConfigValue(path, defaultValue = null) {
  const config = loadConfig();
  return getNestedValue(config, path.split('.'), defaultValue);
}

/**
 * Set configuration value by path
 * @param {string} path - Configuration path
 * @param {any} value - Value to set
 */
function setConfigValue(path, value) {
  const config = loadConfig();
  setNestedValue(config, path.split('.'), value);
}

/**
 * Get nested object value
 * @param {Object} obj - Object to search
 * @param {Array} path - Path array
 * @param {any} defaultValue - Default value
 * @returns {any} Value or default
 */
function getNestedValue(obj, path, defaultValue) {
  let current = obj;

  for (const key of path) {
    if (current && typeof current === 'object' && key in current) {
      current = current[key];
    } else {
      return defaultValue;
    }
  }

  return current;
}

/**
 * Set nested object value
 * @param {Object} obj - Object to modify
 * @param {Array} path - Path array
 * @param {any} value - Value to set
 */
function setNestedValue(obj, path, value) {
  let current = obj;

  for (let i = 0; i < path.length - 1; i++) {
    const key = path[i];
    if (!(key in current) || typeof current[key] !== 'object') {
      current[key] = {};
    }
    current = current[key];
  }

  current[path[path.length - 1]] = value;
}

/**
 * Export configuration utilities
 */
module.exports = {
  ENVIRONMENTS,
  getCurrentEnvironment,
  loadConfig,
  getConfigValue,
  setConfigValue,
  validateConfig
};
