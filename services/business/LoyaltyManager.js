const { db } = require('../../config/database');
const { cacheManager } = require('../../cache');

class LoyaltyManager {
  constructor() {
    this.cache = cacheManager.analyticsCache;
    this.loyaltyProgram = new Map();
    this.initializeLoyaltyProgram();
  }

  initializeLoyaltyProgram() {
    this.loyaltyProgram.set('config', {
      pointsPerAction: {
        post: 5,
        comment: 2,
        like: 1,
        share: 3,
        login: 1,
        referral: 50
      },
      redemptionOptions: [
        {
          id: 'storage_upgrade',
          name: 'Extra Storage',
          points: 100,
          value: 100, // MB
          type: 'storage'
        },
        {
          id: 'premium_month',
          name: 'Premium Month',
          points: 500,
          value: 1, // month
          type: 'subscription'
        },
        {
          id: 'api_boost',
          name: 'API Call Boost',
          points: 200,
          value: 1000, // calls
          type: 'api_calls'
        },
        {
          id: 'custom_domain',
          name: 'Custom Domain Month',
          points: 300,
          value: 1, // month
          type: 'feature'
        }
      ],
      tiers: {
        bronze: { minPoints: 0, multiplier: 1.0, benefits: ['basic_support'] },
        silver: { minPoints: 500, multiplier: 1.25, benefits: ['priority_support', 'bonus_points'] },
        gold: { minPoints: 2000, multiplier: 1.5, benefits: ['dedicated_support', 'exclusive_content', 'bonus_points'] },
        platinum: { minPoints: 5000, multiplier: 2.0, benefits: ['white_glove_support', 'early_access', 'exclusive_content', 'bonus_points'] }
      },
      expiryMonths: 24, // Points expire after 24 months
      bonusEvents: {
        account_anniversary: 100,
        referral_milestone: 50,
        community_contribution: 25
      }
    });
  }

  getLoyaltyConfig() {
    return this.loyaltyProgram.get('config');
  }

  async awardLoyaltyPoints(userId, action, multiplier = 1) {
    const config = this.getLoyaltyConfig();
    const pointsPerAction = config.pointsPerAction;

    if (!pointsPerAction[action]) {
      return; // Action not configured for points
    }

    const basePoints = pointsPerAction[action];
    const userTier = await this.getUserLoyaltyTier(userId);
    const tierMultiplier = config.tiers[userTier].multiplier;

    const totalPoints = Math.floor(basePoints * tierMultiplier * multiplier);

    // Update user points
    await this.updateUserLoyaltyPoints(userId, totalPoints);

    // Check for tier upgrade
    await this.checkLoyaltyTierUpgrade(userId);

    // Log the points award
    await this.logPointsTransaction(userId, 'earned', totalPoints, action);

    return totalPoints;
  }

  async redeemLoyaltyPoints(userId, rewardId) {
    const config = this.getLoyaltyConfig();
    const reward = config.redemptionOptions.find(r => r.id === rewardId);

    if (!reward) {
      throw new Error('Reward not found');
    }

    const userPoints = await this.getUserLoyaltyPoints(userId);

    if (userPoints < reward.points) {
      throw new Error('Insufficient points');
    }

    // Deduct points
    await this.updateUserLoyaltyPoints(userId, -reward.points);

    // Grant reward
    await this.grantLoyaltyReward(userId, reward);

    // Log the redemption
    await this.logPointsTransaction(userId, 'redeemed', -reward.points, `reward_${rewardId}`);

    return reward;
  }

  async getUserLoyaltyProfile(userId) {
    const cacheKey = `loyalty_profile:${userId}`;
    const cached = this.cache.get(cacheKey);

    if (cached) return cached;

    const [points, tier, history, availableRewards] = await Promise.all([
      this.getUserLoyaltyPoints(userId),
      this.getUserLoyaltyTier(userId),
      this.getUserPointsHistory(userId, 10),
      this.getAvailableRewards(userId)
    ]);

    const profile = {
      userId,
      currentPoints: points,
      currentTier: tier,
      tierBenefits: this.getLoyaltyConfig().tiers[tier].benefits,
      pointsToNextTier: await this.getPointsToNextTier(userId),
      recentActivity: history,
      availableRewards,
      nextExpiry: await this.getNextPointsExpiry(userId),
      lifetimePoints: await this.getLifetimePoints(userId)
    };

    this.cache.set(cacheKey, profile, 300000); // 5 minutes
    return profile;
  }

  async getUserLoyaltyPoints(userId) {
    const query = 'SELECT points FROM user_loyalty WHERE user_id = $1';
    const result = await db.query(query, [userId]);

    if (result.rows.length === 0) {
      // Initialize user loyalty if not exists
      await this.initializeUserLoyalty(userId);
      return 0;
    }

    return parseInt(result.rows[0].points) || 0;
  }

  async getUserLoyaltyTier(userId) {
    const userPoints = await this.getUserLoyaltyPoints(userId);
    const config = this.getLoyaltyConfig();

    if (userPoints >= 5000) return 'platinum';
    if (userPoints >= 2000) return 'gold';
    if (userPoints >= 500) return 'silver';
    return 'bronze';
  }

  async getPointsToNextTier(userId) {
    const userPoints = await this.getUserLoyaltyPoints(userId);
    const currentTier = await this.getUserLoyaltyTier(userId);
    const config = this.getLoyaltyConfig();

    const tierOrder = ['bronze', 'silver', 'gold', 'platinum'];
    const currentTierIndex = tierOrder.indexOf(currentTier);

    if (currentTierIndex === tierOrder.length - 1) {
      return 0; // Already at highest tier
    }

    const nextTier = tierOrder[currentTierIndex + 1];
    const nextTierMinPoints = config.tiers[nextTier].minPoints;

    return Math.max(0, nextTierMinPoints - userPoints);
  }

  async getAvailableRewards(userId) {
    const userPoints = await this.getUserLoyaltyPoints(userId);
    const config = this.getLoyaltyConfig();

    return config.redemptionOptions.filter(reward => userPoints >= reward.points);
  }

  async getUserPointsHistory(userId, limit = 20) {
    const query = `
      SELECT
        action,
        points,
        description,
        created_at
      FROM loyalty_transactions
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT $2
    `;

    const result = await db.query(query, [userId, limit]);
    return result.rows;
  }

  async getLoyaltyMetrics(timeRange = '30d') {
    const query = `
      SELECT
        SUM(CASE WHEN action = 'earned' THEN points ELSE 0 END) as total_points_awarded,
        SUM(CASE WHEN action = 'redeemed' THEN ABS(points) ELSE 0 END) as total_points_redeemed,
        AVG(ul.points) as avg_points_per_user,
        COUNT(DISTINCT lt.user_id) as active_loyalty_users,
        COUNT(CASE WHEN lt.action = 'redeemed' THEN 1 END) as total_redemptions
      FROM user_loyalty ul
      LEFT JOIN loyalty_transactions lt ON ul.user_id = lt.user_id
        AND lt.created_at >= NOW() - INTERVAL '${timeRange}'
    `;

    const result = await db.query(query);
    const data = result.rows[0];

    const [tierDistribution, topEarners] = await Promise.all([
      this.getLoyaltyTierDistribution(),
      this.getTopPointsEarners(10, timeRange)
    ]);

    return {
      totalPointsAwarded: parseInt(data.total_points_awarded) || 0,
      totalPointsRedeemed: parseInt(data.total_points_redeemed) || 0,
      averagePointsPerUser: parseFloat(data.avg_points_per_user) || 0,
      activeLoyaltyUsers: parseInt(data.active_loyalty_users) || 0,
      totalRedemptions: parseInt(data.total_redemptions) || 0,
      redemptionRate: data.total_points_awarded > 0 ?
        (data.total_points_redeemed / data.total_points_awarded) * 100 : 0,
      tierDistribution,
      topEarners
    };
  }

  async getLoyaltyTierDistribution() {
    const query = `
      SELECT
        CASE
          WHEN points >= 5000 THEN 'platinum'
          WHEN points >= 2000 THEN 'gold'
          WHEN points >= 500 THEN 'silver'
          ELSE 'bronze'
        END as tier,
        COUNT(*) as user_count
      FROM user_loyalty
      GROUP BY tier
      ORDER BY user_count DESC
    `;

    const result = await db.query(query);
    const distribution = {};

    result.rows.forEach(row => {
      distribution[row.tier] = parseInt(row.user_count);
    });

    return distribution;
  }

  async getTopPointsEarners(limit = 10, timeRange = '30d') {
    const query = `
      SELECT
        u.username,
        ul.points as current_points,
        SUM(CASE WHEN lt.action = 'earned' THEN lt.points ELSE 0 END) as points_earned_period,
        COUNT(CASE WHEN lt.action = 'redeemed' THEN 1 END) as redemptions_period
      FROM user_loyalty ul
      JOIN users u ON ul.user_id = u.id
      LEFT JOIN loyalty_transactions lt ON ul.user_id = lt.user_id
        AND lt.created_at >= NOW() - INTERVAL '${timeRange}'
      GROUP BY ul.user_id, u.username, ul.points
      ORDER BY ul.points DESC
      LIMIT $1
    `;

    const result = await db.query(query, [limit]);
    return result.rows;
  }

  async awardBonusPoints(userId, eventType, multiplier = 1) {
    const config = this.getLoyaltyConfig();
    const bonusEvents = config.bonusEvents;

    if (!bonusEvents[eventType]) {
      throw new Error(`Unknown bonus event: ${eventType}`);
    }

    const basePoints = bonusEvents[eventType];
    const bonusPoints = Math.floor(basePoints * multiplier);

    await this.updateUserLoyaltyPoints(userId, bonusPoints);
    await this.logPointsTransaction(userId, 'bonus', bonusPoints, eventType);

    return bonusPoints;
  }

  async expireOldPoints() {
    const config = this.getLoyaltyConfig();
    const expiryDate = new Date();
    expiryDate.setMonth(expiryDate.getMonth() - config.expiryMonths);

    // Find points that should expire
    const query = `
      SELECT user_id, SUM(points) as points_to_expire
      FROM loyalty_transactions
      WHERE action = 'earned'
        AND created_at < $1
        AND points > 0
      GROUP BY user_id
    `;

    const result = await db.query(query, [expiryDate.toISOString()]);
    const expiredPoints = result.rows;

    // Expire points for each user
    for (const record of expiredPoints) {
      await this.updateUserLoyaltyPoints(record.user_id, -record.points_to_expire);
      await this.logPointsTransaction(record.user_id, 'expired', -record.points_to_expire, 'point_expiry');
    }

    return expiredPoints.length;
  }

  async getNextPointsExpiry(userId) {
    const config = this.getLoyaltyConfig();
    const expiryDate = new Date();
    expiryDate.setMonth(expiryDate.getMonth() - config.expiryMonths);

    const query = `
      SELECT MIN(created_at) as next_expiry
      FROM loyalty_transactions
      WHERE user_id = $1
        AND action = 'earned'
        AND created_at > $2
    `;

    const result = await db.query(query, [userId, expiryDate.toISOString()]);

    if (result.rows.length === 0 || !result.rows[0].next_expiry) {
      return null;
    }

    const nextExpiry = new Date(result.rows[0].next_expiry);
    nextExpiry.setMonth(nextExpiry.getMonth() + config.expiryMonths);

    return nextExpiry.toISOString();
  }

  async getLifetimePoints(userId) {
    const query = `
      SELECT
        SUM(CASE WHEN action = 'earned' THEN points ELSE 0 END) as lifetime_earned,
        SUM(CASE WHEN action = 'redeemed' THEN ABS(points) ELSE 0 END) as lifetime_redeemed,
        SUM(CASE WHEN action = 'expired' THEN ABS(points) ELSE 0 END) as lifetime_expired
      FROM loyalty_transactions
      WHERE user_id = $1
    `;

    const result = await db.query(query, [userId]);
    const data = result.rows[0];

    return {
      earned: parseInt(data.lifetime_earned) || 0,
      redeemed: parseInt(data.lifetime_redeemed) || 0,
      expired: parseInt(data.lifetime_expired) || 0,
      net: (parseInt(data.lifetime_earned) || 0) - (parseInt(data.lifetime_redeemed) || 0) - (parseInt(data.lifetime_expired) || 0)
    };
  }

  async checkLoyaltyTierUpgrade(userId) {
    const currentTier = await this.getUserLoyaltyTier(userId);
    const userPoints = await this.getUserLoyaltyPoints(userId);
    const config = this.getLoyaltyConfig();

    // Check if user qualifies for a higher tier
    let newTier = 'bronze';
    if (userPoints >= 5000) newTier = 'platinum';
    else if (userPoints >= 2000) newTier = 'gold';
    else if (userPoints >= 500) newTier = 'silver';

    if (newTier !== currentTier) {
      // Update user tier in database
      await this.updateUserLoyaltyTier(userId, newTier);

      // Award bonus points for tier upgrade
      await this.awardBonusPoints(userId, 'tier_upgrade', 1);

      // Log tier change
      await this.logTierChange(userId, currentTier, newTier);

      return { upgraded: true, from: currentTier, to: newTier };
    }

    return { upgraded: false, current: currentTier };
  }

  // Database operations
  async initializeUserLoyalty(userId) {
    const query = `
      INSERT INTO user_loyalty (user_id, points, tier, created_at)
      VALUES ($1, 0, 'bronze', NOW())
      ON CONFLICT (user_id) DO NOTHING
    `;

    await db.query(query, [userId]);
  }

  async updateUserLoyaltyPoints(userId, pointsDelta) {
    // Ensure user loyalty record exists
    await this.initializeUserLoyalty(userId);

    const query = `
      UPDATE user_loyalty
      SET points = GREATEST(0, points + $1), updated_at = NOW()
      WHERE user_id = $2
    `;

    await db.query(query, [pointsDelta, userId]);

    // Clear cache
    this.cache.delete(`loyalty_profile:${userId}`);
  }

  async updateUserLoyaltyTier(userId, newTier) {
    const query = `
      UPDATE user_loyalty
      SET tier = $1, updated_at = NOW()
      WHERE user_id = $2
    `;

    await db.query(query, [newTier, userId]);
  }

  async logPointsTransaction(userId, action, points, description) {
    const query = `
      INSERT INTO loyalty_transactions (user_id, action, points, description, created_at)
      VALUES ($1, $2, $3, $4, NOW())
    `;

    await db.query(query, [userId, action, points, description]);
  }

  async logTierChange(userId, fromTier, toTier) {
    const query = `
      INSERT INTO loyalty_tier_changes (user_id, from_tier, to_tier, changed_at)
      VALUES ($1, $2, $3, NOW())
    `;

    await db.query(query, [userId, fromTier, toTier]);
  }

  async grantLoyaltyReward(userId, reward) {
    // Implementation would depend on reward type
    switch (reward.type) {
      case 'storage':
        await this.grantStorageReward(userId, reward.value);
        break;
      case 'subscription':
        await this.grantSubscriptionReward(userId, reward.value);
        break;
      case 'api_calls':
        await this.grantApiReward(userId, reward.value);
        break;
      case 'feature':
        await this.grantFeatureReward(userId, reward.id, reward.value);
        break;
      default:
        console.log(`Unknown reward type: ${reward.type} for user ${userId}`);
    }
  }

  async grantStorageReward(userId, additionalMB) {
    // Implementation would update user's storage limit
    console.log(`Granting ${additionalMB}MB storage to user ${userId}`);
  }

  async grantSubscriptionReward(userId, months) {
    // Implementation would extend subscription
    console.log(`Granting ${months} month(s) premium to user ${userId}`);
  }

  async grantApiReward(userId, additionalCalls) {
    // Implementation would increase API limit
    console.log(`Granting ${additionalCalls} API calls to user ${userId}`);
  }

  async grantFeatureReward(userId, featureId, duration) {
    // Implementation would enable feature for specified duration
    console.log(`Granting feature ${featureId} for ${duration} month(s) to user ${userId}`);
  }
}

module.exports = LoyaltyManager;
