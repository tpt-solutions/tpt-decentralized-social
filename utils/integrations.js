/**
 * Integration Utilities
 * Provides comprehensive external API integration and webhook management
 */

/**
 * Integration types
 */
const INTEGRATION_TYPES = {
  PAYMENT: 'payment',
  EMAIL: 'email',
  SOCIAL: 'social',
  ANALYTICS: 'analytics',
  STORAGE: 'storage',
  AI: 'ai',
  WEBHOOK: 'webhook',
  CUSTOM: 'custom'
};

/**
 * Integration statuses
 */
const INTEGRATION_STATUSES = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  ERROR: 'error',
  MAINTENANCE: 'maintenance'
};

/**
 * HTTP methods
 */
const HTTP_METHODS = {
  GET: 'GET',
  POST: 'POST',
  PUT: 'PUT',
  DELETE: 'DELETE',
  PATCH: 'PATCH'
};

/**
 * Integration providers
 */
const PROVIDERS = {
  PAYMENT: {
    STRIPE: 'stripe',
    PAYPAL: 'paypal',
    COINBASE: 'coinbase',
    BRAINTREE: 'braintree'
  },
  EMAIL: {
    SENDGRID: 'sendgrid',
    MAILGUN: 'mailgun',
    SES: 'ses',
    POSTMARK: 'postmark'
  },
  SOCIAL: {
    TWITTER: 'twitter',
    FACEBOOK: 'facebook',
    LINKEDIN: 'linkedin',
    INSTAGRAM: 'instagram'
  },
  ANALYTICS: {
    GOOGLE_ANALYTICS: 'google_analytics',
    MIXPANEL: 'mixpanel',
    AMPLITUDE: 'amplitude',
    SEGMENT: 'segment'
  },
  STORAGE: {
    AWS_S3: 'aws_s3',
    GOOGLE_CLOUD: 'google_cloud',
    AZURE: 'azure',
    IPFS: 'ipfs'
  },
  AI: {
    OPENAI: 'openai',
    ANTHROPIC: 'anthropic',
    GOOGLE_AI: 'google_ai',
    HUGGING_FACE: 'hugging_face'
  }
};

/**
 * Integration registry (in-memory - in production use database)
 */
class IntegrationRegistry {
  constructor() {
    this.integrations = new Map();
    this.webhooks = new Map();
  }

  /**
   * Register an integration
   * @param {Object} integration - Integration configuration
   */
  register(integration) {
    const { id, type, provider, config } = integration;

    if (!id || !type || !provider) {
      throw new Error('Integration must have id, type, and provider');
    }

    this.integrations.set(id, {
      ...integration,
      status: INTEGRATION_STATUSES.ACTIVE,
      registeredAt: new Date().toISOString(),
      lastUsed: null,
      errorCount: 0
    });
  }

  /**
   * Get integration by ID
   * @param {string} id - Integration ID
   * @returns {Object} Integration configuration
   */
  get(id) {
    return this.integrations.get(id);
  }

  /**
   * Update integration status
   * @param {string} id - Integration ID
   * @param {string} status - New status
   * @param {string} error - Error message (optional)
   */
  updateStatus(id, status, error = null) {
    const integration = this.integrations.get(id);
    if (integration) {
      integration.status = status;
      integration.lastUpdated = new Date().toISOString();

      if (error) {
        integration.lastError = error;
        integration.errorCount++;
      }
    }
  }

  /**
   * Get all integrations by type
   * @param {string} type - Integration type
   * @returns {Array} Integrations of specified type
   */
  getByType(type) {
    return Array.from(this.integrations.values())
      .filter(integration => integration.type === type);
  }

  /**
   * Register webhook endpoint
   * @param {Object} webhook - Webhook configuration
   */
  registerWebhook(webhook) {
    const { id, url, events, secret } = webhook;

    this.webhooks.set(id, {
      ...webhook,
      registeredAt: new Date().toISOString(),
      lastTriggered: null,
      triggerCount: 0
    });
  }

  /**
   * Get webhook by ID
   * @param {string} id - Webhook ID
   * @returns {Object} Webhook configuration
   */
  getWebhook(id) {
    return this.webhooks.get(id);
  }

  /**
   * Get all webhooks
   * @returns {Array} All webhooks
   */
  getAllWebhooks() {
    return Array.from(this.webhooks.values());
  }
}

const registry = new IntegrationRegistry();

/**
 * HTTP client for API integrations
 * @param {Object} config - HTTP client configuration
 * @returns {Object} HTTP client instance
 */
function createHttpClient(config = {}) {
  const {
    baseURL = '',
    timeout = 30000,
    headers = {},
    retries = 3,
    retryDelay = 1000
  } = config;

  /**
   * Make HTTP request
   * @param {string} method - HTTP method
   * @param {string} url - Request URL
   * @param {Object} options - Request options
   * @returns {Promise<Object>} Response data
   */
  async function request(method, url, options = {}) {
    const {
      data,
      params,
      headers: requestHeaders = {},
      timeout: requestTimeout = timeout
    } = options;

    // Build full URL
    const fullUrl = baseURL ? `${baseURL}${url}` : url;

    // Add query parameters
    const finalUrl = params ? addQueryParams(fullUrl, params) : fullUrl;

    // Merge headers
    const allHeaders = { ...headers, ...requestHeaders };

    // Add content-type for JSON data
    if (data && !allHeaders['Content-Type']) {
      allHeaders['Content-Type'] = 'application/json';
    }

    const requestOptions = {
      method,
      headers: allHeaders,
      timeout: requestTimeout
    };

    // Add body for non-GET requests
    if (data && method !== HTTP_METHODS.GET) {
      requestOptions.body = typeof data === 'string' ? data : JSON.stringify(data);
    }

    let lastError;

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const response = await fetch(finalUrl, requestOptions);

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const contentType = response.headers.get('content-type');
        let responseData;

        if (contentType && contentType.includes('application/json')) {
          responseData = await response.json();
        } else {
          responseData = await response.text();
        }

        return {
          data: responseData,
          status: response.status,
          headers: Object.fromEntries(response.headers.entries()),
          url: finalUrl
        };

      } catch (error) {
        lastError = error;

        if (attempt < retries) {
          await new Promise(resolve => setTimeout(resolve, retryDelay * Math.pow(2, attempt)));
        }
      }
    }

    throw lastError;
  }

  return {
    get: (url, options) => request(HTTP_METHODS.GET, url, options),
    post: (url, data, options) => request(HTTP_METHODS.POST, url, { ...options, data }),
    put: (url, data, options) => request(HTTP_METHODS.PUT, url, { ...options, data }),
    delete: (url, options) => request(HTTP_METHODS.DELETE, url, options),
    patch: (url, data, options) => request(HTTP_METHODS.PATCH, url, { ...options, data }),
    request
  };
}

/**
 * Add query parameters to URL
 * @param {string} url - Base URL
 * @param {Object} params - Query parameters
 * @returns {string} URL with query parameters
 */
function addQueryParams(url, params) {
  const urlObj = new URL(url);

  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined) {
      urlObj.searchParams.append(key, String(value));
    }
  }

  return urlObj.toString();
}

/**
 * Create payment integration
 * @param {string} provider - Payment provider
 * @param {Object} config - Provider configuration
 * @returns {Object} Payment integration instance
 */
function createPaymentIntegration(provider, config) {
  const client = createHttpClient({
    baseURL: getProviderBaseURL(provider),
    headers: {
      'Authorization': `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json'
    }
  });

  return {
    provider,
    config,

    /**
     * Create payment intent
     * @param {Object} paymentData - Payment data
     * @returns {Promise<Object>} Payment intent
     */
    async createPaymentIntent(paymentData) {
      const endpoint = getPaymentEndpoint(provider, 'create_intent');
      return await client.post(endpoint, paymentData);
    },

    /**
     * Process payment
     * @param {string} paymentIntentId - Payment intent ID
     * @returns {Promise<Object>} Payment result
     */
    async processPayment(paymentIntentId) {
      const endpoint = getPaymentEndpoint(provider, 'process');
      return await client.post(endpoint, { paymentIntentId });
    },

    /**
     * Refund payment
     * @param {string} paymentId - Payment ID
     * @param {number} amount - Refund amount
     * @returns {Promise<Object>} Refund result
     */
    async refundPayment(paymentId, amount) {
      const endpoint = getPaymentEndpoint(provider, 'refund');
      return await client.post(endpoint, { paymentId, amount });
    },

    /**
     * Get payment status
     * @param {string} paymentId - Payment ID
     * @returns {Promise<Object>} Payment status
     */
    async getPaymentStatus(paymentId) {
      const endpoint = getPaymentEndpoint(provider, 'status', paymentId);
      return await client.get(endpoint);
    }
  };
}

/**
 * Create email integration
 * @param {string} provider - Email provider
 * @param {Object} config - Provider configuration
 * @returns {Object} Email integration instance
 */
function createEmailIntegration(provider, config) {
  const client = createHttpClient({
    baseURL: getProviderBaseURL(provider),
    headers: getAuthHeaders(provider, config)
  });

  return {
    provider,
    config,

    /**
     * Send email
     * @param {Object} emailData - Email data
     * @returns {Promise<Object>} Send result
     */
    async sendEmail(emailData) {
      const endpoint = getEmailEndpoint(provider, 'send');
      return await client.post(endpoint, emailData);
    },

    /**
     * Send bulk emails
     * @param {Array} emails - Array of email data
     * @returns {Promise<Object>} Bulk send result
     */
    async sendBulkEmails(emails) {
      const endpoint = getEmailEndpoint(provider, 'send_bulk');
      return await client.post(endpoint, { emails });
    },

    /**
     * Get email status
     * @param {string} messageId - Message ID
     * @returns {Promise<Object>} Email status
     */
    async getEmailStatus(messageId) {
      const endpoint = getEmailEndpoint(provider, 'status', messageId);
      return await client.get(endpoint);
    }
  };
}

/**
 * Create analytics integration
 * @param {string} provider - Analytics provider
 * @param {Object} config - Provider configuration
 * @returns {Object} Analytics integration instance
 */
function createAnalyticsIntegration(provider, config) {
  const client = createHttpClient({
    baseURL: getProviderBaseURL(provider),
    headers: getAuthHeaders(provider, config)
  });

  return {
    provider,
    config,

    /**
     * Track event
     * @param {Object} eventData - Event data
     * @returns {Promise<Object>} Track result
     */
    async trackEvent(eventData) {
      const endpoint = getAnalyticsEndpoint(provider, 'track');
      return await client.post(endpoint, eventData);
    },

    /**
     * Track page view
     * @param {Object} pageData - Page view data
     * @returns {Promise<Object>} Track result
     */
    async trackPageView(pageData) {
      const endpoint = getAnalyticsEndpoint(provider, 'page');
      return await client.post(endpoint, pageData);
    },

    /**
     * Identify user
     * @param {Object} userData - User identification data
     * @returns {Promise<Object>} Identify result
     */
    async identifyUser(userData) {
      const endpoint = getAnalyticsEndpoint(provider, 'identify');
      return await client.post(endpoint, userData);
    }
  };
}

/**
 * Create webhook handler
 * @param {Object} config - Webhook configuration
 * @returns {Object} Webhook handler instance
 */
function createWebhookHandler(config) {
  const {
    secret,
    events = [],
    retryPolicy = { maxRetries: 3, backoffMs: 1000 }
  } = config;

  return {
    config,

    /**
     * Verify webhook signature
     * @param {string} signature - Webhook signature
     * @param {string} body - Request body
     * @returns {boolean} Signature validity
     */
    verifySignature(signature, body) {
      if (!secret) return true; // Skip verification if no secret

      const crypto = require('crypto');
      const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(body)
        .digest('hex');

      return crypto.timingSafeEqual(
        Buffer.from(signature),
        Buffer.from(expectedSignature)
      );
    },

    /**
     * Process webhook event
     * @param {Object} event - Webhook event
     * @returns {Promise<Object>} Processing result
     */
    async processEvent(event) {
      const { type, data } = event;

      // Check if event type is supported
      if (events.length > 0 && !events.includes(type)) {
        throw new Error(`Unsupported event type: ${type}`);
      }

      // Process event based on type
      switch (type) {
        case 'payment.succeeded':
          return await this.handlePaymentSucceeded(data);
        case 'payment.failed':
          return await this.handlePaymentFailed(data);
        case 'user.created':
          return await this.handleUserCreated(data);
        case 'user.updated':
          return await this.handleUserUpdated(data);
        default:
          return { processed: true, message: `Event ${type} received` };
      }
    },

    /**
     * Handle payment succeeded event
     * @param {Object} data - Event data
     */
    async handlePaymentSucceeded(data) {
      console.log('Payment succeeded:', data);
      // Update subscription status, send notifications, etc.
      return { processed: true, action: 'subscription_activated' };
    },

    /**
     * Handle payment failed event
     * @param {Object} data - Event data
     */
    async handlePaymentFailed(data) {
      console.log('Payment failed:', data);
      // Send failure notifications, update payment status, etc.
      return { processed: true, action: 'payment_failed_notification' };
    },

    /**
     * Handle user created event
     * @param {Object} data - Event data
     */
    async handleUserCreated(data) {
      console.log('User created:', data);
      // Send welcome email, create profile, etc.
      return { processed: true, action: 'welcome_sequence' };
    },

    /**
     * Handle user updated event
     * @param {Object} data - Event data
     */
    async handleUserUpdated(data) {
      console.log('User updated:', data);
      // Update user data, sync with external systems, etc.
      return { processed: true, action: 'user_sync' };
    }
  };
}

/**
 * Get provider base URL
 * @param {string} provider - Provider name
 * @returns {string} Base URL
 */
function getProviderBaseURL(provider) {
  const urls = {
    [PROVIDERS.PAYMENT.STRIPE]: 'https://api.stripe.com/v1',
    [PROVIDERS.PAYMENT.PAYPAL]: 'https://api.paypal.com/v1',
    [PROVIDERS.EMAIL.SENDGRID]: 'https://api.sendgrid.com/v3',
    [PROVIDERS.EMAIL.MAILGUN]: 'https://api.mailgun.net/v3',
    [PROVIDERS.ANALYTICS.MIXPANEL]: 'https://api.mixpanel.com',
    [PROVIDERS.AI.OPENAI]: 'https://api.openai.com/v1'
  };

  return urls[provider] || '';
}

/**
 * Get authentication headers for provider
 * @param {string} provider - Provider name
 * @param {Object} config - Configuration
 * @returns {Object} Headers object
 */
function getAuthHeaders(provider, config) {
  const { apiKey, apiSecret } = config;

  switch (provider) {
    case PROVIDERS.PAYMENT.STRIPE:
    case PROVIDERS.EMAIL.SENDGRID:
      return { 'Authorization': `Bearer ${apiKey}` };

    case PROVIDERS.EMAIL.MAILGUN:
      return {
        'Authorization': `Basic ${Buffer.from(`api:${apiKey}`).toString('base64')}`
      };

    default:
      return {};
  }
}

/**
 * Get payment endpoint
 * @param {string} provider - Provider name
 * @param {string} action - Action type
 * @param {string} id - Resource ID (optional)
 * @returns {string} Endpoint URL
 */
function getPaymentEndpoint(provider, action, id = null) {
  const endpoints = {
    [PROVIDERS.PAYMENT.STRIPE]: {
      create_intent: '/payment_intents',
      process: '/payment_intents/process',
      refund: '/refunds',
      status: `/payment_intents/${id}`
    }
  };

  return endpoints[provider]?.[action] || '';
}

/**
 * Get email endpoint
 * @param {string} provider - Provider name
 * @param {string} action - Action type
 * @param {string} id - Resource ID (optional)
 * @returns {string} Endpoint URL
 */
function getEmailEndpoint(provider, action, id = null) {
  const endpoints = {
    [PROVIDERS.EMAIL.SENDGRID]: {
      send: '/mail/send',
      send_bulk: '/mail/batch',
      status: `/messages/${id}`
    }
  };

  return endpoints[provider]?.[action] || '';
}

/**
 * Get analytics endpoint
 * @param {string} provider - Provider name
 * @param {string} action - Action type
 * @returns {string} Endpoint URL
 */
function getAnalyticsEndpoint(provider, action) {
  const endpoints = {
    [PROVIDERS.ANALYTICS.MIXPANEL]: {
      track: '/track',
      page: '/track',
      identify: '/engage'
    }
  };

  return endpoints[provider]?.[action] || '';
}

/**
 * Test integration connectivity
 * @param {string} integrationId - Integration ID
 * @returns {Promise<Object>} Test result
 */
async function testIntegration(integrationId) {
  const integration = registry.get(integrationId);

  if (!integration) {
    throw new Error(`Integration not found: ${integrationId}`);
  }

  try {
    // Perform a basic connectivity test
    const client = createHttpClient({
      baseURL: getProviderBaseURL(integration.provider),
      headers: getAuthHeaders(integration.provider, integration.config)
    });

    // Test with a simple endpoint
    const testEndpoint = getTestEndpoint(integration.provider);
    if (testEndpoint) {
      await client.get(testEndpoint);
    }

    registry.updateStatus(integrationId, INTEGRATION_STATUSES.ACTIVE);
    return { success: true, message: 'Integration test successful' };

  } catch (error) {
    registry.updateStatus(integrationId, INTEGRATION_STATUSES.ERROR, error.message);
    return { success: false, error: error.message };
  }
}

/**
 * Get test endpoint for provider
 * @param {string} provider - Provider name
 * @returns {string} Test endpoint
 */
function getTestEndpoint(provider) {
  const endpoints = {
    [PROVIDERS.PAYMENT.STRIPE]: '/balance',
    [PROVIDERS.EMAIL.SENDGRID]: '/user/profile',
    [PROVIDERS.ANALYTICS.MIXPANEL]: '/track'
  };

  return endpoints[provider];
}

/**
 * Create integration from configuration
 * @param {Object} config - Integration configuration
 * @returns {Object} Integration instance
 */
function createIntegration(config) {
  const { type, provider, ...integrationConfig } = config;

  switch (type) {
    case INTEGRATION_TYPES.PAYMENT:
      return createPaymentIntegration(provider, integrationConfig);
    case INTEGRATION_TYPES.EMAIL:
      return createEmailIntegration(provider, integrationConfig);
    case INTEGRATION_TYPES.ANALYTICS:
      return createAnalyticsIntegration(provider, integrationConfig);
    default:
      throw new Error(`Unsupported integration type: ${type}`);
  }
}

/**
 * Register integration
 * @param {Object} integration - Integration configuration
 */
function registerIntegration(integration) {
  registry.register(integration);
}

/**
 * Get integration
 * @param {string} id - Integration ID
 * @returns {Object} Integration instance
 */
function getIntegration(id) {
  const config = registry.get(id);
  if (!config) return null;

  return createIntegration(config);
}

module.exports = {
  INTEGRATION_TYPES,
  INTEGRATION_STATUSES,
  PROVIDERS,
  createHttpClient,
  createPaymentIntegration,
  createEmailIntegration,
  createAnalyticsIntegration,
  createWebhookHandler,
  createIntegration,
  registerIntegration,
  getIntegration,
  testIntegration,
  registry
};
