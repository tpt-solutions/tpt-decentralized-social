const { db } = require('../../config/database');
const { cacheManager } = require('../../cache');

class UserAnalytics {
  constructor() {
    this.cache = cacheManager.analyticsCache;
  }

  async getUserAnalytics(userId, timeRange = '30d') {
    const cacheKey = `analytics:user:${userId}:${timeRange}`;
    const cached = this.cache.getUserStats(userId);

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

      this.cache.setUserStats(userId, analytics);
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

    const result = await db.query(query, [userId]);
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

    const result = await db.query(query, [userId]);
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

    const result = await db.query(query, [userId]);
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

    const result = await db.query(query, [userId]);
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

    const result = await db.query(query, [userId]);
    return result.rows;
  }

  async getUserActivityHeatmap(userId, timeRange = '30d') {
    const query = `
      SELECT
        EXTRACT(hour FROM timestamp) as hour,
        EXTRACT(dow FROM timestamp) as day_of_week,
        COUNT(*) as activity_count
      FROM user_activity
      WHERE user_id = $1 AND timestamp > NOW() - INTERVAL '${timeRange}'
      GROUP BY hour, day_of_week
      ORDER BY day_of_week, hour
    `;

    const result = await db.query(query, [userId]);
    return result.rows;
  }

  async getUserRetentionMetrics(userId) {
    const query = `
      SELECT
        CASE
          WHEN last_activity > NOW() - INTERVAL '1 day' THEN 'daily'
          WHEN last_activity > NOW() - INTERVAL '7 days' THEN 'weekly'
          WHEN last_activity > NOW() - INTERVAL '30 days' THEN 'monthly'
          ELSE 'inactive'
        END as retention_status,
        last_activity,
        created_at,
        EXTRACT(day FROM NOW() - created_at) as account_age_days
      FROM users
      WHERE id = $1
    `;

    const result = await db.query(query, [userId]);
    return result.rows[0] || {};
  }

  async getUserEngagementScore(userId, timeRange = '30d') {
    const engagement = await this.getUserEngagement(userId, timeRange);
    const content = await this.getUserContentStats(userId, timeRange);
    const social = await this.getUserSocialStats(userId, timeRange);

    // Calculate engagement score based on various metrics
    const score = (
      (engagement.reduce((sum, day) => sum + day.actions, 0) * 0.3) +
      (content.total_views || 0) * 0.25 +
      (content.total_likes || 0) * 0.2 +
      (social.messages_sent || 0) * 0.15 +
      (social.communities_joined || 0) * 0.1
    );

    return {
      score: Math.round(score),
      level: score > 1000 ? 'highly_engaged' : score > 500 ? 'moderately_engaged' : score > 100 ? 'somewhat_engaged' : 'low_engagement',
      breakdown: {
        activity: engagement.reduce((sum, day) => sum + day.actions, 0),
        content: content.total_views || 0,
        social: social.messages_sent || 0
      }
    };
  }
}

module.exports = UserAnalytics;
