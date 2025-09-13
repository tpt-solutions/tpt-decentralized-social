const { db } = require('../config/database');
const { cacheManager } = require('../cache');
const { ErrorFactory, ValidationError, NotFoundError } = require('../utils/errors');

class Subscription {
  constructor(data = {}) {
    this.id = data.id || null;
    this.userId = data.user_id || data.userId || '';
    this.tierId = data.tier_id || data.tierId || '';
    this.status = data.status || 'pending'; // pending, active, cancelled, expired, suspended
    this.price = data.price || 0;
    this.currency = data.currency || 'USD';
    this.billingCycle = data.billing_cycle || data.billingCycle || 'monthly';
    this.paymentMethod = data.payment_method || data.paymentMethod || '';
    this.promoCode = data.promo_code || data.promoCode || null;
    this.appliedPromotion = data.applied_promotion || data.appliedPromotion || null;
    this.startDate = data.start_date || data.startDate || new Date().toISOString();
    this.endDate = data.end_date || data.endDate || null;
    this.trialEndDate = data.trial_end_date || data.trialEndDate || null;
    this.cancelledAt = data.cancelled_at || data.cancelledAt || null;
    this.cancellationReason = data.cancellation_reason || data.cancellationReason || null;
    this.autoRenew = data.auto_renew !== undefined ? data.autoRenew : true;
    this.metadata = data.metadata || {};
    this.createdAt = data.created_at || data.createdAt || new Date().toISOString();
    this.updatedAt = data.updated_at || data.updatedAt || new Date().toISOString();
  }

  // Static methods for data retrieval
  static async findById(id) {
    const cacheKey = `subscription:${id}`;
    const cached = cacheManager.analyticsCache.get(cacheKey);

    if (cached) return new Subscription(cached);

    const query = 'SELECT * FROM subscriptions WHERE id = $1';
    const result = await db.query(query, [id]);

    if (result.rows.length === 0) {
      throw ErrorFactory.notFound('Subscription', id);
    }

    const subscription = new Subscription(result.rows[0]);
    cacheManager.analyticsCache.set(cacheKey, subscription, 300000); // 5 minutes

    return subscription;
  }

  static async findByUserId(userId, options = {}) {
    const { includeCancelled = false, limit = 10 } = options;

    let query = 'SELECT * FROM subscriptions WHERE user_id = $1';
    const params = [userId];
    let paramIndex = 2;

    if (!includeCancelled) {
      query += ` AND status != $${paramIndex}`;
      params.push('cancelled');
      paramIndex++;
    }

    query += ` ORDER BY created_at DESC LIMIT $${paramIndex}`;
    params.push(limit);

    const result = await db.query(query, params);
    return result.rows.map(row => new Subscription(row));
  }

  static async findActiveByUserId(userId) {
    const cacheKey = `user_active_subscription:${userId}`;
    const cached = cacheManager.analyticsCache.get(cacheKey);

    if (cached) return cached ? new Subscription(cached) : null;

    const query = 'SELECT * FROM subscriptions WHERE user_id = $1 AND status = $2 ORDER BY created_at DESC LIMIT 1';
    const result = await db.query(query, [userId, 'active']);

    const subscription = result.rows.length > 0 ? new Subscription(result.rows[0]) : null;
    cacheManager.analyticsCache.set(cacheKey, subscription, 300000); // 5 minutes

    return subscription;
  }

  static async findAll(options = {}) {
    const { status, tierId, limit = 50, offset = 0 } = options;

    let query = 'SELECT * FROM subscriptions WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (status) {
      query += ` AND status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (tierId) {
      query += ` AND tier_id = $${paramIndex}`;
      params.push(tierId);
      paramIndex++;
    }

    query += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(limit, offset);

    const result = await db.query(query, params);
    return result.rows.map(row => new Subscription(row));
  }

  static async count(options = {}) {
    const { status, tierId, userId } = options;

    let query = 'SELECT COUNT(*) as count FROM subscriptions WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (status) {
      query += ` AND status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (tierId) {
      query += ` AND tier_id = $${paramIndex}`;
      params.push(tierId);
      paramIndex++;
    }

    if (userId) {
      query += ` AND user_id = $${paramIndex}`;
      params.push(userId);
      paramIndex++;
    }

    const result = await db.query(query, params);
    return parseInt(result.rows[0].count);
  }

  // Instance methods
  async save() {
    if (this.id) {
      return this.update();
    } else {
      return this.create();
    }
  }

  async create() {
    // Validate required fields
    this.validate();

    const query = `
      INSERT INTO subscriptions (
        user_id, tier_id, status, price, currency, billing_cycle,
        payment_method, promo_code, applied_promotion, start_date,
        end_date, trial_end_date, auto_renew, metadata, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
      RETURNING *
    `;

    const values = [
      this.userId,
      this.tierId,
      this.status,
      this.price,
      this.currency,
      this.billingCycle,
      this.paymentMethod,
      this.promoCode,
      JSON.stringify(this.appliedPromotion),
      this.startDate,
      this.endDate,
      this.trialEndDate,
      this.autoRenew,
      JSON.stringify(this.metadata),
      this.createdAt,
      this.updatedAt
    ];

    const result = await db.query(query, values);
    const savedSubscription = new Subscription(result.rows[0]);

    // Clear related caches
    this.clearCaches();

    return savedSubscription;
  }

  async update(updates = {}) {
    if (!this.id) {
      throw new Error('Cannot update subscription without ID');
    }

    // Apply updates to instance
    Object.assign(this, updates);
    this.updatedAt = new Date().toISOString();

    // Validate updated data
    this.validate();

    const query = `
      UPDATE subscriptions SET
        tier_id = $1, status = $2, price = $3, currency = $4, billing_cycle = $5,
        payment_method = $6, promo_code = $7, applied_promotion = $8, start_date = $9,
        end_date = $10, trial_end_date = $11, cancelled_at = $12, cancellation_reason = $13,
        auto_renew = $14, metadata = $15, updated_at = $16
      WHERE id = $17
      RETURNING *
    `;

    const values = [
      this.tierId,
      this.status,
      this.price,
      this.currency,
      this.billingCycle,
      this.paymentMethod,
      this.promoCode,
      JSON.stringify(this.appliedPromotion),
      this.startDate,
      this.endDate,
      this.trialEndDate,
      this.cancelledAt,
      this.cancellationReason,
      this.autoRenew,
      JSON.stringify(this.metadata),
      this.updatedAt,
      this.id
    ];

    const result = await db.query(query, values);
    const updatedSubscription = new Subscription(result.rows[0]);

    // Clear caches
    this.clearCaches();

    return updatedSubscription;
  }

  async cancel(reason = '') {
    this.status = 'cancelled';
    this.cancelledAt = new Date().toISOString();
    this.cancellationReason = reason;
    this.autoRenew = false;

    return this.update({
      status: this.status,
      cancelledAt: this.cancelledAt,
      cancellationReason: this.cancellationReason,
      autoRenew: this.autoRenew
    });
  }

  async reactivate() {
    if (this.status !== 'cancelled') {
      throw new ValidationError('Only cancelled subscriptions can be reactivated');
    }

    this.status = 'active';
    this.cancelledAt = null;
    this.cancellationReason = null;
    this.autoRenew = true;

    // Calculate new end date based on billing cycle
    this.endDate = this.calculateNextBillingDate();

    return this.update({
      status: this.status,
      cancelledAt: this.cancelledAt,
      cancellationReason: this.cancellationReason,
      autoRenew: this.autoRenew,
      endDate: this.endDate
    });
  }

  async renew() {
    if (!this.autoRenew) {
      throw new ValidationError('Auto-renewal is disabled for this subscription');
    }

    const newEndDate = this.calculateNextBillingDate();
    this.endDate = newEndDate;

    return this.update({ endDate: this.endDate });
  }

  // Status checks
  isActive() {
    return this.status === 'active';
  }

  isTrial() {
    return this.trialEndDate && new Date(this.trialEndDate) > new Date();
  }

  isExpired() {
    return this.endDate && new Date(this.endDate) < new Date();
  }

  isCancelled() {
    return this.status === 'cancelled';
  }

  isPending() {
    return this.status === 'pending';
  }

  // Billing calculations
  calculateNextBillingDate() {
    const currentEndDate = this.endDate ? new Date(this.endDate) : new Date();

    switch (this.billingCycle) {
      case 'monthly':
        currentEndDate.setMonth(currentEndDate.getMonth() + 1);
        break;
      case 'quarterly':
        currentEndDate.setMonth(currentEndDate.getMonth() + 3);
        break;
      case 'yearly':
        currentEndDate.setFullYear(currentEndDate.getFullYear() + 1);
        break;
      default:
        currentEndDate.setMonth(currentEndDate.getMonth() + 1); // Default to monthly
    }

    return currentEndDate.toISOString();
  }

  getDaysUntilExpiry() {
    if (!this.endDate) return null;

    const endDate = new Date(this.endDate);
    const now = new Date();
    const diffTime = endDate - now;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    return Math.max(0, diffDays);
  }

  getDaysUntilTrialExpiry() {
    if (!this.trialEndDate) return null;

    const trialEndDate = new Date(this.trialEndDate);
    const now = new Date();
    const diffTime = trialEndDate - now;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    return Math.max(0, diffDays);
  }

  // Validation
  validate() {
    if (!this.userId) {
      throw new ValidationError('User ID is required');
    }

    if (!this.tierId) {
      throw new ValidationError('Tier ID is required');
    }

    if (this.price < 0) {
      throw new ValidationError('Price cannot be negative');
    }

    // Validate status
    const validStatuses = ['pending', 'active', 'cancelled', 'expired', 'suspended'];
    if (!validStatuses.includes(this.status)) {
      throw new ValidationError(`Invalid status. Must be one of: ${validStatuses.join(', ')}`);
    }

    // Validate billing cycle
    const validCycles = ['monthly', 'quarterly', 'yearly'];
    if (!validCycles.includes(this.billingCycle)) {
      throw new ValidationError(`Invalid billing cycle. Must be one of: ${validCycles.join(', ')}`);
    }

    // Validate currency
    if (!this.currency || this.currency.length !== 3) {
      throw new ValidationError('Currency must be a valid 3-letter code');
    }
  }

  // Utility methods
  toJSON() {
    return {
      id: this.id,
      userId: this.userId,
      tierId: this.tierId,
      status: this.status,
      price: this.price,
      currency: this.currency,
      billingCycle: this.billingCycle,
      paymentMethod: this.paymentMethod,
      promoCode: this.promoCode,
      appliedPromotion: this.appliedPromotion,
      startDate: this.startDate,
      endDate: this.endDate,
      trialEndDate: this.trialEndDate,
      cancelledAt: this.cancelledAt,
      cancellationReason: this.cancellationReason,
      autoRenew: this.autoRenew,
      metadata: this.metadata,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt
    };
  }

  toPublicJSON() {
    return {
      id: this.id,
      tierId: this.tierId,
      status: this.status,
      price: this.price,
      currency: this.currency,
      billingCycle: this.billingCycle,
      startDate: this.startDate,
      endDate: this.endDate,
      trialEndDate: this.trialEndDate,
      autoRenew: this.autoRenew
    };
  }

  clearCaches() {
    if (this.id) {
      cacheManager.analyticsCache.delete(`subscription:${this.id}`);
    }
    if (this.userId) {
      cacheManager.analyticsCache.delete(`user_active_subscription:${this.userId}`);
    }
  }

  // Static utility methods
  static async createSubscription(subscriptionData) {
    const subscription = new Subscription(subscriptionData);
    return await subscription.save();
  }

  static async getExpiringSubscriptions(days = 7) {
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + days);

    const query = `
      SELECT * FROM subscriptions
      WHERE status = 'active'
        AND auto_renew = true
        AND end_date <= $1
        AND end_date > NOW()
      ORDER BY end_date ASC
    `;

    const result = await db.query(query, [futureDate.toISOString()]);
    return result.rows.map(row => new Subscription(row));
  }

  static async getTrialExpiringSubscriptions(days = 3) {
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + days);

    const query = `
      SELECT * FROM subscriptions
      WHERE status = 'active'
        AND trial_end_date <= $1
        AND trial_end_date > NOW()
      ORDER BY trial_end_date ASC
    `;

    const result = await db.query(query, [futureDate.toISOString()]);
    return result.rows.map(row => new Subscription(row));
  }

  static async getSubscriptionStats(timeRange = '30d') {
    const query = `
      SELECT
        COUNT(*) as total_subscriptions,
        COUNT(CASE WHEN status = 'active' THEN 1 END) as active_subscriptions,
        COUNT(CASE WHEN created_at >= NOW() - INTERVAL '${timeRange}' THEN 1 END) as new_subscriptions,
        COUNT(CASE WHEN cancelled_at >= NOW() - INTERVAL '${timeRange}' THEN 1 END) as cancelled_subscriptions,
        AVG(price) as avg_revenue_per_subscription,
        SUM(price) as total_revenue,
        COUNT(DISTINCT tier_id) as total_tiers
      FROM subscriptions
      WHERE created_at >= NOW() - INTERVAL '${timeRange}'
    `;

    const result = await db.query(query);
    const data = result.rows[0];

    return {
      totalSubscriptions: parseInt(data.total_subscriptions) || 0,
      activeSubscriptions: parseInt(data.active_subscriptions) || 0,
      newSubscriptions: parseInt(data.new_subscriptions) || 0,
      cancelledSubscriptions: parseInt(data.cancelled_subscriptions) || 0,
      averageRevenuePerSubscription: parseFloat(data.avg_revenue_per_subscription) || 0,
      totalRevenue: parseFloat(data.total_revenue) || 0,
      totalTiers: parseInt(data.total_tiers) || 0
    };
  }

  static async getRevenueByTier(timeRange = '30d') {
    const query = `
      SELECT
        tier_id,
        COUNT(*) as subscription_count,
        SUM(price) as total_revenue,
        AVG(price) as avg_price
      FROM subscriptions
      WHERE created_at >= NOW() - INTERVAL '${timeRange}' AND status = 'active'
      GROUP BY tier_id
      ORDER BY total_revenue DESC
    `;

    const result = await db.query(query);
    return result.rows;
  }

  static async processRenewals() {
    const expiringSubscriptions = await this.getExpiringSubscriptions(1); // Expiring in 1 day

    const results = [];
    for (const subscription of expiringSubscriptions) {
      try {
        if (subscription.autoRenew) {
          await subscription.renew();
          results.push({ id: subscription.id, status: 'renewed' });
        }
      } catch (error) {
        console.error(`Failed to renew subscription ${subscription.id}:`, error);
        results.push({ id: subscription.id, status: 'failed', error: error.message });
      }
    }

    return results;
  }

  static async expireTrials() {
    const expiredTrials = await this.getTrialExpiringSubscriptions(0); // Already expired

    const results = [];
    for (const subscription of expiredTrials) {
      try {
        // Convert trial to paid or cancel based on business rules
        // For now, we'll mark as needing payment
        subscription.metadata = {
          ...subscription.metadata,
          trialExpired: true,
          requiresPayment: true
        };

        await subscription.update({ metadata: subscription.metadata });
        results.push({ id: subscription.id, status: 'trial_expired' });
      } catch (error) {
        console.error(`Failed to process expired trial ${subscription.id}:`, error);
        results.push({ id: subscription.id, status: 'error', error: error.message });
      }
    }

    return results;
  }

  // Relationship methods
  async getUser() {
    const User = require('./User');
    return await User.findById(this.userId);
  }

  async getPayments(options = {}) {
    const Payment = require('./Payment');
    return await Payment.findBySubscriptionId(this.id, options);
  }

  async getPaymentCount() {
    const Payment = require('./Payment');
    return await Payment.count({ subscriptionId: this.id });
  }

  async getTotalPaid() {
    const payments = await this.getPayments({ status: 'completed' });
    return payments.reduce((total, payment) => total + payment.amount, 0);
  }

  async getTier() {
    // This would require a subscription_tiers table
    // For now, return basic tier info
    return {
      id: this.tierId,
      name: this.tierId, // Placeholder
      price: this.price,
      billingCycle: this.billingCycle
    };
  }

  // Business logic methods with relationships
  async upgradeTier(newTierId, prorate = true) {
    const oldTier = await this.getTier();

    // Calculate proration if needed
    let proratedAmount = 0;
    if (prorate && this.endDate) {
      const remainingDays = this.getDaysUntilExpiry();
      const totalDays = this.billingCycle === 'monthly' ? 30 : this.billingCycle === 'yearly' ? 365 : 90;
      const dailyRate = this.price / totalDays;
      proratedAmount = dailyRate * remainingDays;
    }

    // Update subscription
    this.tierId = newTierId;
    this.metadata = {
      ...this.metadata,
      upgradedFrom: oldTier.id,
      upgradeDate: new Date().toISOString(),
      proratedAmount: proratedAmount
    };

    return await this.update({
      tierId: this.tierId,
      metadata: this.metadata
    });
  }

  async applyDiscount(discountCode, discountAmount) {
    this.appliedPromotion = {
      code: discountCode,
      amount: discountAmount,
      appliedAt: new Date().toISOString()
    };

    return await this.update({ appliedPromotion: this.appliedPromotion });
  }

  // Data sanitization methods
  sanitize() {
    // Sanitize billing cycle
    const validCycles = ['monthly', 'quarterly', 'yearly'];
    if (!validCycles.includes(this.billingCycle)) {
      this.billingCycle = 'monthly'; // Default
    }

    // Sanitize status
    const validStatuses = ['pending', 'active', 'cancelled', 'expired', 'suspended'];
    if (!validStatuses.includes(this.status)) {
      this.status = 'pending'; // Default
    }

    // Ensure price is valid
    if (typeof this.price !== 'number' || this.price < 0) {
      this.price = 0;
    }

    // Sanitize currency
    if (this.currency) {
      this.currency = this.currency.toUpperCase();
    }

    return this;
  }

  // Enhanced validation with sanitization
  validateWithSanitization() {
    // Sanitize first
    this.sanitize();

    // Then validate
    this.validate();

    return this;
  }

  // Advanced analytics methods
  async getUsageStats(timeRange = '30 days') {
    // This would track feature usage for the subscription
    // For now, return placeholder data
    return {
      postsCreated: 0,
      storageUsed: 0,
      apiCalls: 0,
      timeRange: timeRange
    };
  }

  async getChurnRisk() {
    // Calculate churn risk based on various factors
    let riskScore = 0;

    // Check if trial is ending soon
    if (this.isTrial() && this.getDaysUntilTrialExpiry() <= 3) {
      riskScore += 30;
    }

    // Check if subscription is ending soon
    if (this.getDaysUntilExpiry() <= 7) {
      riskScore += 40;
    }

    // Check cancellation history
    if (this.cancellationReason) {
      riskScore += 20;
    }

    // Check payment failures
    const failedPayments = await this.getPayments({ status: 'failed' });
    if (failedPayments.length > 0) {
      riskScore += 10 * failedPayments.length;
    }

    return Math.min(100, riskScore);
  }
}

module.exports = Subscription;
