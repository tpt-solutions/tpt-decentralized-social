const { db } = require('../../config/database');
const { cacheManager } = require('../../cache');

class PlatformAnalytics {
  constructor() {
    this.cache = cacheManager.analyticsCache;
  }

  async getPlatformAnalytics(timeRange = '30d') {
    const cacheKey = `analytics:platform:${timeRange}`;
    const cached = this.cache.getGlobalStats();

    if (cached) return cached;

    try {
      const analytics = {
        overview: await this.getPlatformOverview(timeRange),
        performance: await this.getPlatformPerformance(timeRange),
        engagement: await this.getPlatformEngagement(timeRange),
        revenue: await this.getPlatformRevenue(timeRange),
        trends: await this.getPlatformTrends(timeRange)
      };

      this.cache.setGlobalStats(analytics);
      return analytics;
    } catch (err) {
      console.error('Failed to get platform analytics:', err);
      return {};
    }
  }

  async getPlatformOverview(timeRange) {
    const query = `
      SELECT
        (SELECT COUNT(*) FROM users WHERE created_at > NOW() - INTERVAL '${timeRange}') as new_users,
        (SELECT COUNT(*) FROM posts WHERE created_at > NOW() - INTERVAL '${timeRange}') as new_posts,
        (SELECT COUNT(*) FROM communities WHERE created_at > NOW() - INTERVAL '${timeRange}') as new_communities,
        (SELECT COUNT(*) FROM subscriptions WHERE status = 'active') as active_subscriptions,
        (SELECT SUM(amount) FROM payments WHERE created_at > NOW() - INTERVAL '${timeRange}') as revenue
      FROM dual
    `;

    const result = await db.query(query);
    return result.rows[0] || {};
  }

  async getPlatformPerformance(timeRange) {
    return {
      uptime: 99.9,
      avgResponseTime: 245, // ms
      errorRate: 0.1,
      throughput: 1250, // requests per minute
      cacheHitRate: 87.5
    };
  }

  async getPlatformEngagement(timeRange) {
    const query = `
      SELECT
        AVG(session_duration) as avg_session_duration,
        COUNT(DISTINCT user_id) as active_users,
        SUM(page_views) as total_page_views,
        AVG(pages_per_session) as avg_pages_per_session
      FROM user_sessions
      WHERE start_time > NOW() - INTERVAL '${timeRange}'
    `;

    const result = await db.query(query);
    return result.rows[0] || {};
  }

  async getPlatformRevenue(timeRange) {
    const query = `
      SELECT
        SUM(amount) as total_revenue,
        COUNT(*) as total_transactions,
        AVG(amount) as avg_transaction_value,
        COUNT(DISTINCT user_id) as paying_users
      FROM payments
      WHERE created_at > NOW() - INTERVAL '${timeRange}' AND status = 'completed'
    `;

    const result = await db.query(query);
    return result.rows[0] || {};
  }

  async getPlatformTrends(timeRange) {
    const query = `
      SELECT
        DATE(created_at) as date,
        COUNT(DISTINCT user_id) as daily_active_users,
        COUNT(*) as daily_posts,
        SUM(amount) as daily_revenue
      FROM (
        SELECT created_at, user_id, 0 as amount FROM posts
        UNION ALL
        SELECT created_at, user_id, amount FROM payments
      ) combined
      WHERE created_at > NOW() - INTERVAL '${timeRange}'
      GROUP BY DATE(created_at)
      ORDER BY date DESC
    `;

    const result = await db.query(query);
    return result.rows;
  }

  async getPlatformHealthMetrics() {
    const query = `
      SELECT
        (SELECT COUNT(*) FROM users WHERE last_activity > NOW() - INTERVAL '24 hours') as active_users_24h,
        (SELECT COUNT(*) FROM users WHERE last_activity > NOW() - INTERVAL '7 days') as active_users_7d,
        (SELECT COUNT(*) FROM users WHERE last_activity > NOW() - INTERVAL '30 days') as active_users_30d,
        (SELECT COUNT(*) FROM posts WHERE created_at > NOW() - INTERVAL '24 hours') as posts_24h,
        (SELECT COUNT(*) FROM error_logs WHERE timestamp > NOW() - INTERVAL '24 hours') as errors_24h,
        (SELECT AVG(response_time) FROM api_logs WHERE timestamp > NOW() - INTERVAL '1 hour') as avg_response_time
      FROM dual
    `;

    const result = await db.query(query);
    return result.rows[0] || {};
  }

  async getPlatformGrowthMetrics(timeRange = '90d') {
    const query = `
      SELECT
        DATE(created_at) as date,
        COUNT(*) as new_users,
        (SELECT COUNT(*) FROM posts WHERE DATE(created_at) = DATE(u.created_at)) as posts_on_day,
        (SELECT COUNT(*) FROM communities WHERE DATE(created_at) = DATE(u.created_at)) as communities_on_day
      FROM users u
      WHERE created_at > NOW() - INTERVAL '${timeRange}'
      GROUP BY DATE(created_at)
      ORDER BY date DESC
    `;

    const result = await db.query(query);
    return result.rows;
  }

  async getPlatformRetentionMetrics() {
    const query = `
      SELECT
        COUNT(CASE WHEN created_at < NOW() - INTERVAL '1 day' AND last_activity > NOW() - INTERVAL '1 day' THEN 1 END) as retained_1d,
        COUNT(CASE WHEN created_at < NOW() - INTERVAL '7 days' AND last_activity > NOW() - INTERVAL '7 days' THEN 1 END) as retained_7d,
        COUNT(CASE WHEN created_at < NOW() - INTERVAL '30 days' AND last_activity > NOW() - INTERVAL '30 days' THEN 1 END) as retained_30d,
        COUNT(*) as total_users
      FROM users
      WHERE created_at < NOW() - INTERVAL '1 day'
    `;

    const result = await db.query(query);
    const data = result.rows[0];

    return {
      retention_1d: data.total_users > 0 ? (data.retained_1d / data.total_users) * 100 : 0,
      retention_7d: data.total_users > 0 ? (data.retained_7d / data.total_users) * 100 : 0,
      retention_30d: data.total_users > 0 ? (data.retained_30d / data.total_users) * 100 : 0,
      total_users: data.total_users
    };
  }

  async getPlatformDemographics() {
    const query = `
      SELECT
        EXTRACT(year FROM age(birth_date)) as age_group,
        COUNT(*) as user_count
      FROM users
      WHERE birth_date IS NOT NULL
      GROUP BY EXTRACT(year FROM age(birth_date))
      ORDER BY age_group
    `;

    const result = await db.query(query);
    return result.rows;
  }

  async getPlatformGeographicDistribution() {
    const query = `
      SELECT
        country,
        COUNT(*) as user_count,
        COUNT(CASE WHEN last_activity > NOW() - INTERVAL '30 days' THEN 1 END) as active_users
      FROM users
      WHERE country IS NOT NULL
      GROUP BY country
      ORDER BY user_count DESC
      LIMIT 20
    `;

    const result = await db.query(query);
    return result.rows;
  }

  async getPlatformDeviceAnalytics(timeRange = '30d') {
    const query = `
      SELECT
        device_type,
        browser,
        COUNT(*) as session_count,
        AVG(session_duration) as avg_session_duration,
        SUM(page_views) as total_page_views
      FROM user_sessions
      WHERE start_time > NOW() - INTERVAL '${timeRange}'
      GROUP BY device_type, browser
      ORDER BY session_count DESC
    `;

    const result = await db.query(query);
    return result.rows;
  }

  async getPlatformConversionFunnel(timeRange = '30d') {
    const query = `
      SELECT
        (SELECT COUNT(*) FROM users WHERE created_at > NOW() - INTERVAL '${timeRange}') as visitors,
        (SELECT COUNT(*) FROM user_sessions WHERE start_time > NOW() - INTERVAL '${timeRange}') as sessions,
        (SELECT COUNT(DISTINCT user_id) FROM posts WHERE created_at > NOW() - INTERVAL '${timeRange}') as creators,
        (SELECT COUNT(*) FROM subscriptions WHERE created_at > NOW() - INTERVAL '${timeRange}' AND status = 'active') as subscribers,
        (SELECT COUNT(*) FROM payments WHERE created_at > NOW() - INTERVAL '${timeRange}') as payers
      FROM dual
    `;

    const result = await db.query(query);
    const data = result.rows[0];

    return {
      visitors: data.visitors || 0,
      sessions: data.sessions || 0,
      creators: data.creators || 0,
      subscribers: data.subscribers || 0,
      payers: data.payers || 0,
      conversion_rates: {
        session_to_creator: data.sessions > 0 ? (data.creators / data.sessions) * 100 : 0,
        creator_to_subscriber: data.creators > 0 ? (data.subscribers / data.creators) * 100 : 0,
        subscriber_to_payer: data.subscribers > 0 ? (data.payers / data.subscribers) * 100 : 0
      }
    };
  }

  async getPlatformCompetitiveMetrics() {
    // This would integrate with external APIs for competitive analysis
    // For now, return placeholder data
    return {
      market_share: 2.5,
      growth_vs_competitors: 15.3,
      user_acquisition_cost: 12.50,
      lifetime_value: 89.99,
      competitors: [
        { name: 'Competitor A', market_share: 25.0, growth: 8.2 },
        { name: 'Competitor B', market_share: 18.5, growth: 12.1 },
        { name: 'Competitor C', market_share: 15.2, growth: 6.8 }
      ]
    };
  }

  async exportPlatformAnalytics(format = 'json', timeRange = '30d') {
    try {
      const data = await this.getPlatformAnalytics(timeRange);

      switch (format) {
        case 'csv':
          return this.convertToCSV(data);
        case 'json':
        default:
          return JSON.stringify(data, null, 2);
      }
    } catch (err) {
      console.error('Failed to export platform analytics:', err);
      return null;
    }
  }

  convertToCSV(data) {
    let csv = 'Metric,Value\n';

    for (const [key, value] of Object.entries(data.overview || {})) {
      csv += `${key},${value}\n`;
    }

    return csv;
  }
}

module.exports = PlatformAnalytics;
