const { db } = require('../../config/database');
const { cacheManager } = require('../../cache');

class ContentAnalytics {
  constructor() {
    this.cache = cacheManager.analyticsCache;
  }

  async getContentAnalytics(contentType = 'all', timeRange = '30d') {
    const cacheKey = `analytics:content:${contentType}:${timeRange}`;
    const cached = this.cache.get(cacheKey);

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

      this.cache.set(cacheKey, analytics);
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

    const result = await db.query(query);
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

    const result = await db.query(query);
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

    const result = await db.query(query);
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

  async getTopPerformingContent(type = 'posts', limit = 10, timeRange = '30d') {
    let query;

    switch (type) {
      case 'posts':
        query = `
          SELECT
            p.id,
            p.content,
            p.views,
            p.likes,
            p.comments,
            u.username as author,
            p.created_at,
            (p.views * 0.3 + p.likes * 0.4 + p.comments * 0.3) as engagement_score
          FROM posts p
          JOIN users u ON p.user_id = u.id
          WHERE p.created_at > NOW() - INTERVAL '${timeRange}'
          ORDER BY engagement_score DESC
          LIMIT $1
        `;
        break;
      case 'communities':
        query = `
          SELECT
            c.id,
            c.name,
            c.description,
            c.member_count,
            c.posts_count,
            u.username as creator,
            c.created_at,
            (c.member_count * 0.6 + c.posts_count * 0.4) as growth_score
          FROM communities c
          JOIN users u ON c.creator_id = u.id
          WHERE c.created_at > NOW() - INTERVAL '${timeRange}'
          ORDER BY growth_score DESC
          LIMIT $1
        `;
        break;
      default:
        return [];
    }

    const result = await db.query(query, [limit]);
    return result.rows;
  }

  async getContentTrends(timeRange = '30d') {
    const query = `
      SELECT
        DATE(created_at) as date,
        COUNT(*) as posts_created,
        SUM(views) as total_views,
        SUM(likes) as total_likes,
        SUM(comments) as total_comments,
        AVG(views) as avg_views_per_post,
        AVG(likes) as avg_likes_per_post
      FROM posts
      WHERE created_at > NOW() - INTERVAL '${timeRange}'
      GROUP BY DATE(created_at)
      ORDER BY date DESC
    `;

    const result = await db.query(query);
    return result.rows;
  }

  async getContentEngagementMetrics(timeRange = '30d') {
    const query = `
      SELECT
        COUNT(*) as total_posts,
        AVG(views) as avg_views,
        AVG(likes) as avg_likes,
        AVG(comments) as avg_comments,
        STDDEV(views) as views_stddev,
        STDDEV(likes) as likes_stddev,
        PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY views) as median_views,
        PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY likes) as median_likes
      FROM posts
      WHERE created_at > NOW() - INTERVAL '${timeRange}'
    `;

    const result = await db.query(query);
    return result.rows[0] || {};
  }

  async getContentQualityMetrics(timeRange = '30d') {
    const query = `
      SELECT
        AVG(LENGTH(content)) as avg_content_length,
        COUNT(CASE WHEN LENGTH(content) > 500 THEN 1 END) as long_posts,
        COUNT(CASE WHEN LENGTH(content) < 50 THEN 1 END) as short_posts,
        COUNT(CASE WHEN content LIKE '%http%' THEN 1 END) as posts_with_links,
        COUNT(CASE WHEN content LIKE '%@%' THEN 1 END) as posts_with_mentions,
        COUNT(CASE WHEN content LIKE '%#%' THEN 1 END) as posts_with_hashtags
      FROM posts
      WHERE created_at > NOW() - INTERVAL '${timeRange}'
    `;

    const result = await db.query(query);
    return result.rows[0] || {};
  }

  async getContentVelocity(timeRange = '7d') {
    const query = `
      SELECT
        DATE(created_at) as date,
        COUNT(*) as posts_count,
        EXTRACT(hour FROM created_at) as hour,
        COUNT(*) as posts_by_hour
      FROM posts
      WHERE created_at > NOW() - INTERVAL '${timeRange}'
      GROUP BY DATE(created_at), EXTRACT(hour FROM created_at)
      ORDER BY date DESC, hour DESC
    `;

    const result = await db.query(query);
    return result.rows;
  }

  calculateGrowthRate(newUsers, totalUsers) {
    if (totalUsers === 0) return 0;
    return (newUsers / totalUsers) * 100;
  }

  async getContentCategories(timeRange = '30d') {
    const query = `
      SELECT
        category,
        COUNT(*) as post_count,
        SUM(views) as total_views,
        SUM(likes) as total_likes,
        AVG(views) as avg_views,
        AVG(likes) as avg_likes
      FROM posts
      WHERE created_at > NOW() - INTERVAL '${timeRange}' AND category IS NOT NULL
      GROUP BY category
      ORDER BY post_count DESC
    `;

    const result = await db.query(query);
    return result.rows;
  }

  async getContentModerationStats(timeRange = '30d') {
    const query = `
      SELECT
        COUNT(*) as total_posts,
        COUNT(CASE WHEN moderation_status = 'approved' THEN 1 END) as approved_posts,
        COUNT(CASE WHEN moderation_status = 'rejected' THEN 1 END) as rejected_posts,
        COUNT(CASE WHEN moderation_status = 'pending' THEN 1 END) as pending_posts,
        COUNT(CASE WHEN flagged = true THEN 1 END) as flagged_posts
      FROM posts
      WHERE created_at > NOW() - INTERVAL '${timeRange}'
    `;

    const result = await db.query(query);
    return result.rows[0] || {};
  }
}

module.exports = ContentAnalytics;
