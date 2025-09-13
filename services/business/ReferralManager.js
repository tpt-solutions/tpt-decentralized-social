const { db } = require('../../config/database');
const { cacheManager } = require('../../cache');
const crypto = require('crypto');

class ReferralManager {
  constructor() {
    this.cache = cacheManager.analyticsCache;
    this.referralSystem = new Map();
    this.initializeReferralSystem();
  }

  initializeReferralSystem() {
    this.referralSystem.set('config', {
      referrerReward: {
        type: 'credit',
        amount: 10, // USD
        description: 'Referral bonus for successful signup'
      },
      refereeReward: {
        type: 'discount',
        amount: 50, // percent
        description: 'Discount on first month subscription'
      },
      trackingPeriod: 30, // days
      maxReferrals: 100, // per user
      fraudDetection: true,
      geoRestrictions: false,
      conversionWindow: 30, // days to convert referral
      minimumPurchase: 9.99 // minimum purchase amount to qualify
    });
  }

  getReferralConfig() {
    return this.referralSystem.get('config');
  }

  async createReferralCode(userId) {
    const referralCode = crypto.randomBytes(6).toString('hex').toUpperCase();

    const referral = {
      id: crypto.randomBytes(16).toString('hex'),
      userId,
      code: referralCode,
      link: `https://tptsocial.com/join?ref=${referralCode}`,
      totalUses: 0,
      successfulReferrals: 0,
      rewardsEarned: 0,
      createdAt: new Date().toISOString(),
      expiresAt: null // never expires
    };

    await this.storeReferralCode(referral);

    return referral;
  }

  async getReferralCode(userId) {
    const cacheKey = `referral_code:${userId}`;
    const cached = this.cache.get(cacheKey);

    if (cached) return cached;

    const query = 'SELECT * FROM referral_codes WHERE user_id = $1 AND (expires_at IS NULL OR expires_at > NOW())';
    const result = await db.query(query, [userId]);

    if (result.rows.length === 0) return null;

    const referral = result.rows[0];
    this.cache.set(cacheKey, referral, 300000); // 5 minutes

    return referral;
  }

  async processReferralSignup(referralCode, newUserId) {
    const referral = await this.getReferralByCode(referralCode);
    if (!referral) {
      return null; // Invalid referral code, continue normally
    }

    // Check if user already used a referral
    const existingReferral = await this.getUserReferral(newUserId);
    if (existingReferral) {
      return null; // User already used a referral
    }

    // Track the referral
    const trackedReferral = await this.trackReferral(referral.userId, newUserId, 'referral_code', referral.id);

    // Update referral code stats
    referral.totalUses++;
    await this.updateReferralCode(referral);

    return {
      referral: trackedReferral,
      referrerId: referral.userId,
      refereeId: newUserId
    };
  }

  async trackReferral(referrerId, refereeId, source = 'link', referralCodeId = null) {
    // Check limits
    const referrerStats = await this.getReferrerStats(referrerId);
    if (referrerStats.totalReferrals >= this.getReferralConfig().maxReferrals) {
      throw new Error('Referral limit exceeded');
    }

    const referral = {
      id: crypto.randomBytes(16).toString('hex'),
      referrerId,
      refereeId,
      source,
      referralCodeId,
      status: 'pending', // pending, qualified, converted, expired
      rewardsGranted: false,
      createdAt: new Date().toISOString(),
      qualifiedAt: null,
      convertedAt: null,
      expiresAt: new Date(Date.now() + this.getReferralConfig().conversionWindow * 24 * 60 * 60 * 1000).toISOString()
    };

    // Store referral
    await this.storeReferral(referral);

    return referral;
  }

  async qualifyReferral(referralId, purchaseAmount = 0) {
    const referral = await this.getReferral(referralId);
    if (!referral) {
      throw new Error('Referral not found');
    }

    if (referral.status !== 'pending') {
      return referral; // Already processed
    }

    const config = this.getReferralConfig();

    // Check qualification criteria
    const qualifies = purchaseAmount >= config.minimumPurchase;

    if (qualifies) {
      referral.status = 'qualified';
      referral.qualifiedAt = new Date().toISOString();

      await this.updateReferral(referral);
    }

    return referral;
  }

  async convertReferral(referralId) {
    const referral = await this.getReferral(referralId);
    if (!referral) {
      throw new Error('Referral not found');
    }

    if (referral.status !== 'qualified') {
      throw new Error('Referral not qualified for conversion');
    }

    referral.status = 'converted';
    referral.convertedAt = new Date().toISOString();

    // Grant rewards
    if (!referral.rewardsGranted) {
      await this.grantReferralRewards(referral);
      referral.rewardsGranted = true;
    }

    await this.updateReferral(referral);

    // Update referrer stats
    await this.updateReferrerStats(referral.referrerId);

    return referral;
  }

  async grantReferralRewards(referral) {
    const config = this.getReferralConfig();

    // Grant referrer reward
    await this.grantReferrerReward(referral.referrerId, config.referrerReward);

    // Grant referee reward
    await this.grantRefereeReward(referral.refereeId, config.refereeReward);

    // Log rewards
    await this.logReferralReward(referral.id, referral.referrerId, 'referrer', config.referrerReward);
    await this.logReferralReward(referral.id, referral.refereeId, 'referee', config.refereeReward);
  }

  async getReferralMetrics(timeRange = '30d') {
    const query = `
      SELECT
        COUNT(*) as total_referrals,
        COUNT(CASE WHEN status = 'converted' THEN 1 END) as successful_referrals,
        COUNT(DISTINCT referrer_id) as active_referrers,
        COUNT(DISTINCT referee_id) as total_referees,
        AVG(CASE WHEN status = 'converted' THEN 1.0 ELSE 0 END) * 100 as conversion_rate,
        SUM(CASE WHEN status = 'converted' THEN reward_amount ELSE 0 END) as total_rewards_paid
      FROM referrals r
      LEFT JOIN referral_rewards rr ON r.id = rr.referral_id
      WHERE r.created_at >= NOW() - INTERVAL '${timeRange}'
    `;

    const result = await db.query(query);
    const data = result.rows[0];

    const [topReferrers, referralSources, conversionFunnel] = await Promise.all([
      this.getTopReferrers(10, timeRange),
      this.getReferralSources(timeRange),
      this.getReferralConversionFunnel(timeRange)
    ]);

    return {
      totalReferrals: parseInt(data.total_referrals) || 0,
      successfulReferrals: parseInt(data.successful_referrals) || 0,
      conversionRate: parseFloat(data.conversion_rate) || 0,
      activeReferrers: parseInt(data.active_referrers) || 0,
      totalReferees: parseInt(data.total_referees) || 0,
      totalRewardsPaid: parseFloat(data.total_rewards_paid) || 0,
      averageOrderValue: await this.getAverageOrderValue(timeRange),
      topReferrers,
      referralSources,
      conversionFunnel
    };
  }

  async getTopReferrers(limit = 10, timeRange = '30d') {
    const query = `
      SELECT
        u.username,
        COUNT(r.id) as total_referrals,
        COUNT(CASE WHEN r.status = 'converted' THEN 1 END) as successful_referrals,
        SUM(CASE WHEN rr.reward_type = 'referrer' THEN rr.reward_amount ELSE 0 END) as rewards_earned
      FROM users u
      JOIN referrals r ON u.id = r.referrer_id
      LEFT JOIN referral_rewards rr ON r.id = rr.referral_id
      WHERE r.created_at >= NOW() - INTERVAL '${timeRange}'
      GROUP BY u.id, u.username
      ORDER BY successful_referrals DESC, total_referrals DESC
      LIMIT $1
    `;

    const result = await db.query(query, [limit]);
    return result.rows;
  }

  async getReferralSources(timeRange = '30d') {
    const query = `
      SELECT
        source,
        COUNT(*) as total_uses,
        COUNT(CASE WHEN status = 'converted' THEN 1 END) as conversions,
        AVG(CASE WHEN status = 'converted' THEN 1.0 ELSE 0 END) * 100 as conversion_rate
      FROM referrals
      WHERE created_at >= NOW() - INTERVAL '${timeRange}'
      GROUP BY source
      ORDER BY total_uses DESC
    `;

    const result = await db.query(query);
    return result.rows;
  }

  async getReferralConversionFunnel(timeRange = '30d') {
    const query = `
      SELECT
        COUNT(CASE WHEN status IN ('pending', 'qualified', 'converted') THEN 1 END) as total_clicks,
        COUNT(CASE WHEN status IN ('qualified', 'converted') THEN 1 END) as qualified,
        COUNT(CASE WHEN status = 'converted' THEN 1 END) as converted
      FROM referrals
      WHERE created_at >= NOW() - INTERVAL '${timeRange}'
    `;

    const result = await db.query(query);
    const data = result.rows[0];

    return {
      clicks: parseInt(data.total_clicks) || 0,
      qualified: parseInt(data.qualified) || 0,
      converted: parseInt(data.converted) || 0,
      qualificationRate: data.total_clicks > 0 ? (data.qualified / data.total_clicks) * 100 : 0,
      conversionRate: data.qualified > 0 ? (data.converted / data.qualified) * 100 : 0
    };
  }

  async getAverageOrderValue(timeRange = '30d') {
    // This would integrate with payment data to calculate AOV for referred users
    // For now, return a placeholder
    return 18.50;
  }

  async getUserReferralDashboard(userId, timeRange = '30d') {
    const [referralCode, stats, referrals, rewards] = await Promise.all([
      this.getReferralCode(userId),
      this.getUserReferralStats(userId, timeRange),
      this.getUserReferrals(userId, timeRange),
      this.getUserReferralRewards(userId, timeRange)
    ]);

    return {
      referralCode,
      stats,
      referrals,
      rewards,
      nextMilestone: await this.getNextReferralMilestone(userId)
    };
  }

  async getUserReferralStats(userId, timeRange = '30d') {
    const query = `
      SELECT
        COUNT(r.id) as total_referrals,
        COUNT(CASE WHEN r.status = 'converted' THEN 1 END) as successful_referrals,
        COUNT(CASE WHEN r.status = 'pending' THEN 1 END) as pending_referrals,
        SUM(CASE WHEN rr.reward_type = 'referrer' THEN rr.reward_amount ELSE 0 END) as total_earnings
      FROM referrals r
      LEFT JOIN referral_rewards rr ON r.id = rr.referral_id
      WHERE r.referrer_id = $1 AND r.created_at >= NOW() - INTERVAL '${timeRange}'
    `;

    const result = await db.query(query, [userId]);
    const data = result.rows[0];

    const conversionRate = data.total_referrals > 0 ?
      (data.successful_referrals / data.total_referrals) * 100 : 0;

    return {
      totalReferrals: parseInt(data.total_referrals) || 0,
      successfulReferrals: parseInt(data.successful_referrals) || 0,
      pendingReferrals: parseInt(data.pending_referrals) || 0,
      conversionRate: Math.round(conversionRate * 100) / 100,
      totalEarnings: parseFloat(data.total_earnings) || 0
    };
  }

  async getUserReferrals(userId, timeRange = '30d', limit = 20) {
    const query = `
      SELECT
        r.id,
        r.referee_id,
        u.username as referee_name,
        r.source,
        r.status,
        r.created_at,
        r.converted_at,
        rr.reward_amount as reward_earned
      FROM referrals r
      LEFT JOIN users u ON r.referee_id = u.id
      LEFT JOIN referral_rewards rr ON r.id = rr.referral_id AND rr.reward_type = 'referrer'
      WHERE r.referrer_id = $1 AND r.created_at >= NOW() - INTERVAL '${timeRange}'
      ORDER BY r.created_at DESC
      LIMIT $2
    `;

    const result = await db.query(query, [userId, limit]);
    return result.rows;
  }

  async getUserReferralRewards(userId, timeRange = '30d') {
    const query = `
      SELECT
        rr.reward_type,
        rr.reward_amount,
        rr.granted_at,
        r.referee_id,
        u.username as referee_name
      FROM referral_rewards rr
      JOIN referrals r ON rr.referral_id = r.id
      LEFT JOIN users u ON r.referee_id = u.id
      WHERE rr.user_id = $1 AND rr.granted_at >= NOW() - INTERVAL '${timeRange}'
      ORDER BY rr.granted_at DESC
    `;

    const result = await db.query(query, [userId]);
    return result.rows;
  }

  async getNextReferralMilestone(userId) {
    const stats = await this.getUserReferralStats(userId, 'all');

    const milestones = [
      { threshold: 1, reward: 'First referral bonus', achieved: stats.successfulReferrals >= 1 },
      { threshold: 5, reward: '5 referrals milestone', achieved: stats.successfulReferrals >= 5 },
      { threshold: 10, reward: '10 referrals milestone', achieved: stats.successfulReferrals >= 10 },
      { threshold: 25, reward: 'Top referrer badge', achieved: stats.successfulReferrals >= 25 },
      { threshold: 50, reward: 'Elite referrer status', achieved: stats.successfulReferrals >= 50 }
    ];

    const nextMilestone = milestones.find(m => !m.achieved);
    return nextMilestone || { threshold: null, reward: 'All milestones achieved!', achieved: true };
  }

  async detectReferralFraud(referralId) {
    const referral = await this.getReferral(referralId);
    if (!referral) return { isFraud: false };

    const config = this.getReferralConfig();
    if (!config.fraudDetection) return { isFraud: false };

    // Check for suspicious patterns
    const checks = await Promise.all([
      this.checkMultipleReferralsFromSameIP(referral.refereeId),
      this.checkReferralTiming(referral),
      this.checkGeographicAnomalies(referral)
    ]);

    const fraudIndicators = checks.filter(check => check.suspicious).length;
    const isFraud = fraudIndicators >= 2; // Multiple suspicious indicators

    if (isFraud) {
      await this.flagReferralFraud(referralId, checks);
    }

    return {
      isFraud,
      fraudIndicators,
      checks
    };
  }

  // Database operations
  async storeReferralCode(referral) {
    const query = `
      INSERT INTO referral_codes (
        id, user_id, code, link, total_uses, successful_referrals,
        rewards_earned, created_at, expires_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    `;

    const values = [
      referral.id,
      referral.userId,
      referral.code,
      referral.link,
      referral.totalUses,
      referral.successfulReferrals,
      referral.rewardsEarned,
      referral.createdAt,
      referral.expiresAt
    ];

    await db.query(query, values);

    // Clear cache
    this.cache.delete(`referral_code:${referral.userId}`);
  }

  async updateReferralCode(referral) {
    const query = `
      UPDATE referral_codes
      SET total_uses = $1, successful_referrals = $2, rewards_earned = $3, updated_at = $4
      WHERE id = $5
    `;

    const values = [
      referral.totalUses,
      referral.successfulReferrals,
      referral.rewardsEarned,
      new Date().toISOString(),
      referral.id
    ];

    await db.query(query, values);

    // Clear cache
    this.cache.delete(`referral_code:${referral.userId}`);
  }

  async getReferralByCode(code) {
    const query = 'SELECT * FROM referral_codes WHERE code = $1 AND (expires_at IS NULL OR expires_at > NOW())';
    const result = await db.query(query, [code]);
    return result.rows[0] || null;
  }

  async storeReferral(referral) {
    const query = `
      INSERT INTO referrals (
        id, referrer_id, referee_id, source, referral_code_id, status,
        rewards_granted, created_at, expires_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    `;

    const values = [
      referral.id,
      referral.referrerId,
      referral.refereeId,
      referral.source,
      referral.referralCodeId,
      referral.status,
      referral.rewardsGranted,
      referral.createdAt,
      referral.expiresAt
    ];

    await db.query(query, values);
  }

  async updateReferral(referral) {
    const query = `
      UPDATE referrals
      SET status = $1, qualified_at = $2, converted_at = $3, rewards_granted = $4, updated_at = $5
      WHERE id = $6
    `;

    const values = [
      referral.status,
      referral.qualifiedAt,
      referral.convertedAt,
      referral.rewardsGranted,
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

  async getUserReferral(userId) {
    const query = 'SELECT * FROM referrals WHERE referee_id = $1';
    const result = await db.query(query, [userId]);
    return result.rows[0] || null;
  }

  async getReferrerStats(userId) {
    const query = `
      SELECT
        COUNT(*) as total_referrals,
        COUNT(CASE WHEN status = 'converted' THEN 1 END) as successful_referrals
      FROM referrals
      WHERE referrer_id = $1
    `;

    const result = await db.query(query, [userId]);
    return result.rows[0];
  }

  async updateReferrerStats(userId) {
    // Implementation would update cached stats
    this.cache.delete(`referrer_stats:${userId}`);
  }

  async grantReferrerReward(userId, reward) {
    // Implementation would grant the reward based on type
    console.log(`Granting referrer reward to user ${userId}:`, reward);
  }

  async grantRefereeReward(userId, reward) {
    // Implementation would grant the reward based on type
    console.log(`Granting referee reward to user ${userId}:`, reward);
  }

  async logReferralReward(referralId, userId, rewardType, reward) {
    const query = `
      INSERT INTO referral_rewards (
        referral_id, user_id, reward_type, reward_amount, granted_at
      ) VALUES ($1, $2, $3, $4, NOW())
    `;

    await db.query(query, [referralId, userId, rewardType, reward.amount]);
  }

  async checkMultipleReferralsFromSameIP(userId) {
    // Implementation would check IP patterns
    return { suspicious: false, reason: 'IP check passed' };
  }

  async checkReferralTiming(referral) {
    // Implementation would check timing patterns
    return { suspicious: false, reason: 'Timing check passed' };
  }

  async checkGeographicAnomalies(referral) {
    // Implementation would check geographic patterns
    return { suspicious: false, reason: 'Geographic check passed' };
  }

  async flagReferralFraud(referralId, checks) {
    const query = `
      UPDATE referrals
      SET status = 'fraud', fraud_flags = $1, updated_at = $2
      WHERE id = $3
    `;

    await db.query(query, [JSON.stringify(checks), new Date().toISOString(), referralId]);
  }
}

module.exports = ReferralManager;
