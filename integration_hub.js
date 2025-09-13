// TPT Decentralized Social Network - Advanced Integration Hub

const { cacheManager } = require('./cache');
const crypto = require('crypto');

class IntegrationHub {
  constructor(dbConfig) {
    this.db = dbConfig;
    this.integrations = new Map();
    this.webhooks = new Map();
    this.apiKeys = new Map();
    this.rateLimits = new Map();
    this.integrationLogs = new Map();

    this.initializeCoreIntegrations();
  }

  // Initialize core integrations
  initializeCoreIntegrations() {
    // Payment Integrations
    this.addIntegration({
      id: 'stripe',
      name: 'Stripe',
      type: 'payment',
      status: 'active',
      version: '2023-10-16',
      config: {
        apiKey: process.env.STRIPE_SECRET_KEY,
        webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
        supportedCurrencies: ['USD', 'EUR', 'GBP', 'CAD', 'AUD'],
        supportedMethods: ['card', 'bank_account', 'wallet']
      },
      endpoints: {
        createPaymentIntent: '/api/integrations/stripe/payment-intent',
        createSubscription: '/api/integrations/stripe/subscription',
        webhooks: '/api/integrations/stripe/webhooks'
      },
      rateLimits: {
        requests: 100,
        period: 60000 // 1 minute
      }
    });

    // Email Service Integrations
    this.addIntegration({
      id: 'mailgun',
      name: 'Mailgun',
      type: 'email',
      status: 'active',
      version: '3.0',
      config: {
        apiKey: process.env.MAILGUN_API_KEY,
        domain: process.env.MAILGUN_DOMAIN,
        region: 'us',
        templates: {
          welcome: 'welcome_template',
          password_reset: 'password_reset_template',
          notification: 'notification_template'
        }
      },
      endpoints: {
        sendEmail: '/api/integrations/mailgun/send',
        templates: '/api/integrations/mailgun/templates'
      },
      rateLimits: {
        requests: 300,
        period: 60000
      }
    });

    this.addIntegration({
      id: 'sendgrid',
      name: 'SendGrid',
      type: 'email',
      status: 'inactive',
      version: '7.0',
      config: {
        apiKey: process.env.SENDGRID_API_KEY,
        verifiedSender: process.env.SENDGRID_VERIFIED_SENDER
      },
      endpoints: {
        sendEmail: '/api/integrations/sendgrid/send'
      },
      rateLimits: {
        requests: 100,
        period: 60000
      }
    });

    // Storage Integrations
    this.addIntegration({
      id: 'ipfs',
      name: 'IPFS',
      type: 'storage',
      status: 'active',
      version: '0.18.0',
      config: {
        host: process.env.IPFS_HOST || 'localhost',
        port: process.env.IPFS_PORT || 5001,
        protocol: process.env.IPFS_PROTOCOL || 'http',
        gateway: process.env.IPFS_GATEWAY || 'https://ipfs.io/ipfs/',
        pinningService: process.env.IPFS_PINNING_SERVICE
      },
      endpoints: {
        upload: '/api/integrations/ipfs/upload',
        retrieve: '/api/integrations/ipfs/:hash',
        pin: '/api/integrations/ipfs/pin'
      },
      rateLimits: {
        requests: 50,
        period: 60000
      }
    });

    this.addIntegration({
      id: 'aws_s3',
      name: 'AWS S3',
      type: 'storage',
      status: 'inactive',
      version: 'latest',
      config: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        region: process.env.AWS_REGION || 'us-east-1',
        bucket: process.env.AWS_S3_BUCKET,
        cloudfrontUrl: process.env.AWS_CLOUDFRONT_URL
      },
      endpoints: {
        upload: '/api/integrations/s3/upload',
        download: '/api/integrations/s3/download'
      },
      rateLimits: {
        requests: 1000,
        period: 60000
      }
    });

    // Analytics Integrations
    this.addIntegration({
      id: 'google_analytics',
      name: 'Google Analytics 4',
      type: 'analytics',
      status: 'inactive',
      version: '4.0',
      config: {
        measurementId: process.env.GA_MEASUREMENT_ID,
        apiSecret: process.env.GA_API_SECRET,
        trackingEnabled: false
      },
      endpoints: {
        track: '/api/integrations/ga/track',
        report: '/api/integrations/ga/report'
      },
      rateLimits: {
        requests: 60,
        period: 60000
      }
    });

    this.addIntegration({
      id: 'mixpanel',
      name: 'Mixpanel',
      type: 'analytics',
      status: 'inactive',
      version: '2.0',
      config: {
        projectToken: process.env.MIXPANEL_PROJECT_TOKEN,
        apiSecret: process.env.MIXPANEL_API_SECRET
      },
      endpoints: {
        track: '/api/integrations/mixpanel/track',
        profile: '/api/integrations/mixpanel/profile'
      },
      rateLimits: {
        requests: 5000,
        period: 60000
      }
    });

    // Communication Integrations
    this.addIntegration({
      id: 'slack',
      name: 'Slack',
      type: 'communication',
      status: 'inactive',
      version: 'latest',
      config: {
        botToken: process.env.SLACK_BOT_TOKEN,
        signingSecret: process.env.SLACK_SIGNING_SECRET,
        defaultChannel: process.env.SLACK_DEFAULT_CHANNEL
      },
      endpoints: {
        sendMessage: '/api/integrations/slack/message',
        webhooks: '/api/integrations/slack/webhooks'
      },
      rateLimits: {
        requests: 100,
        period: 60000
      }
    });

    this.addIntegration({
      id: 'twilio',
      name: 'Twilio',
      type: 'communication',
      status: 'inactive',
      version: 'latest',
      config: {
        accountSid: process.env.TWILIO_ACCOUNT_SID,
        authToken: process.env.TWILIO_AUTH_TOKEN,
        phoneNumber: process.env.TWILIO_PHONE_NUMBER
      },
      endpoints: {
        sendSMS: '/api/integrations/twilio/sms',
        makeCall: '/api/integrations/twilio/call'
      },
      rateLimits: {
        requests: 30,
        period: 60000
      }
    });

    // Automation Integrations
    this.addIntegration({
      id: 'zapier',
      name: 'Zapier',
      type: 'automation',
      status: 'inactive',
      version: 'latest',
      config: {
        apiKey: process.env.ZAPIER_API_KEY,
        webhookUrl: process.env.ZAPIER_WEBHOOK_URL
      },
      endpoints: {
        trigger: '/api/integrations/zapier/trigger',
        webhooks: '/api/integrations/zapier/webhooks'
      },
      rateLimits: {
        requests: 100,
        period: 60000
      }
    });

    this.addIntegration({
      id: 'ifttt',
      name: 'IFTTT',
      type: 'automation',
      status: 'inactive',
      version: 'latest',
      config: {
        apiKey: process.env.IFTTT_API_KEY,
        eventName: process.env.IFTTT_EVENT_NAME
      },
      endpoints: {
        trigger: '/api/integrations/ifttt/trigger'
      },
      rateLimits: {
        requests: 100,
        period: 3600000 // 1 hour
      }
    });

    // Social Media Integrations
    this.addIntegration({
      id: 'twitter',
      name: 'Twitter API',
      type: 'social',
      status: 'inactive',
      version: '2.0',
      config: {
        apiKey: process.env.TWITTER_API_KEY,
        apiSecret: process.env.TWITTER_API_SECRET,
        accessToken: process.env.TWITTER_ACCESS_TOKEN,
        accessTokenSecret: process.env.TWITTER_ACCESS_TOKEN_SECRET
      },
      endpoints: {
        post: '/api/integrations/twitter/post',
        getTweets: '/api/integrations/twitter/tweets'
      },
      rateLimits: {
        requests: 300,
        period: 900000 // 15 minutes
      }
    });

    this.addIntegration({
      id: 'discord',
      name: 'Discord',
      type: 'communication',
      status: 'inactive',
      version: 'latest',
      config: {
        botToken: process.env.DISCORD_BOT_TOKEN,
        clientId: process.env.DISCORD_CLIENT_ID,
        guildId: process.env.DISCORD_GUILD_ID
      },
      endpoints: {
        sendMessage: '/api/integrations/discord/message',
        webhooks: '/api/integrations/discord/webhooks'
      },
      rateLimits: {
        requests: 50,
        period: 60000
      }
    });
  }

  // Add integration to the hub
  addIntegration(integration) {
    this.integrations.set(integration.id, {
      ...integration,
      createdAt: new Date().toISOString(),
      lastUsed: null,
      errorCount: 0,
      successCount: 0
    });
  }

  // Execute integration action
  async executeIntegration(integrationId, action, data = {}) {
    const integration = this.integrations.get(integrationId);

    if (!integration) {
      throw new Error(`Integration ${integrationId} not found`);
    }

    if (integration.status !== 'active') {
      throw new Error(`Integration ${integrationId} is not active`);
    }

    // Check rate limits
    if (!this.checkRateLimit(integrationId, integration.rateLimits)) {
      throw new Error(`Rate limit exceeded for ${integrationId}`);
    }

    try {
      const result = await this.performIntegrationAction(integration, action, data);

      // Update success metrics
      integration.successCount++;
      integration.lastUsed = new Date().toISOString();

      // Log successful integration
      await this.logIntegrationActivity(integrationId, action, 'success', data, result);

      return result;

    } catch (err) {
      // Update error metrics
      integration.errorCount++;

      // Log failed integration
      await this.logIntegrationActivity(integrationId, action, 'error', data, null, err.message);

      throw err;
    }
  }

  // Perform the actual integration action
  async performIntegrationAction(integration, action, data) {
    switch (integration.type) {
      case 'payment':
        return await this.handlePaymentIntegration(integration, action, data);
      case 'email':
        return await this.handleEmailIntegration(integration, action, data);
      case 'storage':
        return await this.handleStorageIntegration(integration, action, data);
      case 'analytics':
        return await this.handleAnalyticsIntegration(integration, action, data);
      case 'communication':
        return await this.handleCommunicationIntegration(integration, action, data);
      case 'automation':
        return await this.handleAutomationIntegration(integration, action, data);
      case 'social':
        return await this.handleSocialIntegration(integration, action, data);
      default:
        throw new Error(`Unsupported integration type: ${integration.type}`);
    }
  }

  // Payment integration handlers
  async handlePaymentIntegration(integration, action, data) {
    const stripe = require('stripe')(integration.config.apiKey);

    switch (action) {
      case 'create_payment_intent':
        return await stripe.paymentIntents.create({
          amount: data.amount,
          currency: data.currency || 'usd',
          metadata: data.metadata || {}
        });

      case 'create_subscription':
        return await stripe.subscriptions.create({
          customer: data.customerId,
          items: data.items,
          metadata: data.metadata || {}
        });

      case 'retrieve_payment':
        return await stripe.paymentIntents.retrieve(data.paymentIntentId);

      default:
        throw new Error(`Unsupported payment action: ${action}`);
    }
  }

  // Email integration handlers
  async handleEmailIntegration(integration, action, data) {
    if (integration.id === 'mailgun') {
      const mailgun = require('mailgun-js')(integration.config);

      switch (action) {
        case 'send_email':
          return await mailgun.messages().send({
            from: data.from || `TPT Social <noreply@${integration.config.domain}>`,
            to: data.to,
            subject: data.subject,
            text: data.text,
            html: data.html,
            template: data.template,
            'v:custom_data': data.customData || {}
          });

        case 'send_template':
          return await mailgun.messages().send({
            from: data.from || `TPT Social <noreply@${integration.config.domain}>`,
            to: data.to,
            subject: data.subject,
            template: data.templateName,
            'v:custom_data': data.templateData || {}
          });

        default:
          throw new Error(`Unsupported email action: ${action}`);
      }
    }

    throw new Error(`Email integration ${integration.id} not implemented`);
  }

  // Storage integration handlers
  async handleStorageIntegration(integration, action, data) {
    if (integration.id === 'ipfs') {
      const { create } = require('ipfs-http-client');
      const ipfs = create({
        host: integration.config.host,
        port: integration.config.port,
        protocol: integration.config.protocol
      });

      switch (action) {
        case 'upload':
          const result = await ipfs.add({
            path: data.fileName || 'file',
            content: Buffer.from(data.content)
          });
          return {
            hash: result.cid.toString(),
            url: `${integration.config.gateway}${result.cid.toString()}`,
            size: result.size
          };

        case 'retrieve':
          const chunks = [];
          for await (const chunk of ipfs.cat(data.hash)) {
            chunks.push(chunk);
          }
          return Buffer.concat(chunks);

        default:
          throw new Error(`Unsupported storage action: ${action}`);
      }
    }

    throw new Error(`Storage integration ${integration.id} not implemented`);
  }

  // Analytics integration handlers
  async handleAnalyticsIntegration(integration, action, data) {
    // Placeholder for analytics integrations
    console.log(`Analytics integration ${integration.id}: ${action}`, data);
    return { success: true, tracked: true };
  }

  // Communication integration handlers
  async handleCommunicationIntegration(integration, action, data) {
    if (integration.id === 'slack') {
      // Placeholder for Slack integration
      console.log(`Slack integration: ${action}`, data);
      return { success: true, messageId: crypto.randomBytes(8).toString('hex') };
    }

    if (integration.id === 'twilio') {
      // Placeholder for Twilio integration
      console.log(`Twilio integration: ${action}`, data);
      return { success: true, sid: crypto.randomBytes(16).toString('hex') };
    }

    throw new Error(`Communication integration ${integration.id} not implemented`);
  }

  // Automation integration handlers
  async handleAutomationIntegration(integration, action, data) {
    if (integration.id === 'zapier') {
      // Trigger Zapier webhook
      const https = require('https');
      const postData = JSON.stringify(data);

      return new Promise((resolve, reject) => {
        const req = https.request(integration.config.webhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(postData)
          }
        }, (res) => {
          let body = '';
          res.on('data', (chunk) => body += chunk);
          res.on('end', () => {
            try {
              resolve(JSON.parse(body));
            } catch (err) {
              resolve({ success: true });
            }
          });
        });

        req.on('error', reject);
        req.write(postData);
        req.end();
      });
    }

    throw new Error(`Automation integration ${integration.id} not implemented`);
  }

  // Social integration handlers
  async handleSocialIntegration(integration, action, data) {
    // Placeholder for social media integrations
    console.log(`Social integration ${integration.id}: ${action}`, data);
    return { success: true, postId: crypto.randomBytes(8).toString('hex') };
  }

  // Rate limiting
  checkRateLimit(integrationId, limits) {
    const key = `ratelimit:${integrationId}`;
    const now = Date.now();

    if (!this.rateLimits.has(key)) {
      this.rateLimits.set(key, []);
    }

    const requests = this.rateLimits.get(key);

    // Remove old requests outside the time window
    const windowStart = now - limits.period;
    const recentRequests = requests.filter(time => time > windowStart);

    if (recentRequests.length >= limits.requests) {
      return false;
    }

    // Add current request
    recentRequests.push(now);
    this.rateLimits.set(key, recentRequests);

    return true;
  }

  // Webhook management
  async registerWebhook(integrationId, eventType, url, secret = null) {
    const webhookId = crypto.randomBytes(16).toString('hex');

    const webhook = {
      id: webhookId,
      integrationId,
      eventType,
      url,
      secret: secret || crypto.randomBytes(32).toString('hex'),
      createdAt: new Date().toISOString(),
      isActive: true,
      retryCount: 0,
      lastTriggered: null
    };

    if (!this.webhooks.has(integrationId)) {
      this.webhooks.set(integrationId, new Map());
    }

    this.webhooks.get(integrationId).set(eventType, webhook);

    return webhookId;
  }

  async triggerWebhook(integrationId, eventType, data) {
    const integrationWebhooks = this.webhooks.get(integrationId);
    if (!integrationWebhooks) return;

    const webhook = integrationWebhooks.get(eventType);
    if (!webhook || !webhook.isActive) return;

    try {
      const https = require('https');
      const postData = JSON.stringify({
        eventType,
        integrationId,
        timestamp: new Date().toISOString(),
        data
      });

      const signature = crypto
        .createHmac('sha256', webhook.secret)
        .update(postData)
        .digest('hex');

      await new Promise((resolve, reject) => {
        const req = https.request(webhook.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(postData),
            'X-Webhook-Signature': signature,
            'X-Integration-ID': integrationId,
            'X-Event-Type': eventType
          }
        }, (res) => {
          let body = '';
          res.on('data', (chunk) => body += chunk);
          res.on('end', () => {
            webhook.lastTriggered = new Date().toISOString();
            webhook.retryCount = 0;
            resolve();
          });
        });

        req.on('error', reject);
        req.write(postData);
        req.end();
      });

    } catch (err) {
      console.error(`Webhook delivery failed for ${integrationId}:${eventType}:`, err);
      webhook.retryCount++;

      // Deactivate webhook after 5 failed attempts
      if (webhook.retryCount >= 5) {
        webhook.isActive = false;
        console.error(`Webhook deactivated: ${webhook.id}`);
      }
    }
  }

  // API key management
  async generateApiKey(integrationId, permissions = []) {
    const apiKey = crypto.randomBytes(32).toString('hex');
    const keyId = crypto.randomBytes(8).toString('hex');

    const keyData = {
      id: keyId,
      integrationId,
      key: apiKey,
      permissions,
      createdAt: new Date().toISOString(),
      lastUsed: null,
      isActive: true,
      usageCount: 0
    };

    if (!this.apiKeys.has(integrationId)) {
      this.apiKeys.set(integrationId, new Map());
    }

    this.apiKeys.get(integrationId).set(keyId, keyData);

    return {
      keyId,
      apiKey,
      permissions
    };
  }

  validateApiKey(integrationId, apiKey) {
    const integrationKeys = this.apiKeys.get(integrationId);
    if (!integrationKeys) return null;

    for (const [keyId, keyData] of integrationKeys.entries()) {
      if (keyData.key === apiKey && keyData.isActive) {
        // Update usage
        keyData.lastUsed = new Date().toISOString();
        keyData.usageCount++;

        return keyData;
      }
    }

    return null;
  }

  // Integration monitoring and health checks
  async performHealthCheck(integrationId) {
    const integration = this.integrations.get(integrationId);
    if (!integration) {
      return { status: 'not_found' };
    }

    try {
      // Perform basic connectivity test
      await this.testIntegrationConnectivity(integration);

      return {
        status: 'healthy',
        responseTime: Date.now() - Date.now(), // Placeholder
        lastChecked: new Date().toISOString()
      };

    } catch (err) {
      return {
        status: 'unhealthy',
        error: err.message,
        lastChecked: new Date().toISOString()
      };
    }
  }

  async testIntegrationConnectivity(integration) {
    // Basic connectivity tests for different integration types
    switch (integration.type) {
      case 'payment':
        if (integration.id === 'stripe') {
          const stripe = require('stripe')(integration.config.apiKey);
          await stripe.balance.retrieve();
        }
        break;

      case 'email':
        if (integration.id === 'mailgun') {
          const mailgun = require('mailgun-js')(integration.config);
          await mailgun.domains().list();
        }
        break;

      case 'storage':
        if (integration.id === 'ipfs') {
          const { create } = require('ipfs-http-client');
          const ipfs = create({
            host: integration.config.host,
            port: integration.config.port,
            protocol: integration.config.protocol
          });
          await ipfs.id();
        }
        break;

      default:
        // For other integrations, just check if they're configured
        if (!integration.config.apiKey && !integration.config.apiSecret) {
          throw new Error('Integration not properly configured');
        }
    }
  }

  // Integration analytics
  getIntegrationAnalytics(integrationId = null, timeRange = '24h') {
    const analytics = {
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      averageResponseTime: 0,
      integrations: {}
    };

    if (integrationId) {
      const integration = this.integrations.get(integrationId);
      if (integration) {
        analytics.integrations[integrationId] = {
          requests: integration.successCount + integration.errorCount,
          successRate: integration.successCount / (integration.successCount + integration.errorCount) * 100,
          lastUsed: integration.lastUsed,
          errorCount: integration.errorCount
        };
      }
    } else {
      for (const [id, integration] of this.integrations.entries()) {
        analytics.integrations[id] = {
          requests: integration.successCount + integration.errorCount,
          successRate: integration.successCount / (integration.successCount + integration.errorCount) * 100,
          lastUsed: integration.lastUsed,
          errorCount: integration.errorCount
        };

        analytics.totalRequests += integration.successCount + integration.errorCount;
        analytics.successfulRequests += integration.successCount;
        analytics.failedRequests += integration.errorCount;
      }
    }

    if (analytics.totalRequests > 0) {
      analytics.successRate = (analytics.successfulRequests / analytics.totalRequests) * 100;
    }

    return analytics;
  }

  // Log integration activity
  async logIntegrationActivity(integrationId, action, status, inputData, outputData = null, error = null) {
    const logEntry = {
      id: crypto.randomBytes(16).toString('hex'),
      integrationId,
      action,
      status,
      inputData,
      outputData,
      error,
      timestamp: new Date().toISOString(),
      duration: 0 // Could be calculated if we track start/end times
    };

    if (!this.integrationLogs.has(integrationId)) {
      this.integrationLogs.set(integrationId, []);
    }

    const logs = this.integrationLogs.get(integrationId);
    logs.push(logEntry);

    // Keep only last 1000 logs per integration
    if (logs.length > 1000) {
      logs.splice(0, logs.length - 1000);
    }

    // Cache recent logs
    cacheManager.contentCache.setContent(
      `integration_log:${logEntry.id}`,
      logEntry,
      'application/json'
    );

    console.log(`Integration ${integrationId}:${action} - ${status}`);
  }

  // Get integration logs
  getIntegrationLogs(integrationId, limit = 100) {
    if (!this.integrationLogs.has(integrationId)) {
      return [];
    }

    const logs = this.integrationLogs.get(integrationId);
    return logs.slice(-limit);
  }

  // Export integration configuration
  exportIntegrationConfig(integrationId = null) {
    if (integrationId) {
      const integration = this.integrations.get(integrationId);
      return integration ? { [integrationId]: integration } : {};
    }

    const config = {};
    for (const [id, integration] of this.integrations.entries()) {
      config[id] = {
        ...integration,
        config: {
          ...integration.config,
          // Remove sensitive data
          apiKey: integration.config.apiKey ? '[REDACTED]' : undefined,
          apiSecret: integration.config.apiSecret ? '[REDACTED]' : undefined,
          accessToken: integration.config.accessToken ? '[REDACTED]' : undefined,
          secret: integration.config.secret ? '[REDACTED]' : undefined
        }
      };
    }

    return config;
  }

  // Bulk integration operations
  async bulkExecuteIntegrations(integrationIds, action, data = {}) {
    const results = {
      successful: [],
      failed: []
    };

    for (const integrationId of integrationIds) {
      try {
        const result = await this.executeIntegration(integrationId, action, data);
        results.successful.push({ integrationId, result });
      } catch (err) {
        results.failed.push({ integrationId, error: err.message });
      }
    }

    return results;
  }

  // Integration marketplace (for future expansion)
  async getAvailableIntegrations() {
    // This could fetch from a marketplace API
    return [
      {
        id: 'stripe',
        name: 'Stripe',
        type: 'payment',
        description: 'Complete payment processing solution',
        pricing: 'Pay as you go',
        rating: 4.8
      },
      {
        id: 'mailgun',
        name: 'Mailgun',
        type: 'email',
        description: 'Transactional email service',
        pricing: 'Free tier + paid plans',
        rating: 4.6
      },
      {
        id: 'ipfs',
        name: 'IPFS',
        type: 'storage',
        description: 'Decentralized file storage',
        pricing: 'Free',
        rating: 4.7
      }
      // Add more integrations...
    ];
  }

  // Integration recommendations
  getIntegrationRecommendations(userType = 'business') {
    const recommendations = {
      business: [
        { integration: 'stripe', reason: 'Essential for payment processing' },
        { integration: 'mailgun', reason: 'Professional email communication' },
        { integration: 'google_analytics', reason: 'Business intelligence and analytics' },
        { integration: 'slack', reason: 'Team communication and notifications' }
      ],
      developer: [
        { integration: 'ipfs', reason: 'Decentralized storage for your apps' },
        { integration: 'github', reason: 'Version control and collaboration' },
        { integration: 'discord', reason: 'Community building and support' }
      ],
      personal: [
        { integration: 'twitter', reason: 'Social media integration' },
        { integration: 'ifttt', reason: 'Automate your workflow' },
        { integration: 'dropbox', reason: 'Cloud storage integration' }
      ]
    };

    return recommendations[userType] || recommendations.business;
  }
}

module.exports = IntegrationHub;
