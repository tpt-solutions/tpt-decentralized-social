const { db } = require('../../config/database');
const { cacheManager } = require('../../cache');

class PricingManager {
  constructor() {
    this.cache = cacheManager.analyticsCache;
    this.pricingStrategies = new Map();
    this.initializePricingStrategies();
  }

  initializePricingStrategies() {
    this.pricingStrategies.set('dynamic_pricing', {
      enabled: true,
      factors: {
        demand: 0.1, // 10% price increase during high demand
        competition: -0.05, // 5% price decrease for competition
        seasonality: 0.15, // 15% seasonal adjustment
        user_segment: 0.2 // 20% segment-based pricing
      },
      updateFrequency: 'daily'
    });

    this.pricingStrategies.set('promotional_pricing', {
      enabled: true,
      promotions: [
        {
          id: 'black_friday',
          name: 'Black Friday Sale',
          discount: 0.3, // 30% off
          startDate: '2025-11-29',
          endDate: '2025-12-02',
          targetTiers: ['basic', 'pro']
        },
        {
          id: 'student_discount',
          name: 'Student Discount',
          discount: 0.5, // 50% off
          verificationRequired: true,
          targetTiers: ['basic', 'pro']
        }
      ]
    });
  }

  async calculateDynamicPrice(basePrice, tierId, userId, context = {}) {
    let adjustedPrice = basePrice;

    // Apply demand-based adjustment
    adjustedPrice = await this.applyDemandPricing(adjustedPrice, context);

    // Apply competitive pricing
    adjustedPrice = await this.applyCompetitivePricing(adjustedPrice, tierId);

    // Apply seasonal adjustments
    adjustedPrice = await this.applySeasonalPricing(adjustedPrice);

    // Apply user segment pricing
    adjustedPrice = await this.applySegmentPricing(adjustedPrice, userId);

    return Math.round(adjustedPrice * 100) / 100; // Round to 2 decimal places
  }

  async applyDemandPricing(basePrice, context) {
    // Analyze current demand patterns
    const demandMultiplier = await this.calculateDemandMultiplier(context);
    return basePrice * (1 + demandMultiplier);
  }

  async applyCompetitivePricing(basePrice, tierId) {
    // Check competitor pricing (would integrate with external APIs)
    const competitorAdjustment = await this.getCompetitorPricingAdjustment(tierId);
    return basePrice * (1 + competitorAdjustment);
  }

  async applySeasonalPricing(basePrice) {
    const currentMonth = new Date().getMonth() + 1; // 1-12
    const seasonalMultipliers = {
      11: 0.05, // November (Black Friday)
      12: 0.10, // December (Holiday season)
      1: -0.05,  // January (Post-holiday dip)
      6: 0.03,   // June (Summer promotion)
      7: 0.03,   // July (Summer promotion)
      8: 0.03    // August (Back to school)
    };

    const seasonalAdjustment = seasonalMultipliers[currentMonth] || 0;
    return basePrice * (1 + seasonalAdjustment);
  }

  async applySegmentPricing(basePrice, userId) {
    // Analyze user segment and apply pricing
    const userSegment = await this.determineUserSegment(userId);
    const segmentMultipliers = {
      'enterprise': -0.1,    // 10% discount for enterprise
      'startup': -0.05,      // 5% discount for startups
      'individual': 0,       // No adjustment
      'student': -0.15,      // 15% discount for students
      'non_profit': -0.2     // 20% discount for non-profits
    };

    const segmentAdjustment = segmentMultipliers[userSegment] || 0;
    return basePrice * (1 + segmentAdjustment);
  }

  async validatePromoCode(code, tierId) {
    const promotions = await this.getActivePromotions();

    for (const promotion of promotions) {
      if (promotion.code === code && promotion.targetTiers.includes(tierId)) {
        // Check if promotion is still valid
        const now = new Date();
        const startDate = new Date(promotion.startDate);
        const endDate = new Date(promotion.endDate);

        if (now >= startDate && now <= endDate) {
          return {
            id: promotion.id,
            discount: promotion.discount,
            type: promotion.type || 'percentage',
            description: promotion.description
          };
        }
      }
    }

    return null;
  }

  async getActivePromotions() {
    const cacheKey = 'active_promotions';
    const cached = this.cache.get(cacheKey);

    if (cached) return cached;

    // In a real implementation, this would query the database
    const promotions = [
      {
        id: 'WELCOME20',
        code: 'WELCOME20',
        discount: 0.2,
        type: 'percentage',
        targetTiers: ['basic', 'pro'],
        startDate: '2025-01-01',
        endDate: '2025-12-31',
        description: 'Welcome discount for new users'
      },
      {
        id: 'STUDENT50',
        code: 'STUDENT50',
        discount: 0.5,
        type: 'percentage',
        targetTiers: ['basic', 'pro'],
        startDate: '2025-01-01',
        endDate: '2025-12-31',
        verificationRequired: true,
        description: 'Student discount with verification'
      }
    ];

    this.cache.set(cacheKey, promotions, 3600000); // 1 hour
    return promotions;
  }

  async calculatePriceElasticity() {
    // Calculate price elasticity of demand
    // This would analyze historical pricing and demand data
    const elasticity = -1.2; // Example value (elastic demand)

    // Price elasticity interpretation:
    // > 1: Elastic (demand sensitive to price changes)
    // < 1: Inelastic (demand relatively insensitive to price changes)
    // = 1: Unit elastic

    return elasticity;
  }

  async analyzeCompetitivePricing() {
    // This would integrate with external APIs to monitor competitor pricing
    const competitors = [
      { name: 'Competitor A', price: 15.99, market_share: 25 },
      { name: 'Competitor B', price: 12.99, market_share: 18 },
      { name: 'Competitor C', price: 19.99, market_share: 15 }
    ];

    const avgCompetitorPrice = competitors.reduce((sum, comp) => sum + comp.price, 0) / competitors.length;
    const ourPrice = 15.99; // Our basic tier price

    return {
      competitors,
      avgCompetitorPrice,
      pricePosition: ourPrice > avgCompetitorPrice ? 'premium' : 'value',
      recommendedAdjustment: (avgCompetitorPrice - ourPrice) / ourPrice
    };
  }

  async calculateSegmentPricing() {
    // Calculate optimal pricing for different user segments
    const segments = {
      enterprise: { size: 50, willingnessToPay: 1.5, conversionRate: 0.15 },
      startup: { size: 200, willingnessToPay: 1.2, conversionRate: 0.25 },
      individual: { size: 1000, willingnessToPay: 1.0, conversionRate: 0.35 },
      student: { size: 300, willingnessToPay: 0.7, conversionRate: 0.20 }
    };

    const segmentPricing = {};

    for (const [segment, data] of Object.entries(segments)) {
      segmentPricing[segment] = {
        optimalPrice: 15.99 * data.willingnessToPay,
        expectedRevenue: data.size * data.conversionRate * (15.99 * data.willingnessToPay),
        elasticity: await this.calculateSegmentElasticity(segment)
      };
    }

    return segmentPricing;
  }

  async optimizeDynamicPricing() {
    const currentMetrics = await this.getPricingMetrics();
    const recommendations = [];

    // Analyze price elasticity
    if (currentMetrics.elasticity < -1) {
      recommendations.push({
        action: 'consider_price_increase',
        impact: 'high',
        reason: 'Demand is elastic, potential for price optimization'
      });
    }

    // Analyze competitive position
    if (currentMetrics.competitivePosition === 'below_market') {
      recommendations.push({
        action: 'monitor_competition',
        impact: 'medium',
        reason: 'Pricing below market average, monitor for opportunities'
      });
    }

    // Analyze seasonal trends
    const seasonalAdjustment = await this.calculateSeasonalAdjustment();
    if (Math.abs(seasonalAdjustment) > 0.1) {
      recommendations.push({
        action: 'apply_seasonal_pricing',
        impact: 'high',
        reason: `Seasonal adjustment of ${(seasonalAdjustment * 100).toFixed(1)}% recommended`
      });
    }

    return {
      currentMetrics,
      recommendations,
      optimalPriceRange: await this.calculateOptimalPriceRange()
    };
  }

  async getPricingMetrics(timeRange = '30d') {
    const query = `
      SELECT
        AVG(price) as avg_price,
        COUNT(*) as total_subscriptions,
        SUM(price) as total_revenue,
        COUNT(DISTINCT user_id) as unique_customers
      FROM subscriptions
      WHERE created_at >= NOW() - INTERVAL '${timeRange}' AND status = 'active'
    `;

    const result = await db.query(query);
    const data = result.rows[0];

    return {
      averagePrice: parseFloat(data.avg_price) || 0,
      totalSubscriptions: parseInt(data.total_subscriptions) || 0,
      totalRevenue: parseFloat(data.total_revenue) || 0,
      uniqueCustomers: parseInt(data.unique_customers) || 0,
      elasticity: await this.calculatePriceElasticity(),
      competitivePosition: 'at_market', // Would be calculated from competitor analysis
      priceVariance: await this.calculatePriceVariance(timeRange)
    };
  }

  async calculatePriceVariance(timeRange = '30d') {
    const query = `
      SELECT
        STDDEV(price) as price_stddev,
        AVG(price) as avg_price
      FROM subscriptions
      WHERE created_at >= NOW() - INTERVAL '${timeRange}' AND status = 'active'
    `;

    const result = await db.query(query);
    const data = result.rows[0];

    if (!data.avg_price) return 0;

    return (data.price_stddev / data.avg_price) * 100; // Coefficient of variation as percentage
  }

  async predictRevenueTrend(timeRange = '90d') {
    // Simple trend analysis based on historical data
    const historicalData = await this.getHistoricalPricingData(timeRange);

    if (historicalData.length < 7) {
      return { trend: 'insufficient_data' };
    }

    // Calculate moving averages and trends
    const recent = historicalData.slice(-7);
    const older = historicalData.slice(-14, -7);

    const recentAvg = recent.reduce((sum, d) => sum + d.revenue, 0) / recent.length;
    const olderAvg = older.reduce((sum, d) => sum + d.revenue, 0) / older.length;

    const growthRate = olderAvg > 0 ? ((recentAvg - olderAvg) / olderAvg) * 100 : 0;

    return {
      trend: growthRate > 5 ? 'growing' : growthRate < -5 ? 'declining' : 'stable',
      growthRate: Math.round(growthRate * 100) / 100,
      recentAverage: Math.round(recentAvg * 100) / 100,
      olderAverage: Math.round(olderAvg * 100) / 100,
      confidence: 0.75
    };
  }

  async getHistoricalPricingData(timeRange = '90d') {
    const query = `
      SELECT
        DATE(created_at) as date,
        SUM(price) as revenue,
        COUNT(*) as subscriptions,
        AVG(price) as avg_price
      FROM subscriptions
      WHERE created_at >= NOW() - INTERVAL '${timeRange}' AND status = 'active'
      GROUP BY DATE(created_at)
      ORDER BY date DESC
    `;

    const result = await db.query(query);
    return result.rows;
  }

  async calculateOptimalPriceRange() {
    const basePrice = 15.99; // Basic tier price
    const elasticity = await this.calculatePriceElasticity();

    // Using price elasticity to determine optimal range
    const lowerBound = basePrice * (1 + (0.1 / Math.abs(elasticity))); // 10% increase
    const upperBound = basePrice * (1 - (0.1 / Math.abs(elasticity))); // 10% decrease

    return {
      lowerBound: Math.round(lowerBound * 100) / 100,
      upperBound: Math.round(upperBound * 100) / 100,
      recommendedPrice: Math.round(basePrice * 100) / 100,
      elasticity: elasticity
    };
  }

  async calculateDemandMultiplier(context = {}) {
    // Analyze current demand patterns
    let multiplier = 0;

    // Time-based demand
    const hour = new Date().getHours();
    if (hour >= 9 && hour <= 17) multiplier += 0.05; // Business hours boost

    // Day-based demand
    const day = new Date().getDay();
    if (day >= 1 && day <= 5) multiplier += 0.03; // Weekday boost

    // Seasonal demand
    const month = new Date().getMonth() + 1;
    if ([11, 12, 6, 7].includes(month)) multiplier += 0.02; // Holiday/seasonal boost

    return Math.min(multiplier, 0.15); // Cap at 15% increase
  }

  async getCompetitorPricingAdjustment(tierId) {
    // Simplified competitor analysis
    const competitorPrices = {
      basic: [12.99, 14.99, 16.99],
      pro: [24.99, 27.99, 29.99]
    };

    const ourPrices = {
      basic: 15.99,
      pro: 29.99
    };

    const competitors = competitorPrices[tierId] || [];
    if (competitors.length === 0) return 0;

    const avgCompetitorPrice = competitors.reduce((sum, price) => sum + price, 0) / competitors.length;
    const ourPrice = ourPrices[tierId] || ourPrices.basic;

    // Adjust by 5% towards competitor average, but not more than 10%
    const adjustment = (avgCompetitorPrice - ourPrice) / ourPrice;
    return Math.max(-0.1, Math.min(0.1, adjustment * 0.5));
  }

  async calculateSeasonalAdjustment() {
    const month = new Date().getMonth() + 1;
    const seasonalFactors = {
      1: -0.05,  // Post-holiday dip
      2: -0.02,  // Winter slowdown
      3: 0.02,   // Spring uptick
      4: 0.03,   // Spring promotion
      5: 0.01,   // Pre-summer
      6: 0.05,   // Summer peak
      7: 0.05,   // Summer peak
      8: 0.03,   // Late summer
      9: 0.01,   // Back to school
      10: 0.02,  // Fall buildup
      11: 0.08,  // Holiday season
      12: 0.10   // Holiday peak
    };

    return seasonalFactors[month] || 0;
  }

  async determineUserSegment(userId) {
    // Analyze user characteristics to determine segment
    const userQuery = `
      SELECT
        created_at,
        role,
        (SELECT COUNT(*) FROM posts WHERE user_id = $1) as post_count,
        (SELECT COUNT(*) FROM communities WHERE creator_id = $1) as community_count
      FROM users
      WHERE id = $1
    `;

    const result = await db.query(userQuery, [userId]);
    const user = result.rows[0];

    if (!user) return 'individual';

    // Determine segment based on user characteristics
    if (user.role === 'enterprise' || user.community_count > 5) {
      return 'enterprise';
    } else if (user.post_count > 100 && user.community_count > 0) {
      return 'startup';
    } else if (user.role === 'student') {
      return 'student';
    }

    return 'individual';
  }

  async calculateSegmentElasticity(segment) {
    // Different segments have different price sensitivities
    const elasticities = {
      enterprise: -0.8,   // Less elastic (less sensitive to price)
      startup: -1.2,      // More elastic (more sensitive to price)
      individual: -1.5,   // Highly elastic
      student: -2.0       // Very elastic (price sensitive)
    };

    return elasticities[segment] || -1.5;
  }
}

module.exports = PricingManager;
