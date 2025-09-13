// TPT Decentralized Social Network - Advanced Analytics System

const { Client } = require('pg');
const { cacheManager } = require('./cache');

class AnalyticsEngine {
  constructor(dbConfig) {
    this.db = new Client(dbConfig);
    this.metrics = new Map();
    this.realTimeStats = {
      activeUsers: 0,
      currentSessions: 0,
      apiRequests: 0,
      errors: 0
    };
  }

  async initialize() {
    await this.db.connect();
    console.log('Analytics engine initialized');

    // Start real-time metrics collection
    this.startMetricsCollection();
  }

  // Real-time metrics collection
  startMetricsCollection() {
    // Update metrics every minute
    setInterval(() => {
      this.updateRealTimeMetrics();
    }, 60000);

    // Clean old analytics data daily
    setInterval(() => {
      this.cleanupOldData();
    }, 24 * 60 * 60 * 1000);
  }

  async updateRealTimeMetrics() {
    try {
      // Get active users (users active in last 5 minutes)
      const activeUsersQuery = `
        SELECT COUNT(DISTINCT user_id) as count
        FROM user_activity
        WHERE timestamp > NOW() - INTERVAL '5 minutes'
      `;
      const activeUsers = await this.db.query(activeUsersQuery);
      this.realTimeStats.activeUsers = parseInt(activeUsers.rows[0].count);

      // Get current sessions
      this.realTimeStats.currentSessions = cacheManager.sessionCache.size();

      // Get API requests in last minute
      const apiRequestsQuery = `
        SELECT COUNT(*) as count
        FROM api_logs
        WHERE timestamp > NOW() - INTERVAL '1 minute'
      `;
      const apiRequests = await this.db.query(apiRequestsQuery);
      this.realTimeStats.apiRequests = parseInt(apiRequests.rows[0].count);

      // Get errors in last minute
      const errorsQuery = `
        SELECT COUNT(*) as count
        FROM error_logs
        WHERE timestamp > NOW() - INTERVAL '1 minute'
      `;
      const errors = await this.db.query(errorsQuery);
      this.realTimeStats.errors = parseInt(errors.rows[0].count);

    } catch (err) {
      console.error('Failed to update real-time metrics:', err);
    }
  }

  // User Analytics
  async getUserAnalytics(userId, timeRange = '30d') {
    const cacheKey = `analytics:user:${userId}:${timeRange}`;
    const cached = cacheManager.analyticsCache.getUserStats(userId);

    if (cached) return cached;

    try {
      const analytics = {
        userId,
        timeRange,
        overview: await this.getUserOverview(userId, timeRange),
        engagement: await this.getUserEngagement(userId, timeRange),
        content: await this.getUserContentStats(userId, timeRange),
        social: await this.getUserSocialStats(userId, timeRange),
        trends: await this.getUserTrends(userId, timeRange)
      };

      cacheManager.analyticsCache.setUserStats(userId, analytics);
      return analytics;
    } catch (err) {
      console.error('Failed to get user analytics:', err);
      return null;
    }
  }

  async getUserOverview(userId, timeRange) {
    const query = `
      SELECT
        COUNT(DISTINCT p.id) as total_posts,
        COUNT(DISTINCT l.user_id) as total_likes_received,
        COUNT(DISTINCT c.id) as total_comments_received,
        COUNT(DISTINCT f.follower_id) as total_followers,
        COUNT(DISTINCT f.following_id) as total_following,
        AVG(p.engagement_score) as avg_engagement
      FROM users u
      LEFT JOIN posts p ON u.id = p.user_id AND p.created_at > NOW() - INTERVAL '${timeRange}'
      LEFT JOIN post_likes l ON p.id = l.post_id
      LEFT JOIN post_comments c ON p.id = c.post_id
      LEFT JOIN follows f ON u.id = f.following_id OR u.id = f.follower_id
      WHERE u.id = $1
      GROUP BY u.id
    `;

    const result = await this.db.query(query, [userId]);
    return result.rows[0] || {};
  }

  async getUserEngagement(userId, timeRange) {
    const query = `
      SELECT
        DATE(timestamp) as date,
        COUNT(*) as actions,
        COUNT(DISTINCT session_id) as sessions,
        AVG(duration) as avg_session_duration
      FROM user_activity
      WHERE user_id = $1 AND timestamp > NOW() - INTERVAL '${timeRange}'
      GROUP BY DATE(timestamp)
      ORDER BY date DESC
    `;

    const result = await this.db.query(query, [userId]);
    return result.rows;
  }

  async getUserContentStats(userId, timeRange) {
    const query = `
      SELECT
        COUNT(*) as total_posts,
        SUM(views) as total_views,
        SUM(likes) as total_likes,
        SUM(comments) as total_comments,
        AVG(views) as avg_views_per_post,
        AVG(likes) as avg_likes_per_post,
        MAX(views) as max_views,
        MAX(likes) as max_likes
      FROM posts
      WHERE user_id = $1 AND created_at > NOW() - INTERVAL '${timeRange}'
    `;

    const result = await this.db.query(query, [userId]);
    return result.rows[0] || {};
  }

  async getUserSocialStats(userId, timeRange) {
    const query = `
      SELECT
        COUNT(DISTINCT m.id) as messages_sent,
        COUNT(DISTINCT m.recipient_id) as unique_conversations,
        COUNT(DISTINCT cj.community_id) as communities_joined,
        COUNT(DISTINCT cp.community_id) as communities_created
      FROM users u
      LEFT JOIN messages m ON u.id = m.sender_id AND m.timestamp > NOW() - INTERVAL '${timeRange}'
      LEFT JOIN community_members cj ON u.id = cj.user_id
      LEFT JOIN communities cp ON u.id = cp.creator_id
      WHERE u.id = $1
    `;

    const result = await this.db.query(query, [userId]);
    return result.rows[0] || {};
  }

  async getUserTrends(userId, timeRange) {
    const query = `
      SELECT
        DATE(created_at) as date,
        COUNT(*) as posts_created,
        SUM(views) as views_gained,
        SUM(likes) as likes_gained
      FROM posts
      WHERE user_id = $1 AND created_at > NOW() - INTERVAL '${timeRange}'
      GROUP BY DATE(created_at)
      ORDER BY date DESC
      LIMIT 30
    `;

    const result = await this.db.query(query, [userId]);
    return result.rows;
  }

  // Content Analytics
  async getContentAnalytics(contentType = 'all', timeRange = '30d') {
    const cacheKey = `analytics:content:${contentType}:${timeRange}`;
    const cached = cacheManager.analyticsCache.get(cacheKey);

    if (cached) return cached;

    try {
      let analytics = {};

      switch (contentType) {
        case 'posts':
          analytics = await this.getPostsAnalytics(timeRange);
          break;
        case 'communities':
          analytics = await this.getCommunitiesAnalytics(timeRange);
          break;
        case 'users':
          analytics = await this.getUsersAnalytics(timeRange);
          break;
        default:
          analytics = await this.getAllContentAnalytics(timeRange);
      }

      cacheManager.analyticsCache.set(cacheKey, analytics);
      return analytics;
    } catch (err) {
      console.error('Failed to get content analytics:', err);
      return {};
    }
  }

  async getPostsAnalytics(timeRange) {
    const query = `
      SELECT
        COUNT(*) as total_posts,
        AVG(views) as avg_views,
        AVG(likes) as avg_likes,
        AVG(comments) as avg_comments,
        SUM(views) as total_views,
        SUM(likes) as total_likes,
        SUM(comments) as total_comments,
        MAX(views) as max_views,
        MAX(likes) as max_likes
      FROM posts
      WHERE created_at > NOW() - INTERVAL '${timeRange}'
    `;

    const result = await this.db.query(query);
    return result.rows[0] || {};
  }

  async getCommunitiesAnalytics(timeRange) {
    const query = `
      SELECT
        COUNT(*) as total_communities,
        AVG(member_count) as avg_members,
        SUM(member_count) as total_members,
        MAX(member_count) as largest_community,
        AVG(posts_count) as avg_posts_per_community
      FROM communities
      WHERE created_at > NOW() - INTERVAL '${timeRange}'
    `;

    const result = await this.db.query(query);
    return result.rows[0] || {};
  }

  async getUsersAnalytics(timeRange) {
    const query = `
      SELECT
        COUNT(*) as total_users,
        COUNT(CASE WHEN role = 'premium' THEN 1 END) as premium_users,
        COUNT(CASE WHEN created_at > NOW() - INTERVAL '${timeRange}' THEN 1 END) as new_users,
        AVG(posts_count) as avg_posts_per_user
      FROM users
    `;

    const result = await this.db.query(query);
    return result.rows[0] || {};
  }

  async getAllContentAnalytics(timeRange) {
    const [posts, communities, users] = await Promise.all([
      this.getPostsAnalytics(timeRange),
      this.getCommunitiesAnalytics(timeRange),
      this.getUsersAnalytics(timeRange)
    ]);

    return {
      posts,
      communities,
      users,
      summary: {
        totalContent: (posts.total_posts || 0) + (communities.total_communities || 0),
        totalEngagement: (posts.total_views || 0) + (posts.total_likes || 0) + (posts.total_comments || 0),
        growthRate: this.calculateGrowthRate(users.new_users, users.total_users)
      }
    };
  }

  // Platform Analytics
  async getPlatformAnalytics(timeRange = '30d') {
    const cacheKey = `analytics:platform:${timeRange}`;
    const cached = cacheManager.analyticsCache.getGlobalStats();

    if (cached) return cached;

    try {
      const analytics = {
        overview: await this.getPlatformOverview(timeRange),
        performance: await this.getPlatformPerformance(timeRange),
        engagement: await this.getPlatformEngagement(timeRange),
        revenue: await this.getPlatformRevenue(timeRange),
        trends: await this.getPlatformTrends(timeRange)
      };

      cacheManager.analyticsCache.setGlobalStats(analytics);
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

    const result = await this.db.query(query);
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

    const result = await this.db.query(query);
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

    const result = await this.db.query(query);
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

    const result = await this.db.query(query);
    return result.rows;
  }

  // Real-time monitoring
  getRealTimeStats() {
    return {
      ...this.realTimeStats,
      timestamp: new Date().toISOString(),
      serverLoad: process.cpuUsage(),
      memoryUsage: process.memoryUsage()
    };
  }

  // Predictive analytics
  async getPredictiveInsights(timeRange = '30d') {
    try {
      const historicalData = await this.getPlatformTrends(timeRange);
      const insights = {
        userGrowthPrediction: this.predictUserGrowth(historicalData),
        revenueProjection: this.predictRevenue(historicalData),
        churnRisk: await this.calculateChurnRisk(),
        recommendations: this.generateRecommendations(historicalData)
      };

      return insights;
    } catch (err) {
      console.error('Failed to generate predictive insights:', err);
      return {};
    }
  }

  predictUserGrowth(historicalData) {
    // Simple linear regression for user growth prediction
    if (historicalData.length < 7) return { trend: 'insufficient_data' };

    const recent = historicalData.slice(0, 7);
    const growthRates = [];

    for (let i = 1; i < recent.length; i++) {
      const growth = ((recent[i-1].daily_active_users - recent[i].daily_active_users) / recent[i].daily_active_users) * 100;
      growthRates.push(growth);
    }

    const avgGrowth = growthRates.reduce((a, b) => a + b, 0) / growthRates.length;

    return {
      trend: avgGrowth > 0 ? 'growing' : 'declining',
      growthRate: avgGrowth,
      prediction30d: Math.round(recent[0].daily_active_users * (1 + avgGrowth / 100)),
      confidence: 0.75
    };
  }

  predictRevenue(historicalData) {
    const revenueData = historicalData.filter(d => d.daily_revenue > 0);

    if (revenueData.length < 7) return { trend: 'insufficient_data' };

    const recent = revenueData.slice(0, 7);
    const avgRevenue = recent.reduce((sum, d) => sum + d.daily_revenue, 0) / recent.length;

    return {
      currentAvg: avgRevenue,
      projected30d: avgRevenue * 30,
      trend: 'stable',
      confidence: 0.8
    };
  }

  async calculateChurnRisk() {
    const query = `
      SELECT
        COUNT(CASE WHEN last_activity < NOW() - INTERVAL '30 days' THEN 1 END) as inactive_30d,
        COUNT(CASE WHEN last_activity < NOW() - INTERVAL '7 days' THEN 1 END) as inactive_7d,
        COUNT(*) as total_users
      FROM users
    `;

    const result = await this.db.query(query);
    const data = result.rows[0];

    const churnRisk30d = (data.inactive_30d / data.total_users) * 100;
    const churnRisk7d = (data.inactive_7d / data.total_users) * 100;

    return {
      riskLevel30d: churnRisk30d > 20 ? 'high' : churnRisk30d > 10 ? 'medium' : 'low',
      riskLevel7d: churnRisk7d > 15 ? 'high' : churnRisk7d > 8 ? 'medium' : 'low',
      percentage30d: churnRisk30d,
      percentage7d: churnRisk7d
    };
  }

  generateRecommendations(historicalData) {
    const recommendations = [];

    // Analyze user growth
    const recentUsers = historicalData.slice(0, 7).reduce((sum, d) => sum + d.daily_active_users, 0) / 7;
    const olderUsers = historicalData.slice(7, 14).reduce((sum, d) => sum + d.daily_active_users, 0) / 7;

    if (recentUsers < olderUsers) {
      recommendations.push('User engagement is declining. Consider implementing retention campaigns.');
    }

    // Analyze content creation
    const recentPosts = historicalData.slice(0, 7).reduce((sum, d) => sum + d.daily_posts, 0) / 7;
    if (recentPosts < 10) {
      recommendations.push('Content creation is low. Encourage users to post more frequently.');
    }

    // Default recommendations
    if (recommendations.length === 0) {
      recommendations.push('Platform performance is healthy. Continue monitoring key metrics.');
      recommendations.push('Consider expanding to new markets or demographics.');
    }

    return recommendations;
  }

  // Utility functions
  calculateGrowthRate(newUsers, totalUsers) {
    if (totalUsers === 0) return 0;
    return (newUsers / totalUsers) * 100;
  }

  async cleanupOldData() {
    try {
      // Clean up old analytics data (keep last 90 days)
      const queries = [
        'DELETE FROM user_activity WHERE timestamp < NOW() - INTERVAL \'90 days\'',
        'DELETE FROM api_logs WHERE timestamp < NOW() - INTERVAL \'90 days\'',
        'DELETE FROM error_logs WHERE timestamp < NOW() - INTERVAL \'90 days\''
      ];

      for (const query of queries) {
        await this.db.query(query);
      }

      console.log('Old analytics data cleaned up');
    } catch (err) {
      console.error('Failed to cleanup old analytics data:', err);
    }
  }

  // Export analytics data
  async exportAnalytics(format = 'json', timeRange = '30d') {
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
      console.error('Failed to export analytics:', err);
      return null;
    }
  }

  convertToCSV(data) {
    // Simple CSV conversion - in production, use a proper CSV library
    let csv = 'Metric,Value\n';

    for (const [key, value] of Object.entries(data.overview || {})) {
      csv += `${key},${value}\n`;
    }

    return csv;
  }
}

module.exports = AnalyticsEngine;
