const { BusinessService } = require('../business/BusinessService');
const { ErrorFactory, ValidationError } = require('../../utils/errors');

class PaymentIntegrations extends BusinessService {
  constructor() {
    super('PaymentIntegrations');
    this.providers = new Map();
    this.paymentMethods = new Map();
    this.webhooks = new Map();
    this.transactions = new Map();

    this.initializeProviders();
    this.initializePaymentMethods();
  }

  initializeProviders() {
    // Stripe integration
    this.providers.set('stripe', {
      name: 'Stripe',
      enabled: true,
      apiKey: process.env.STRIPE_SECRET_KEY,
      publicKey: process.env.STRIPE_PUBLISHABLE_KEY,
      webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
      supportedCurrencies: ['USD', 'EUR', 'GBP', 'CAD', 'AUD'],
      supportedMethods: ['card', 'apple_pay', 'google_pay'],
      fees: {
        domestic: 0.029, // 2.9% + 30¢
        international: 0.039, // 3.9% + 30¢
        fixed: 0.30
      },
      capabilities: ['one_time', 'recurring', 'refunds', 'disputes']
    });

    // PayPal integration
    this.providers.set('paypal', {
      name: 'PayPal',
      enabled: true,
      clientId: process.env.PAYPAL_CLIENT_ID,
      clientSecret: process.env.PAYPAL_CLIENT_SECRET,
      environment: process.env.NODE_ENV === 'production' ? 'live' : 'sandbox',
      supportedCurrencies: ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY'],
      supportedMethods: ['paypal', 'venmo', 'pay_later'],
      fees: {
        domestic: 0.029, // 2.9% + 30¢
        international: 0.044, // 4.4% + 30¢
        fixed: 0.30
      },
      capabilities: ['one_time', 'recurring', 'refunds', 'disputes']
    });

    // Coinbase Commerce (for crypto payments)
    this.providers.set('coinbase', {
      name: 'Coinbase Commerce',
      enabled: true,
      apiKey: process.env.COINBASE_API_KEY,
      webhookSecret: process.env.COINBASE_WEBHOOK_SECRET,
      supportedCurrencies: ['BTC', 'ETH', 'USDC', 'DAI'],
      supportedMethods: ['crypto'],
      fees: {
        percentage: 0.01, // 1%
        fixed: 0
      },
      capabilities: ['one_time', 'refunds']
    });

    // Bank transfers (ACH, wire)
    this.providers.set('bank', {
      name: 'Bank Transfer',
      enabled: true,
      supportedCurrencies: ['USD', 'EUR', 'GBP'],
      supportedMethods: ['ach', 'wire'],
      fees: {
        ach: 0.50, // $0.50 per transaction
        wire: 10.00 // $10 per wire
      },
      capabilities: ['one_time', 'recurring']
    });
  }

  initializePaymentMethods() {
    this.paymentMethods.set('card', {
      name: 'Credit/Debit Card',
      type: 'card',
      requires3DS: true,
      supportedProviders: ['stripe', 'paypal'],
      fields: ['number', 'expiry', 'cvc', 'holder_name']
    });

    this.paymentMethods.set('paypal', {
      name: 'PayPal',
      type: 'wallet',
      requires3DS: false,
      supportedProviders: ['paypal'],
      fields: ['email']
    });

    this.paymentMethods.set('apple_pay', {
      name: 'Apple Pay',
      type: 'wallet',
      requires3DS: false,
      supportedProviders: ['stripe'],
      fields: []
    });

    this.paymentMethods.set('google_pay', {
      name: 'Google Pay',
      type: 'wallet',
      requires3DS: false,
      supportedProviders: ['stripe'],
      fields: []
    });

    this.paymentMethods.set('crypto', {
      name: 'Cryptocurrency',
      type: 'crypto',
      requires3DS: false,
      supportedProviders: ['coinbase'],
      fields: ['currency', 'wallet_address']
    });

    this.paymentMethods.set('ach', {
      name: 'ACH Bank Transfer',
      type: 'bank',
      requires3DS: false,
      supportedProviders: ['stripe', 'bank'],
      fields: ['account_number', 'routing_number', 'account_holder']
    });
  }

  async createPaymentIntent(amount, currency, customerId, metadata = {}, options = {}) {
    const {
      paymentMethod = 'card',
      provider = this.selectBestProvider(amount, currency, paymentMethod),
      description = 'TPT Social Network Payment',
      capture = true,
      recurring = false
    } = options;

    // Validate inputs
    this.validateBusinessRules({
      amount,
      currency,
      customerId,
      paymentMethod
    }, {
      amount: { required: true, type: 'number', min: 0.01 },
      currency: { required: true, type: 'string', minLength: 3, maxLength: 3 },
      customerId: { required: true, type: 'string' },
      paymentMethod: { required: true, enum: Array.from(this.paymentMethods.keys()) }
    });

    const providerConfig = this.providers.get(provider);
    if (!providerConfig || !providerConfig.enabled) {
      throw new ValidationError(`Payment provider ${provider} is not available`);
    }

    if (!providerConfig.supportedCurrencies.includes(currency.toUpperCase())) {
      throw new ValidationError(`Currency ${currency} not supported by ${provider}`);
    }

    const paymentIntentId = `pi_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const paymentIntent = {
      id: paymentIntentId,
      amount,
      currency: currency.toUpperCase(),
      customerId,
      paymentMethod,
      provider,
      description,
      status: 'pending',
      capture,
      recurring,
      metadata,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // 24 hours
      attempts: 0,
      maxAttempts: 3
    };

    // Create payment intent with provider
    try {
      const providerResponse = await this.createProviderPaymentIntent(paymentIntent, providerConfig);
      paymentIntent.providerIntentId = providerResponse.intentId;
      paymentIntent.clientSecret = providerResponse.clientSecret;
      paymentIntent.status = 'requires_payment_method';

      // Store payment intent
      await this.storePaymentIntent(paymentIntent);

      // Log payment creation
      await this.logBusinessEvent('payment_intent_created', customerId, {
        paymentIntentId,
        amount,
        currency,
        provider,
        paymentMethod
      });

      return {
        id: paymentIntent.id,
        clientSecret: paymentIntent.clientSecret,
        amount: paymentIntent.amount,
        currency: paymentIntent.currency,
        status: paymentIntent.status,
        provider
      };

    } catch (error) {
      console.error('Failed to create payment intent:', error);
      paymentIntent.status = 'failed';
      paymentIntent.error = error.message;
      await this.storePaymentIntent(paymentIntent);

      throw new ValidationError(`Payment intent creation failed: ${error.message}`);
    }
  }

  async confirmPayment(paymentIntentId, paymentMethodData, options = {}) {
    const paymentIntent = await this.getPaymentIntent(paymentIntentId);
    if (!paymentIntent) {
      throw ErrorFactory.notFound('Payment intent', paymentIntentId);
    }

    if (paymentIntent.status !== 'requires_payment_method') {
      throw new ValidationError('Payment intent is not in a confirmable state');
    }

    paymentIntent.attempts++;

    try {
      const providerConfig = this.providers.get(paymentIntent.provider);
      const result = await this.confirmProviderPayment(paymentIntent, paymentMethodData, providerConfig);

      paymentIntent.status = result.status;
      paymentIntent.providerPaymentId = result.paymentId;
      paymentIntent.fee = this.calculateFee(paymentIntent.amount, paymentIntent.currency, paymentIntent.provider);
      paymentIntent.netAmount = paymentIntent.amount - paymentIntent.fee;
      paymentIntent.confirmedAt = new Date().toISOString();

      await this.updatePaymentIntent(paymentIntent);

      // Create transaction record
      await this.createTransaction(paymentIntent);

      // Log successful payment
      await this.logBusinessEvent('payment_confirmed', paymentIntent.customerId, {
        paymentIntentId,
        amount: paymentIntent.amount,
        currency: paymentIntent.currency,
        provider: paymentIntent.provider,
        fee: paymentIntent.fee
      });

      return {
        id: paymentIntent.id,
        status: paymentIntent.status,
        amount: paymentIntent.amount,
        currency: paymentIntent.currency,
        fee: paymentIntent.fee,
        netAmount: paymentIntent.netAmount
      };

    } catch (error) {
      console.error('Payment confirmation failed:', error);

      if (paymentIntent.attempts >= paymentIntent.maxAttempts) {
        paymentIntent.status = 'failed';
        paymentIntent.error = error.message;
      }

      await this.updatePaymentIntent(paymentIntent);

      // Log failed payment
      await this.logBusinessEvent('payment_failed', paymentIntent.customerId, {
        paymentIntentId,
        attempts: paymentIntent.attempts,
        error: error.message
      });

      throw new ValidationError(`Payment confirmation failed: ${error.message}`);
    }
  }

  async processRefund(paymentIntentId, amount = null, reason = 'customer_request') {
    const paymentIntent = await this.getPaymentIntent(paymentIntentId);
    if (!paymentIntent) {
      throw ErrorFactory.notFound('Payment intent', paymentIntentId);
    }

    if (paymentIntent.status !== 'succeeded') {
      throw new ValidationError('Can only refund successful payments');
    }

    const refundAmount = amount || paymentIntent.amount;
    if (refundAmount > paymentIntent.amount) {
      throw new ValidationError('Refund amount cannot exceed payment amount');
    }

    const refundId = `ref_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const refund = {
      id: refundId,
      paymentIntentId,
      amount: refundAmount,
      currency: paymentIntent.currency,
      reason,
      status: 'pending',
      createdAt: new Date().toISOString()
    };

    try {
      const providerConfig = this.providers.get(paymentIntent.provider);
      const result = await this.processProviderRefund(refund, paymentIntent, providerConfig);

      refund.status = 'succeeded';
      refund.providerRefundId = result.refundId;
      refund.processedAt = new Date().toISOString();

      await this.storeRefund(refund);

      // Update payment intent
      paymentIntent.refundedAmount = (paymentIntent.refundedAmount || 0) + refundAmount;
      paymentIntent.status = paymentIntent.refundedAmount >= paymentIntent.amount ? 'refunded' : 'partially_refunded';
      await this.updatePaymentIntent(paymentIntent);

      // Log refund
      await this.logBusinessEvent('payment_refunded', paymentIntent.customerId, {
        refundId,
        paymentIntentId,
        amount: refundAmount,
        reason
      });

      return refund;

    } catch (error) {
      console.error('Refund processing failed:', error);
      refund.status = 'failed';
      refund.error = error.message;
      await this.storeRefund(refund);

      throw new ValidationError(`Refund processing failed: ${error.message}`);
    }
  }

  async createSubscription(customerId, priceId, metadata = {}, options = {}) {
    const {
      provider = 'stripe',
      trialDays = 0,
      cancelAtPeriodEnd = false
    } = options;

    const providerConfig = this.providers.get(provider);
    if (!providerConfig || !providerConfig.capabilities.includes('recurring')) {
      throw new ValidationError(`Provider ${provider} does not support subscriptions`);
    }

    const subscriptionId = `sub_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const subscription = {
      id: subscriptionId,
      customerId,
      provider,
      priceId,
      status: 'incomplete',
      trialDays,
      cancelAtPeriodEnd,
      metadata,
      createdAt: new Date().toISOString(),
      currentPeriodStart: null,
      currentPeriodEnd: null
    };

    try {
      const result = await this.createProviderSubscription(subscription, providerConfig);

      subscription.providerSubscriptionId = result.subscriptionId;
      subscription.status = result.status;
      subscription.currentPeriodStart = result.currentPeriodStart;
      subscription.currentPeriodEnd = result.currentPeriodEnd;

      await this.storeSubscription(subscription);

      // Log subscription creation
      await this.logBusinessEvent('subscription_created', customerId, {
        subscriptionId,
        priceId,
        provider
      });

      return subscription;

    } catch (error) {
      console.error('Subscription creation failed:', error);
      subscription.status = 'failed';
      subscription.error = error.message;
      await this.storeSubscription(subscription);

      throw new ValidationError(`Subscription creation failed: ${error.message}`);
    }
  }

  async cancelSubscription(subscriptionId, cancelAtPeriodEnd = true) {
    const subscription = await this.getSubscription(subscriptionId);
    if (!subscription) {
      throw ErrorFactory.notFound('Subscription', subscriptionId);
    }

    try {
      const providerConfig = this.providers.get(subscription.provider);

      if (cancelAtPeriodEnd) {
        subscription.cancelAtPeriodEnd = true;
        subscription.status = 'active';
      } else {
        await this.cancelProviderSubscription(subscription, providerConfig);
        subscription.status = 'canceled';
        subscription.canceledAt = new Date().toISOString();
      }

      await this.updateSubscription(subscription);

      // Log cancellation
      await this.logBusinessEvent('subscription_canceled', subscription.customerId, {
        subscriptionId,
        cancelAtPeriodEnd
      });

      return subscription;

    } catch (error) {
      console.error('Subscription cancellation failed:', error);
      throw new ValidationError(`Subscription cancellation failed: ${error.message}`);
    }
  }

  async handleWebhook(provider, eventType, eventData) {
    const providerConfig = this.providers.get(provider);
    if (!providerConfig) {
      throw new ValidationError(`Unknown payment provider: ${provider}`);
    }

    // Verify webhook signature
    await this.verifyWebhookSignature(provider, eventData, providerConfig);

    // Process webhook event
    switch (eventType) {
      case 'payment_intent.succeeded':
        await this.handlePaymentSuccess(eventData);
        break;
      case 'payment_intent.payment_failed':
        await this.handlePaymentFailure(eventData);
        break;
      case 'charge.dispute.created':
        await this.handleDisputeCreated(eventData);
        break;
      case 'customer.subscription.updated':
        await this.handleSubscriptionUpdated(eventData);
        break;
      case 'customer.subscription.deleted':
        await this.handleSubscriptionDeleted(eventData);
        break;
      default:
        console.log(`Unhandled webhook event: ${eventType}`);
    }

    // Log webhook processing
    await this.logBusinessEvent('webhook_processed', null, {
      provider,
      eventType,
      eventId: eventData.id
    });

    return { processed: true };
  }

  async getPaymentStats(timeRange = '30d') {
    const cacheKey = `payment_stats:${timeRange}`;
    const cached = this.cache.get(cacheKey);

    if (cached) return cached;

    const query = `
      SELECT
        COUNT(*) as total_payments,
        SUM(amount) as total_volume,
        AVG(amount) as avg_payment,
        SUM(fee) as total_fees,
        COUNT(CASE WHEN status = 'succeeded' THEN 1 END) as successful_payments,
        COUNT(CASE WHEN status = 'failed' THEN 1 END) as failed_payments
      FROM payment_intents
      WHERE created_at >= NOW() - INTERVAL '${this.formatTimeRange(timeRange)}'
        AND status IN ('succeeded', 'failed')
    `;

    const result = await this.db.query(query);
    const stats = result.rows[0];

    const formattedStats = {
      totalPayments: parseInt(stats.total_payments) || 0,
      totalVolume: parseFloat(stats.total_volume) || 0,
      avgPayment: parseFloat(stats.avg_payment) || 0,
      totalFees: parseFloat(stats.total_fees) || 0,
      successfulPayments: parseInt(stats.successful_payments) || 0,
      failedPayments: parseInt(stats.failed_payments) || 0,
      successRate: stats.total_payments > 0 ?
        (stats.successful_payments / stats.total_payments) * 100 : 0,
      timeRange
    };

    this.cache.set(cacheKey, formattedStats, 600000); // 10 minutes
    return formattedStats;
  }

  // Provider-specific implementations
  async createProviderPaymentIntent(paymentIntent, providerConfig) {
    switch (paymentIntent.provider) {
      case 'stripe':
        return await this.createStripePaymentIntent(paymentIntent, providerConfig);
      case 'paypal':
        return await this.createPayPalPaymentIntent(paymentIntent, providerConfig);
      case 'coinbase':
        return await this.createCoinbasePaymentIntent(paymentIntent, providerConfig);
      default:
        throw new Error(`Unsupported provider: ${paymentIntent.provider}`);
    }
  }

  async createStripePaymentIntent(paymentIntent, config) {
    // Implementation would use Stripe SDK
    return {
      intentId: `stripe_pi_${Date.now()}`,
      clientSecret: `sk_test_${Math.random().toString(36).substr(2, 9)}`
    };
  }

  async createPayPalPaymentIntent(paymentIntent, config) {
    // Implementation would use PayPal SDK
    return {
      intentId: `paypal_${Date.now()}`,
      clientSecret: `paypal_secret_${Math.random().toString(36).substr(2, 9)}`
    };
  }

  async createCoinbasePaymentIntent(paymentIntent, config) {
    // Implementation would use Coinbase Commerce API
    return {
      intentId: `coinbase_${Date.now()}`,
      clientSecret: `coinbase_secret_${Math.random().toString(36).substr(2, 9)}`
    };
  }

  selectBestProvider(amount, currency, paymentMethod) {
    // Select provider based on cost, reliability, and capabilities
    const methodConfig = this.paymentMethods.get(paymentMethod);
    const availableProviders = methodConfig.supportedProviders.filter(p =>
      this.providers.get(p).enabled &&
      this.providers.get(p).supportedCurrencies.includes(currency.toUpperCase())
    );

    if (availableProviders.length === 0) {
      throw new ValidationError(`No available providers for ${paymentMethod} in ${currency}`);
    }

    // Simple selection logic - prefer Stripe for cards, PayPal for PayPal, etc.
    if (paymentMethod === 'card' && availableProviders.includes('stripe')) {
      return 'stripe';
    }
    if (paymentMethod === 'paypal' && availableProviders.includes('paypal')) {
      return 'paypal';
    }
    if (paymentMethod === 'crypto' && availableProviders.includes('coinbase')) {
      return 'coinbase';
    }

    return availableProviders[0];
  }

  calculateFee(amount, currency, provider) {
    const providerConfig = this.providers.get(provider);
    const fees = providerConfig.fees;

    // Simple fee calculation - in reality this would be more complex
    const percentage = fees.domestic || fees.percentage || 0;
    const fixed = fees.fixed || 0;

    return (amount * percentage) + fixed;
  }

  // Database operations
  async storePaymentIntent(paymentIntent) {
    const query = `
      INSERT INTO payment_intents (
        id, amount, currency, customer_id, payment_method, provider,
        description, status, capture, recurring, metadata, created_at,
        expires_at, attempts, max_attempts, provider_intent_id, client_secret
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
    `;

    const values = [
      paymentIntent.id,
      paymentIntent.amount,
      paymentIntent.currency,
      paymentIntent.customerId,
      paymentIntent.paymentMethod,
      paymentIntent.provider,
      paymentIntent.description,
      paymentIntent.status,
      paymentIntent.capture,
      paymentIntent.recurring,
      JSON.stringify(paymentIntent.metadata),
      paymentIntent.createdAt,
      paymentIntent.expiresAt,
      paymentIntent.attempts,
      paymentIntent.maxAttempts,
      paymentIntent.providerIntentId,
      paymentIntent.clientSecret
    ];

    await this.db.query(query, values);
  }

  async getPaymentIntent(paymentIntentId) {
    const query = 'SELECT * FROM payment_intents WHERE id = $1';
    const result = await this.db.query(query, [paymentIntentId]);

    if (result.rows.length === 0) return null;

    return this.deserializePaymentIntent(result.rows[0]);
  }

  deserializePaymentIntent(row) {
    return {
      ...row,
      metadata: JSON.parse(row.metadata || '{}')
    };
  }

  async updatePaymentIntent(paymentIntent) {
    const query = `
      UPDATE payment_intents SET
        status = $1, attempts = $2, provider_payment_id = $3, fee = $4,
        net_amount = $5, confirmed_at = $6, refunded_amount = $7, error = $8
      WHERE id = $9
    `;

    const values = [
      paymentIntent.status,
      paymentIntent.attempts,
      paymentIntent.providerPaymentId,
      paymentIntent.fee,
      paymentIntent.netAmount,
      paymentIntent.confirmedAt,
      paymentIntent.refundedAmount,
      paymentIntent.error,
      paymentIntent.id
    ];

    await this.db.query(query, values);
  }

  async createTransaction(paymentIntent) {
    const transaction = {
      id: `txn_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      paymentIntentId: paymentIntent.id,
      customerId: paymentIntent.customerId,
      amount: paymentIntent.amount,
      currency: paymentIntent.currency,
      fee: paymentIntent.fee,
      netAmount: paymentIntent.netAmount,
      provider: paymentIntent.provider,
      type: paymentIntent.recurring ? 'subscription' : 'one_time',
      status: 'completed',
      createdAt: new Date().toISOString()
    };

    const query = `
      INSERT INTO transactions (
        id, payment_intent_id, customer_id, amount, currency, fee,
        net_amount, provider, type, status, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
    `;

    await this.db.query(query, [
      transaction.id,
      transaction.paymentIntentId,
      transaction.customerId,
      transaction.amount,
      transaction.currency,
      transaction.fee,
      transaction.netAmount,
      transaction.provider,
      transaction.type,
      transaction.status,
      transaction.createdAt
    ]);

    return transaction;
  }

  async getCapabilities() {
    return [
      ...super.getCapabilities(),
      'payment_processing',
      'subscription_management',
      'multi_provider_support',
      'webhook_handling',
      'refund_processing'
    ];
  }

  async calculateBusinessMetric(metricName, timeRange) {
    switch (metricName) {
      case 'payment_volume':
        const stats = await this.getPaymentStats(timeRange);
        return {
          value: stats.totalVolume,
          unit: 'currency',
          description: 'Total payment volume processed'
        };

      case 'payment_success_rate':
        const successStats = await this.getPaymentStats(timeRange);
        return {
          value: successStats.successRate,
          unit: 'percentage',
          description: 'Payment success rate'
        };

      default:
        return super.calculateBusinessMetric(metricName, timeRange);
    }
  }

  // Placeholder methods for provider implementations
  async confirmProviderPayment(paymentIntent, paymentMethodData, providerConfig) {
    // Implementation would confirm payment with provider
    return {
      status: 'succeeded',
      paymentId: `payment_${Date.now()}`
    };
  }

  async processProviderRefund(refund, paymentIntent, providerConfig) {
    // Implementation would process refund with provider
    return {
      refundId: `refund_${Date.now()}`
    };
  }

  async createProviderSubscription(subscription, providerConfig) {
    // Implementation would create subscription with provider
    return {
      subscriptionId: `sub_${Date.now()}`,
      status: 'active',
      currentPeriodStart: new Date().toISOString(),
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
    };
  }

  async cancelProviderSubscription(subscription, providerConfig) {
    // Implementation would cancel subscription with provider
    return { canceled: true };
  }

  async verifyWebhookSignature(provider, eventData, providerConfig) {
    // Implementation would verify webhook signature
    return true;
  }

  async handlePaymentSuccess(eventData) {
    // Implementation would handle successful payment webhook
    console.log('Payment succeeded:', eventData.id);
  }

  async handlePaymentFailure(eventData) {
    // Implementation would handle failed payment webhook
    console.log('Payment failed:', eventData.id);
  }

  async handleDisputeCreated(eventData) {
    // Implementation would handle dispute webhook
    console.log('Dispute created:', eventData.id);
  }

  async handleSubscriptionUpdated(eventData) {
    // Implementation would handle subscription update webhook
    console.log('Subscription updated:', eventData.id);
  }

  async handleSubscriptionDeleted(eventData) {
    // Implementation would handle subscription deletion webhook
    console.log('Subscription deleted:', eventData.id);
  }

  async storeRefund(refund) {
    // Implementation would store refund in database
    console.log('Storing refund:', refund.id);
  }

  async storeSubscription(subscription) {
    // Implementation would store subscription in database
    console.log('Storing subscription:', subscription.id);
  }

  async updateSubscription(subscription) {
    // Implementation would update subscription in database
    console.log('Updating subscription:', subscription.id);
  }

  async getSubscription(subscriptionId) {
    // Implementation would get subscription from database
    console.log('Getting subscription:', subscriptionId);
    return null;
  }
}

module.exports = PaymentIntegrations;
