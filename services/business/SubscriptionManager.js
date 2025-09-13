const { db } = require('../../config/database');
const { cacheManager } = require('../../cache');
const crypto = require('crypto');

class SubscriptionManager {
  constructor() {
    this.cache = cacheManager.analyticsCache;
    this.subscriptionTiers = new Map();
    this.initializeSubscriptionTiers();
  }

  initializeSubscriptionTiers() {
    this.subscriptionTiers.set('free', {
      id: 'free',
      name: 'Free',
      price: 0,
      currency: 'USD',
      features: {
        postsPerDay: 10,
        storageLimit: 100, // MB
        communities: 3,
        analytics: 'basic',
        support: 'community',
        apiCalls: 1000
      },
      limits: {
        maxPosts: 100,
        maxCommunities: 5,
        maxStorage: 100 * 1024 * 1024, // bytes
        maxApiCalls: 1000
      },
      billingCycle: 'monthly',
      trialDays: 0
    });

    this.subscriptionTiers.set('basic', {
      id: 'basic',
      name: 'Basic',
      price: 9.99,
      currency: 'USD',
      features: {
        postsPerDay: 50,
        storageLimit: 1000, // MB
        communities: 10,
        analytics: 'advanced',
        support: 'email',
        apiCalls: 10000,
        customDomain: false,
        whiteLabel: false
      },
      limits: {
        maxPosts: 1000,
        maxCommunities: 20,
        maxStorage: 1000 * 1024 * 1024,
        maxApiCalls: 10000
      },
      billingCycle: 'monthly',
      trialDays: 14
    });

    this.subscriptionTiers.set('pro', {
      id: 'pro',
      name: 'Professional',
      price: 19.99,
      currency: 'USD',
      features: {
        postsPerDay: 200,
        storageLimit: 10000, // MB
        communities: 50,
        analytics: 'enterprise',
        support: 'priority',
        apiCalls: 100000,
        customDomain: true,
        whiteLabel: false,
        apiAccess: 'full',
        integrations: 10
      },
      limits: {
        maxPosts: 10000,
        maxCommunities: 100,
        maxStorage: 10000 * 1024 * 1024,
        maxApiCalls: 100000
      },
      billingCycle: 'monthly',
      trialDays: 30
    });

    this.subscriptionTiers.set('enterprise', {
      id: 'enterprise',
      name: 'Enterprise',
      price: 99.99,
      currency: 'USD',
      features: {
        postsPerDay: -1, // unlimited
        storageLimit: -1, // unlimited
        communities: -1, // unlimited
        analytics: 'enterprise',
        support: 'dedicated',
        apiCalls: -1, // unlimited
        customDomain: true,
        whiteLabel: true,
        apiAccess: 'full',
        integrations: -1, // unlimited
        sso: true,
        auditLogs: true,
        compliance: 'full'
      },
      limits: {
        maxPosts: -1,
        maxCommunities: -1,
        maxStorage: -1,
        maxApiCalls: -1
      },
      billingCycle: 'monthly',
      trialDays: 0,
      customPricing: true
    });
  }

  getSubscriptionTiers() {
    return Array.from(this.subscriptionTiers.values());
  }

  getSubscriptionTier(tierId) {
    return this.subscriptionTiers.get(tierId);
  }

  async createSubscription(userId, tierId, paymentMethod, promoCode = null) {
    const tier = this.subscriptionTiers.get(tierId);
    if (!tier) {
      throw new Error(`Subscription tier ${tierId} not found`);
    }

    // Apply promotional pricing
    let finalPrice = tier.price;
    let appliedPromotion = null;

    if (promoCode) {
      const promotion = await this.validatePromoCode(promoCode, tierId);
      if (promotion) {
        finalPrice = tier.price * (1 - promotion.discount);
        appliedPromotion = promotion;
      }
    }

    // Apply dynamic pricing
    finalPrice = await this.applyDynamicPricing(finalPrice, tierId, userId);

    const subscription = {
      id: crypto.randomBytes(16).toString('hex'),
      userId,
      tierId,
      status: 'pending',
      price: finalPrice,
      currency: tier.currency,
      billingCycle: tier.billingCycle,
      paymentMethod,
      promoCode,
      appliedPromotion,
      startDate: new Date().toISOString(),
      endDate: null,
      trialEndDate: tier.trialDays > 0 ?
        new Date(Date.now() + tier.trialDays * 24 * 60 * 60 * 1000).toISOString() : null,
      autoRenew: true,
      createdAt: new Date().toISOString()
    };

    // Store subscription
    await this.storeSubscription(subscription);

    // Initialize user limits
    await this.initializeUserLimits(userId, tier);

    // Send confirmation
    await this.sendSubscriptionConfirmation(userId, subscription);

    return subscription;
  }

  async changeSubscription(subscriptionId, newTierId, prorate = true) {
    const subscription = await this.getSubscription(subscriptionId);
    if (!subscription) {
      throw new Error('Subscription not found');
    }

    const newTier = this.subscriptionTiers.get(newTierId);
    if (!newTier) {
      throw new Error(`Subscription tier ${newTierId} not found`);
    }

    const oldTier = this.subscriptionTiers.get(subscription.tierId);

    // Calculate proration if needed
    let proratedAmount = 0;
    if (prorate) {
      proratedAmount = await this.calculateProration(subscription, oldTier, newTier);
    }

    // Update subscription
    subscription.tierId = newTierId;
    subscription.price = newTier.price;
    subscription.updatedAt = new Date().toISOString();

    // Update user limits
    await this.updateUserLimits(subscription.userId, newTier);

    // Process payment for upgrade
    if (proratedAmount > 0) {
      await this.processProratedPayment(subscription, proratedAmount);
    }

    // Store updated subscription
    await this.updateSubscription(subscription);

    // Send notification
    await this.sendSubscriptionChangeNotification(subscription.userId, oldTier, newTier);

    return subscription;
  }

  async cancelSubscription(subscriptionId, reason = '', immediate = false) {
    const subscription = await this.getSubscription(subscriptionId);
    if (!subscription) {
      throw new Error('Subscription not found');
    }

    subscription.status = immediate ? 'cancelled' : 'pending_cancellation';
    subscription.cancellationReason = reason;
    subscription.cancelledAt = new Date().toISOString();

    if (!immediate) {
      // Set end date to end of current billing cycle
      subscription.endDate = await this.calculateBillingCycleEnd(subscription);
    }

    await this.updateSubscription(subscription);

    // Send cancellation confirmation
    await this.sendCancellationConfirmation(subscription.userId, subscription);

    return subscription;
  }

  async getSubscription(subscriptionId) {
    const cacheKey = `subscription:${subscriptionId}`;
    const cached = this.cache.get(cacheKey);

    if (cached) return cached;

    const query = 'SELECT * FROM subscriptions WHERE id = $1';
    const result = await db.query(query, [subscriptionId]);

    if (result.rows.length === 0) return null;

    const subscription = result.rows[0];
    this.cache.set(cacheKey, subscription, 300000); // 5 minutes

    return subscription;
  }

  async getUserSubscription(userId) {
    const cacheKey = `user_subscription:${userId}`;
    const cached = this.cache.get(cacheKey);

    if (cached) return cached;

    const query = 'SELECT * FROM subscriptions WHERE user_id = $1 AND status = \'active\' ORDER BY created_at DESC LIMIT 1';
    const result = await db.query(query, [userId]);

    if (result.rows.length === 0) return null;

    const subscription = result.rows[0];
    this.cache.set(cacheKey, subscription, 300000); // 5 minutes

    return subscription;
  }

  async getSubscriptionMetrics(timeRange = '30d') {
    const query = `
      SELECT
        COUNT(*) as total_subscriptions,
        COUNT(CASE WHEN status = 'active' THEN 1 END) as active_subscriptions,
        COUNT(CASE WHEN created_at >= NOW() - INTERVAL '${timeRange}' THEN 1 END) as new_subscriptions,
        COUNT(CASE WHEN status = 'cancelled' AND cancelled_at >= NOW() - INTERVAL '${timeRange}' THEN 1 END) as cancelled_subscriptions,
        AVG(price) as avg_revenue_per_user
      FROM subscriptions
      WHERE created_at >= NOW() - INTERVAL '${timeRange}'
    `;

    const result = await db.query(query);
    const data = result.rows[0];

    // Calculate churn rate
    const churnRate = data.total_subscriptions > 0 ?
      (data.cancelled_subscriptions / data.total_subscriptions) * 100 : 0;

    return {
      totalSubscriptions: parseInt(data.total_subscriptions) || 0,
      activeSubscriptions: parseInt(data.active_subscriptions) || 0,
      newSubscriptions: parseInt(data.new_subscriptions) || 0,
      cancelledSubscriptions: parseInt(data.cancelled_subscriptions) || 0,
      churnRate: Math.round(churnRate * 100) / 100,
      conversionRate: 12.5, // This would be calculated from actual data
      averageRevenuePerUser: parseFloat(data.avg_revenue_per_user) || 0,
      subscriptionByTier: await this.getSubscriptionTierDistribution()
    };
  }

  async getSubscriptionTierDistribution() {
    const query = `
      SELECT tier_id, COUNT(*) as count
      FROM subscriptions
      WHERE status = 'active'
      GROUP BY tier_id
    `;

    const result = await db.query(query);
    const distribution = {};

    result.rows.forEach(row => {
      distribution[row.tier_id] = parseInt(row.count);
    });

    return distribution;
  }

  async checkSubscriptionLimits(userId, action) {
    const subscription = await this.getUserSubscription(userId);
    if (!subscription) return { allowed: true }; // Free tier or no subscription

    const tier = this.subscriptionTiers.get(subscription.tierId);
    if (!tier) return { allowed: true };

    const limits = tier.limits;
    const currentUsage = await this.getCurrentUsage(userId);

    switch (action) {
      case 'create_post':
        return {
          allowed: currentUsage.posts < limits.maxPosts,
          current: currentUsage.posts,
          limit: limits.maxPosts
        };
      case 'join_community':
        return {
          allowed: currentUsage.communities < limits.maxCommunities,
          current: currentUsage.communities,
          limit: limits.maxCommunities
        };
      case 'api_call':
        return {
          allowed: currentUsage.apiCalls < limits.maxApiCalls,
          current: currentUsage.apiCalls,
          limit: limits.maxApiCalls
        };
      default:
        return { allowed: true };
    }
  }

  async getCurrentUsage(userId) {
    const query = `
      SELECT
        (SELECT COUNT(*) FROM posts WHERE user_id = $1) as posts,
        (SELECT COUNT(*) FROM community_members WHERE user_id = $1) as communities,
        (SELECT COUNT(*) FROM api_logs WHERE user_id = $1 AND created_at >= DATE_TRUNC('month', NOW())) as api_calls
    `;

    const result = await db.query(query, [userId]);
    return result.rows[0];
  }

  // Utility methods
  async validatePromoCode(code, tierId) {
    // In a real implementation, this would validate against database
    const promotions = {
      'WELCOME20': { discount: 0.2, validTiers: ['basic', 'pro'] },
      'STUDENT50': { discount: 0.5, validTiers: ['basic', 'pro'], requiresVerification: true }
    };

    const promotion = promotions[code];
    if (!promotion || !promotion.validTiers.includes(tierId)) {
      return null;
    }

    return promotion;
  }

  async applyDynamicPricing(basePrice, tierId, userId) {
    // Simple dynamic pricing logic
    let adjustedPrice = basePrice;

    // Apply demand-based adjustment (simplified)
    const demandMultiplier = 1 + (Math.random() * 0.1 - 0.05); // -5% to +5%
    adjustedPrice *= demandMultiplier;

    return Math.round(adjustedPrice * 100) / 100; // Round to 2 decimal places
  }

  async calculateProration(subscription, oldTier, newTier) {
    // Calculate days remaining in billing cycle
    const now = new Date();
    const endDate = new Date(subscription.endDate);
    const daysRemaining = Math.max(0, Math.ceil((endDate - now) / (1000 * 60 * 60 * 24)));

    // Calculate daily rates
    const oldDailyRate = oldTier.price / 30; // Assuming monthly billing
    const newDailyRate = newTier.price / 30;

    // Calculate prorated amount
    const proratedAmount = (newDailyRate - oldDailyRate) * daysRemaining;

    return Math.max(0, proratedAmount); // Don't charge negative amounts
  }

  async calculateBillingCycleEnd(subscription) {
    // For monthly subscriptions, calculate end of current month
    const endDate = new Date(subscription.endDate);
    return endDate.toISOString();
  }

  // Database operations (placeholder implementations)
  async storeSubscription(subscription) {
    const query = `
      INSERT INTO subscriptions (
        id, user_id, tier_id, status, price, currency, billing_cycle,
        payment_method, promo_code, start_date, end_date, trial_end_date,
        auto_renew, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
    `;

    const values = [
      subscription.id,
      subscription.userId,
      subscription.tierId,
      subscription.status,
      subscription.price,
      subscription.currency,
      subscription.billingCycle,
      subscription.paymentMethod,
      subscription.promoCode,
      subscription.startDate,
      subscription.endDate,
      subscription.trialEndDate,
      subscription.autoRenew,
      subscription.createdAt
    ];

    await db.query(query, values);

    // Clear related caches
    this.cache.delete(`user_subscription:${subscription.userId}`);
  }

  async updateSubscription(subscription) {
    const query = `
      UPDATE subscriptions
      SET tier_id = $1, status = $2, price = $3, end_date = $4,
          cancelled_at = $5, updated_at = $6
      WHERE id = $7
    `;

    const values = [
      subscription.tierId,
      subscription.status,
      subscription.price,
      subscription.endDate,
      subscription.cancelledAt,
      subscription.updatedAt || new Date().toISOString(),
      subscription.id
    ];

    await db.query(query, values);

    // Clear caches
    this.cache.delete(`subscription:${subscription.id}`);
    this.cache.delete(`user_subscription:${subscription.userId}`);
  }

  async initializeUserLimits(userId, tier) {
    // Implementation would set up user limits in database
    console.log(`Initializing limits for user ${userId} with tier ${tier.id}`);
  }

  async updateUserLimits(userId, tier) {
    // Implementation would update user limits in database
    console.log(`Updating limits for user ${userId} with tier ${tier.id}`);
  }

  async processProratedPayment(subscription, amount) {
    // Implementation would process payment through payment provider
    console.log(`Processing prorated payment of $${amount} for subscription ${subscription.id}`);
  }

  async sendSubscriptionConfirmation(userId, subscription) {
    // Implementation would send email notification
    console.log(`Sending subscription confirmation to user ${userId}`);
  }

  async sendSubscriptionChangeNotification(userId, oldTier, newTier) {
    // Implementation would send email notification
    console.log(`Sending subscription change notification to user ${userId}: ${oldTier.name} → ${newTier.name}`);
  }

  async sendCancellationConfirmation(userId, subscription) {
    // Implementation would send email notification
    console.log(`Sending cancellation confirmation to user ${userId}`);
  }
}

module.exports = SubscriptionManager;
