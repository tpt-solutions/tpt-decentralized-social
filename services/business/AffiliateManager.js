const { db } = require('../../config/database');
const { cacheManager } = require('../../cache');
const crypto = require('crypto');

class AffiliateManager {
  constructor() {
    this.cache = cacheManager.analyticsCache;
    this.affiliateProgram = new Map();
    this.commissionTracking = new Map();
    this.initializeAffiliateProgram();
  }

  initializeAffiliateProgram() {
    this.affiliateProgram.set('config', {
      commissionRate: 0.15, // 15%
      commissionType: 'lifetime', // one-time or lifetime
      cookieDuration: 30, // days
      minimumPayout: 25, // USD
      payoutFrequency: 'monthly',
      paymentMethods: ['paypal', 'bank_transfer', 'crypto'],
      tiers: {
        bronze: { threshold: 0, rate: 0.10 },
        silver: { threshold: 1000, rate: 0.12 },
        gold: { threshold: 5000, rate: 0.15 },
        platinum: { threshold: 10000, rate: 0.18 }
      }
    });
  }

  getAffiliateConfig() {
    return this.affiliateProgram.get('config');
  }

  async createAffiliateAccount(userId) {
    const affiliateId = crypto.randomBytes(8).toString('hex');

    const affiliate = {
      id: affiliateId,
      userId,
      status: 'active',
      commissionRate: 0.15,
      totalEarnings: 0,
      pendingEarnings: 0,
      totalReferrals: 0,
      conversionRate: 0,
      tier: 'bronze',
      referralCode: crypto.randomBytes(4).toString('hex').toUpperCase(),
      referralLink: `https://tptsocial.com/ref/${affiliateId}`,
      createdAt: new Date().toISOString()
    };

    this.affiliateProgram.set(affiliateId, affiliate);

    // Store in database
    await this.storeAffiliateAccount(affiliate);

    return affiliate;
  }

  async getAffiliateAccount(affiliateId) {
    const cacheKey = `affiliate:${affiliateId}`;
    const cached = this.cache.get(cacheKey);

    if (cached) return cached;

    const query = 'SELECT * FROM affiliates WHERE id = $1';
    const result = await db.query(query, [affiliateId]);

    if (result.rows.length === 0) return null;

    const affiliate = result.rows[0];
    this.cache.set(cacheKey, affiliate, 300000); // 5 minutes

    return affiliate;
  }

  async getUserAffiliateAccount(userId) {
    const cacheKey = `user_affiliate:${userId}`;
    const cached = this.cache.get(cacheKey);

    if (cached) return cached;

    const query = 'SELECT * FROM affiliates WHERE user_id = $1';
    const result = await db.query(query, [userId]);

    if (result.rows.length === 0) return null;

    const affiliate = result.rows[0];
    this.cache.set(cacheKey, affiliate, 300000); // 5 minutes

    return affiliate;
  }

  async trackReferral(affiliateId, refereeId, source = 'link') {
    const affiliate = await this.getAffiliateAccount(affiliateId);
    if (!affiliate) {
      throw new Error('Affiliate account not found');
    }

    const referral = {
      id: crypto.randomBytes(16).toString('hex'),
      affiliateId,
      refereeId,
      source,
      status: 'pending', // pending, converted, expired
      commission: 0,
      createdAt: new Date().toISOString(),
      convertedAt: null,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() // 30 days
    };

    // Store referral
    await this.storeReferral(referral);

    // Update affiliate stats
    affiliate.totalReferrals++;
    await this.updateAffiliateAccount(affiliate);

    return referral;
  }

  async processAffiliateCommission(referralId, amount) {
    const referral = await this.getReferral(referralId);
    if (!referral) {
      throw new Error('Referral not found');
    }

    const affiliate = await this.getAffiliateAccount(referral.affiliateId);
    if (!affiliate) {
      throw new Error('Affiliate account not found');
    }

    // Calculate commission
    const commission = amount * affiliate.commissionRate;

    // Update referral
    referral.status = 'converted';
    referral.commission = commission;
    referral.convertedAt = new Date().toISOString();

    // Update affiliate earnings
    affiliate.pendingEarnings += commission;

    // Update affiliate tier
    affiliate.tier = this.calculateAffiliateTier(affiliate.totalEarnings + affiliate.pendingEarnings);

    // Store updates
    await this.updateReferral(referral);
    await this.updateAffiliateAccount(affiliate);

    return { referral, commission };
  }

  async getAffiliateMetrics(timeRange = '30d') {
    const query = `
      SELECT
        COUNT(DISTINCT a.id) as total_affiliates,
        COUNT(DISTINCT CASE WHEN a.created_at >= NOW() - INTERVAL '${timeRange}' THEN a.id END) as new_affiliates,
        COUNT(DISTINCT CASE WHEN a.status = 'active' THEN a.id END) as active_affiliates,
        SUM(a.total_earnings) as total_earnings,
        AVG(a.total_earnings) as avg_earnings_per_affiliate,
        COUNT(r.id) as total_referrals,
        COUNT(CASE WHEN r.status = 'converted' THEN 1 END) as successful_referrals,
        AVG(CASE WHEN r.status = 'converted' THEN r.commission END) as avg_commission_per_conversion
      FROM affiliates a
      LEFT JOIN referrals r ON a.id = r.affiliate_id AND r.created_at >= NOW() - INTERVAL '${timeRange}'
    `;

    const result = await db.query(query);
    const data = result.rows[0];

    const conversionRate = data.total_referrals > 0 ?
      (data.successful_referrals / data.total_referrals) * 100 : 0;

    return {
      totalAffiliates: parseInt(data.total_affiliates) || 0,
      newAffiliates: parseInt(data.new_affiliates) || 0,
      activeAffiliates: parseInt(data.active_affiliates) || 0,
      totalEarnings: parseFloat(data.total_earnings) || 0,
      averageEarningsPerAffiliate: parseFloat(data.avg_earnings_per_affiliate) || 0,
      totalReferrals: parseInt(data.total_referrals) || 0,
      successfulReferrals: parseInt(data.successful_referrals) || 0,
      conversionRate: Math.round(conversionRate * 100) / 100,
      averageCommissionPerConversion: parseFloat(data.avg_commission_per_conversion) || 0,
      topPerformingAffiliates: await this.getTopPerformingAffiliates(10, timeRange)
    };
  }

  async getTopPerformingAffiliates(limit = 10, timeRange = '30d') {
    const query = `
      SELECT
        a.id,
        a.user_id,
        u.username,
        a.total_earnings,
        a.total_referrals,
        COUNT(CASE WHEN r.status = 'converted' THEN 1 END) as successful_referrals,
        SUM(CASE WHEN r.status = 'converted' THEN r.commission ELSE 0 END) as period_earnings
      FROM affiliates a
      JOIN users u ON a.user_id = u.id
      LEFT JOIN referrals r ON a.id = r.affiliate_id AND r.created_at >= NOW() - INTERVAL '${timeRange}'
      GROUP BY a.id, a.user_id, u.username, a.total_earnings, a.total_referrals
      ORDER BY period_earnings DESC
      LIMIT $1
    `;

    const result = await db.query(query, [limit]);
    return result.rows;
  }

  async getAffiliateDashboard(affiliateId, timeRange = '30d') {
    const affiliate = await this.getAffiliateAccount(affiliateId);
    if (!affiliate) {
      throw new Error('Affiliate account not found');
    }

    const [stats, referrals, earnings] = await Promise.all([
      this.getAffiliateStats(affiliateId, timeRange),
      this.getAffiliateReferrals(affiliateId, timeRange),
      this.getAffiliateEarnings(affiliateId, timeRange)
    ]);

    return {
      affiliate,
      stats,
      referrals,
      earnings,
      nextPayout: await this.calculateNextPayout(affiliateId),
      tierProgress: await this.getTierProgress(affiliateId)
    };
  }

  async getAffiliateStats(affiliateId, timeRange = '30d') {
    const query = `
      SELECT
        COUNT(r.id) as total_clicks,
        COUNT(CASE WHEN r.status = 'converted' THEN 1 END) as conversions,
        SUM(CASE WHEN r.status = 'converted' THEN r.commission ELSE 0 END) as total_earnings,
        AVG(CASE WHEN r.status = 'converted' THEN r.commission ELSE NULL END) as avg_commission_per_conversion
      FROM referrals r
      WHERE r.affiliate_id = $1 AND r.created_at >= NOW() - INTERVAL '${timeRange}'
    `;

    const result = await db.query(query, [affiliateId]);
    const data = result.rows[0];

    const conversionRate = data.total_clicks > 0 ?
      (data.conversions / data.total_clicks) * 100 : 0;

    return {
      totalClicks: parseInt(data.total_clicks) || 0,
      conversions: parseInt(data.conversions) || 0,
      conversionRate: Math.round(conversionRate * 100) / 100,
      totalEarnings: parseFloat(data.total_earnings) || 0,
      averageCommissionPerConversion: parseFloat(data.avg_commission_per_conversion) || 0
    };
  }

  async getAffiliateReferrals(affiliateId, timeRange = '30d', limit = 50) {
    const query = `
      SELECT
        r.id,
        r.referee_id,
        u.username as referee_name,
        r.source,
        r.status,
        r.commission,
        r.created_at,
        r.converted_at
      FROM referrals r
      LEFT JOIN users u ON r.referee_id = u.id
      WHERE r.affiliate_id = $1 AND r.created_at >= NOW() - INTERVAL '${timeRange}'
      ORDER BY r.created_at DESC
      LIMIT $2
    `;

    const result = await db.query(query, [affiliateId, limit]);
    return result.rows;
  }

  async getAffiliateEarnings(affiliateId, timeRange = '30d') {
    const query = `
      SELECT
        DATE_TRUNC('month', r.converted_at) as month,
        SUM(r.commission) as monthly_earnings,
        COUNT(*) as conversions
      FROM referrals r
      WHERE r.affiliate_id = $1
        AND r.status = 'converted'
        AND r.converted_at >= NOW() - INTERVAL '${timeRange}'
      GROUP BY DATE_TRUNC('month', r.converted_at)
      ORDER BY month DESC
    `;

    const result = await db.query(query, [affiliateId]);
    return result.rows;
  }

  async calculateNextPayout(affiliateId) {
    const affiliate = await this.getAffiliateAccount(affiliateId);
    if (!affiliate) return null;

    const config = this.getAffiliateConfig();

    // Calculate next payout date (end of current month)
    const now = new Date();
    const nextPayout = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    // Check if eligible for payout
    const eligible = affiliate.pendingEarnings >= config.minimumPayout;

    return {
      date: nextPayout.toISOString(),
      eligible,
      pendingAmount: affiliate.pendingEarnings,
      minimumRequired: config.minimumPayout
    };
  }

  async getTierProgress(affiliateId) {
    const affiliate = await this.getAffiliateAccount(affiliateId);
    if (!affiliate) return null;

    const config = this.getAffiliateConfig();
    const tiers = config.tiers;

    const currentEarnings = affiliate.totalEarnings + affiliate.pendingEarnings;
    const currentTier = affiliate.tier;

    // Find next tier
    const tierOrder = ['bronze', 'silver', 'gold', 'platinum'];
    const currentTierIndex = tierOrder.indexOf(currentTier);
    const nextTier = currentTierIndex < tierOrder.length - 1 ? tierOrder[currentTierIndex + 1] : null;

    if (!nextTier) {
      return {
        currentTier,
        nextTier: null,
        progress: 100,
        earningsToNext: 0
      };
    }

    const nextTierThreshold = tiers[nextTier].threshold;
    const progress = Math.min(100, (currentEarnings / nextTierThreshold) * 100);
    const earningsToNext = Math.max(0, nextTierThreshold - currentEarnings);

    return {
      currentTier,
      nextTier,
      progress: Math.round(progress),
      currentEarnings,
      nextTierThreshold,
      earningsToNext
    };
  }

  async processPayouts() {
    const config = this.getAffiliateConfig();

    // Get eligible affiliates
    const query = `
      SELECT * FROM affiliates
      WHERE pending_earnings >= $1 AND status = 'active'
    `;

    const result = await db.query(query, [config.minimumPayout]);
    const eligibleAffiliates = result.rows;

    const payouts = [];

    for (const affiliate of eligibleAffiliates) {
      const payout = {
        id: crypto.randomBytes(16).toString('hex'),
        affiliateId: affiliate.id,
        amount: affiliate.pending_earnings,
        status: 'processing',
        method: 'paypal', // Default method
        createdAt: new Date().toISOString()
      };

      // Process payout (would integrate with payment provider)
      await this.processAffiliatePayout(payout);

      // Update affiliate earnings
      affiliate.totalEarnings += affiliate.pendingEarnings;
      affiliate.pendingEarnings = 0;

      await this.updateAffiliateAccount(affiliate);

      payouts.push(payout);
    }

    return payouts;
  }

  calculateAffiliateTier(totalEarnings) {
    const config = this.getAffiliateConfig();

    if (totalEarnings >= 10000) return 'platinum';
    if (totalEarnings >= 5000) return 'gold';
    if (totalEarnings >= 1000) return 'silver';
    return 'bronze';
  }

  // Database operations
  async storeAffiliateAccount(affiliate) {
    const query = `
      INSERT INTO affiliates (
        id, user_id, status, commission_rate, total_earnings,
        pending_earnings, total_referrals, tier, referral_code,
        referral_link, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
    `;

    const values = [
      affiliate.id,
      affiliate.userId,
      affiliate.status,
      affiliate.commissionRate,
      affiliate.totalEarnings,
      affiliate.pendingEarnings,
      affiliate.totalReferrals,
      affiliate.tier,
      affiliate.referralCode,
      affiliate.referralLink,
      affiliate.createdAt
    ];

    await db.query(query, values);

    // Clear related caches
    this.cache.delete(`user_affiliate:${affiliate.userId}`);
  }

  async updateAffiliateAccount(affiliate) {
    const query = `
      UPDATE affiliates
      SET commission_rate = $1, total_earnings = $2, pending_earnings = $3,
          total_referrals = $4, tier = $5, updated_at = $6
      WHERE id = $7
    `;

    const values = [
      affiliate.commissionRate,
      affiliate.totalEarnings,
      affiliate.pendingEarnings,
      affiliate.totalReferrals,
      affiliate.tier,
      new Date().toISOString(),
      affiliate.id
    ];

    await db.query(query, values);

    // Clear caches
    this.cache.delete(`affiliate:${affiliate.id}`);
    this.cache.delete(`user_affiliate:${affiliate.userId}`);
  }

  async storeReferral(referral) {
    const query = `
      INSERT INTO referrals (
        id, affiliate_id, referee_id, source, status, commission,
        created_at, expires_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `;

    const values = [
      referral.id,
      referral.affiliateId,
      referral.refereeId,
      referral.source,
      referral.status,
      referral.commission,
      referral.createdAt,
      referral.expiresAt
    ];

    await db.query(query, values);
  }

  async updateReferral(referral) {
    const query = `
      UPDATE referrals
      SET status = $1, commission = $2, converted_at = $3, updated_at = $4
      WHERE id = $5
    `;

    const values = [
      referral.status,
      referral.commission,
      referral.convertedAt,
      new Date().toISOString(),
      referral.id
    ];

    await db.query(query, values);
  }

  async getReferral(referralId) {
    const query = 'SELECT * FROM referrals WHERE id = $1';
    const result = await db.query(query, [referralId]);
    return result.rows[0] || null;
  }

  async processAffiliatePayout(payout) {
    // Implementation would integrate with payment provider
    console.log(`Processing affiliate payout: ${payout.amount} to affiliate ${payout.affiliateId}`);
  }
}

module.exports = AffiliateManager;
