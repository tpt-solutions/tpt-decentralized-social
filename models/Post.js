const { db } = require('../config/database');
const { cacheManager } = require('../cache');
const { ErrorFactory, ValidationError, NotFoundError } = require('../utils/errors');

class Post {
  constructor(data = {}) {
    this.id = data.id || null;
    this.userId = data.user_id || data.userId || '';
    this.content = data.content || '';
    this.ipfsHash = data.ipfs_hash || data.ipfsHash || null;
    this.encryptedContent = data.encrypted_content || data.encryptedContent || null;
    this.isPublic = data.is_public !== undefined ? data.isPublic : true;
    this.views = data.views || 0;
    this.likes = data.likes || 0;
    this.comments = data.comments || 0;
    this.shares = data.shares || 0;
    this.engagementScore = data.engagement_score || data.engagementScore || 0;
    this.category = data.category || null;
    this.tags = data.tags || [];
    this.metadata = data.metadata || {};
    this.moderationStatus = data.moderation_status || data.moderationStatus || 'pending';
    this.createdAt = data.created_at || data.createdAt || new Date().toISOString();
    this.updatedAt = data.updated_at || data.updatedAt || new Date().toISOString();
  }

  // Static methods for data retrieval
  static async findById(id) {
    const cacheKey = `post:${id}`;
    const cached = cacheManager.analyticsCache.get(cacheKey);

    if (cached) return new Post(cached);

    const query = 'SELECT * FROM posts WHERE id = $1';
    const result = await db.query(query, [id]);

    if (result.rows.length === 0) {
      throw ErrorFactory.postNotFound(id);
    }

    const post = new Post(result.rows[0]);
    cacheManager.analyticsCache.set(cacheKey, post, 300000); // 5 minutes

    return post;
  }

  static async findByUserId(userId, options = {}) {
    const { limit = 50, offset = 0, includePrivate = false } = options;

    let query = 'SELECT * FROM posts WHERE user_id = $1';
    const params = [userId];
    let paramIndex = 2;

    if (!includePrivate) {
      query += ` AND is_public = $${paramIndex}`;
      params.push(true);
      paramIndex++;
    }

    query += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(limit, offset);

    const result = await db.query(query, params);
    return result.rows.map(row => new Post(row));
  }

  static async findPublic(options = {}) {
    const { limit = 50, offset = 0, category, tags, userId } = options;

    let query = 'SELECT * FROM posts WHERE is_public = true';
    const params = [];
    let paramIndex = 1;

    if (category) {
      query += ` AND category = $${paramIndex}`;
      params.push(category);
      paramIndex++;
    }

    if (tags && tags.length > 0) {
      query += ` AND tags && $${paramIndex}`;
      params.push(tags);
      paramIndex++;
    }

    if (userId) {
      query += ` AND user_id = $${paramIndex}`;
      params.push(userId);
      paramIndex++;
    }

    query += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(limit, offset);

    const result = await db.query(query, params);
    return result.rows.map(row => new Post(row));
  }

  static async findAll(options = {}) {
    const { limit = 50, offset = 0, moderationStatus, isPublic } = options;

    let query = 'SELECT * FROM posts WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (moderationStatus) {
      query += ` AND moderation_status = $${paramIndex}`;
      params.push(moderationStatus);
      paramIndex++;
    }

    if (isPublic !== undefined) {
      query += ` AND is_public = $${paramIndex}`;
      params.push(isPublic);
      paramIndex++;
    }

    query += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(limit, offset);

    const result = await db.query(query, params);
    return result.rows.map(row => new Post(row));
  }

  static async count(options = {}) {
    const { userId, category, isPublic, moderationStatus } = options;

    let query = 'SELECT COUNT(*) as count FROM posts WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (userId) {
      query += ` AND user_id = $${paramIndex}`;
      params.push(userId);
      paramIndex++;
    }

    if (category) {
      query += ` AND category = $${paramIndex}`;
      params.push(category);
      paramIndex++;
    }

    if (isPublic !== undefined) {
      query += ` AND is_public = $${paramIndex}`;
      params.push(isPublic);
      paramIndex++;
    }

    if (moderationStatus) {
      query += ` AND moderation_status = $${paramIndex}`;
      params.push(moderationStatus);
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
      INSERT INTO posts (
        user_id, content, ipfs_hash, encrypted_content, is_public,
        views, likes, comments, shares, engagement_score, category,
        tags, metadata, moderation_status, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
      RETURNING *
    `;

    const values = [
      this.userId,
      this.content,
      this.ipfsHash,
      this.encryptedContent,
      this.isPublic,
      this.views,
      this.likes,
      this.comments,
      this.shares,
      this.engagementScore,
      this.category,
      JSON.stringify(this.tags),
      JSON.stringify(this.metadata),
      this.moderationStatus,
      this.createdAt,
      this.updatedAt
    ];

    const result = await db.query(query, values);
    const savedPost = new Post(result.rows[0]);

    // Clear related caches
    this.clearCaches();

    return savedPost;
  }

  async update(updates = {}) {
    if (!this.id) {
      throw new Error('Cannot update post without ID');
    }

    // Apply updates to instance
    Object.assign(this, updates);
    this.updatedAt = new Date().toISOString();

    // Recalculate engagement score if metrics changed
    if (updates.views !== undefined || updates.likes !== undefined || updates.comments !== undefined) {
      this.engagementScore = this.calculateEngagementScore();
    }

    // Validate updated data
    this.validate();

    const query = `
      UPDATE posts SET
        content = $1, ipfs_hash = $2, encrypted_content = $3, is_public = $4,
        views = $5, likes = $6, comments = $7, shares = $8, engagement_score = $9,
        category = $10, tags = $11, metadata = $12, moderation_status = $13,
        updated_at = $14
      WHERE id = $15
      RETURNING *
    `;

    const values = [
      this.content,
      this.ipfsHash,
      this.encryptedContent,
      this.isPublic,
      this.views,
      this.likes,
      this.comments,
      this.shares,
      this.engagementScore,
      this.category,
      JSON.stringify(this.tags),
      JSON.stringify(this.metadata),
      this.moderationStatus,
      this.updatedAt,
      this.id
    ];

    const result = await db.query(query, values);
    const updatedPost = new Post(result.rows[0]);

    // Clear caches
    this.clearCaches();

    return updatedPost;
  }

  async delete() {
    if (!this.id) {
      throw new Error('Cannot delete post without ID');
    }

    const query = 'DELETE FROM posts WHERE id = $1 RETURNING *';
    const result = await db.query(query, [this.id]);

    if (result.rows.length === 0) {
      throw ErrorFactory.postNotFound(this.id);
    }

    // Clear caches
    this.clearCaches();

    return true;
  }

  // Engagement methods
  async incrementViews() {
    this.views++;
    this.engagementScore = this.calculateEngagementScore();
    await this.update({ views: this.views, engagementScore: this.engagementScore });
  }

  async incrementLikes() {
    this.likes++;
    this.engagementScore = this.calculateEngagementScore();
    await this.update({ likes: this.likes, engagementScore: this.engagementScore });
  }

  async incrementComments() {
    this.comments++;
    this.engagementScore = this.calculateEngagementScore();
    await this.update({ comments: this.comments, engagementScore: this.engagementScore });
  }

  async incrementShares() {
    this.shares++;
    this.engagementScore = this.calculateEngagementScore();
    await this.update({ shares: this.shares, engagementScore: this.engagementScore });
  }

  calculateEngagementScore() {
    // Weighted engagement score calculation
    const viewWeight = 0.1;
    const likeWeight = 1.0;
    const commentWeight = 2.0;
    const shareWeight = 3.0;

    return (
      (this.views * viewWeight) +
      (this.likes * likeWeight) +
      (this.comments * commentWeight) +
      (this.shares * shareWeight)
    );
  }

  // Moderation methods
  async approve() {
    await this.update({ moderationStatus: 'approved' });
  }

  async reject(reason = '') {
    await this.update({
      moderationStatus: 'rejected',
      metadata: { ...this.metadata, rejectionReason: reason }
    });
  }

  async flag(reason = '') {
    await this.update({
      moderationStatus: 'flagged',
      metadata: { ...this.metadata, flagReason: reason }
    });
  }

  // Tagging methods
  addTag(tag) {
    if (!this.tags.includes(tag)) {
      this.tags.push(tag);
    }
  }

  removeTag(tag) {
    this.tags = this.tags.filter(t => t !== tag);
  }

  hasTag(tag) {
    return this.tags.includes(tag);
  }

  // Validation
  validate() {
    if (!this.userId) {
      throw new ValidationError('User ID is required');
    }

    if (!this.content || this.content.trim().length === 0) {
      throw new ValidationError('Post content cannot be empty');
    }

    if (this.content.length > 10000) {
      throw new ValidationError('Post content cannot exceed 10,000 characters');
    }

    if (this.category && this.category.length > 50) {
      throw new ValidationError('Category name cannot exceed 50 characters');
    }

    if (this.tags.length > 10) {
      throw new ValidationError('Cannot have more than 10 tags');
    }

    // Validate moderation status
    const validStatuses = ['pending', 'approved', 'rejected', 'flagged'];
    if (!validStatuses.includes(this.moderationStatus)) {
      throw new ValidationError(`Invalid moderation status. Must be one of: ${validStatuses.join(', ')}`);
    }
  }

  // Utility methods
  toJSON() {
    return {
      id: this.id,
      userId: this.userId,
      content: this.content,
      ipfsHash: this.ipfsHash,
      isPublic: this.isPublic,
      views: this.views,
      likes: this.likes,
      comments: this.comments,
      shares: this.shares,
      engagementScore: this.engagementScore,
      category: this.category,
      tags: this.tags,
      metadata: this.metadata,
      moderationStatus: this.moderationStatus,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt
    };
  }

  toPublicJSON() {
    return {
      id: this.id,
      userId: this.userId,
      content: this.content,
      isPublic: this.isPublic,
      views: this.views,
      likes: this.likes,
      comments: this.comments,
      shares: this.shares,
      category: this.category,
      tags: this.tags,
      createdAt: this.createdAt
    };
  }

  clearCaches() {
    if (this.id) {
      cacheManager.analyticsCache.delete(`post:${this.id}`);
    }
    if (this.userId) {
      cacheManager.analyticsCache.delete(`user_posts:${this.userId}`);
    }
  }

  // Static utility methods
  static async createPost(postData) {
    const post = new Post(postData);
    return await post.save();
  }

  static async getPopularPosts(limit = 10, timeRange = '7 days') {
    const query = `
      SELECT * FROM posts
      WHERE is_public = true
        AND moderation_status = 'approved'
        AND created_at >= NOW() - INTERVAL '${timeRange}'
      ORDER BY engagement_score DESC
      LIMIT $1
    `;

    const result = await db.query(query, [limit]);
    return result.rows.map(row => new Post(row));
  }

  static async getTrendingPosts(limit = 10) {
    // Posts with high recent engagement
    const query = `
      SELECT * FROM posts
      WHERE is_public = true
        AND moderation_status = 'approved'
        AND created_at >= NOW() - INTERVAL '7 days'
      ORDER BY
        (likes + comments + shares) * (1 + EXTRACT(epoch FROM (NOW() - created_at))/86400) DESC
      LIMIT $1
    `;

    const result = await db.query(query, [limit]);
    return result.rows.map(row => new Post(row));
  }

  static async getPostsByCategory(category, options = {}) {
    const { limit = 50, offset = 0 } = options;

    const query = `
      SELECT * FROM posts
      WHERE category = $1
        AND is_public = true
        AND moderation_status = 'approved'
      ORDER BY created_at DESC
      LIMIT $2 OFFSET $3
    `;

    const result = await db.query(query, [category, limit, offset]);
    return result.rows.map(row => new Post(row));
  }

  static async searchPosts(searchTerm, options = {}) {
    const { limit = 50, offset = 0, userId } = options;

    let query = `
      SELECT * FROM posts
      WHERE (content ILIKE $1 OR tags::text ILIKE $1)
        AND is_public = true
        AND moderation_status = 'approved'
    `;

    const params = [`%${searchTerm}%`];
    let paramIndex = 2;

    if (userId) {
      query += ` AND user_id = $${paramIndex}`;
      params.push(userId);
      paramIndex++;
    }

    query += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(limit, offset);

    const result = await db.query(query, params);
    return result.rows.map(row => new Post(row));
  }

  static async getPostStats() {
    const query = `
      SELECT
        COUNT(*) as total_posts,
        COUNT(CASE WHEN is_public = true THEN 1 END) as public_posts,
        COUNT(CASE WHEN created_at >= NOW() - INTERVAL '24 hours' THEN 1 END) as posts_today,
        AVG(engagement_score) as avg_engagement,
        SUM(views) as total_views,
        SUM(likes) as total_likes,
        SUM(comments) as total_comments,
        COUNT(DISTINCT category) as total_categories
      FROM posts
      WHERE moderation_status = 'approved'
    `;

    const result = await db.query(query);
    return result.rows[0];
  }

  // Relationship methods
  async getAuthor() {
    const User = require('./User');
    return await User.findById(this.userId);
  }

  async getComments(options = {}) {
    // This would require a comments table
    // For now, return empty array as placeholder
    return [];
  }

  async getLikes(options = {}) {
    // This would require a likes table
    // For now, return empty array as placeholder
    return [];
  }

  async getShares(options = {}) {
    // This would require a shares table
    // For now, return empty array as placeholder
    return [];
  }

  // Engagement methods with relationships
  async addLike(userId) {
    // This would require a likes table
    // Implementation would go here
    this.likes++;
    this.engagementScore = this.calculateEngagementScore();
    await this.update({ likes: this.likes, engagementScore: this.engagementScore });
  }

  async removeLike(userId) {
    // This would require a likes table
    // Implementation would go here
    if (this.likes > 0) {
      this.likes--;
      this.engagementScore = this.calculateEngagementScore();
      await this.update({ likes: this.likes, engagementScore: this.engagementScore });
    }
  }

  async addComment(userId, content) {
    // This would require a comments table
    // Implementation would go here
    this.comments++;
    this.engagementScore = this.calculateEngagementScore();
    await this.update({ comments: this.comments, engagementScore: this.engagementScore });
  }

  async addShare(userId) {
    // This would require a shares table
    // Implementation would go here
    this.shares++;
    this.engagementScore = this.calculateEngagementScore();
    await this.update({ shares: this.shares, engagementScore: this.engagementScore });
  }

  // Moderation with relationships
  async getModerationHistory() {
    const query = `
      SELECT * FROM moderation_history
      WHERE post_id = $1
      ORDER BY created_at DESC
    `;

    const result = await db.query(query, [this.id]);
    return result.rows;
  }

  async recordModerationAction(moderatorId, action, reason = '') {
    const query = `
      INSERT INTO moderation_history (
        post_id, moderator_id, action, reason, created_at
      ) VALUES ($1, $2, $3, $4, $5)
    `;

    await db.query(query, [
      this.id,
      moderatorId,
      action,
      reason,
      new Date().toISOString()
    ]);
  }

  // Content analysis and AI methods
  async analyzeContent() {
    // This would integrate with AI services for content analysis
    // For now, return basic analysis
    return {
      sentiment: 'neutral',
      topics: this.tags,
      language: 'en',
      toxicity: 0.1,
      spam: false
    };
  }

  async extractTags() {
    // This would use NLP to extract tags from content
    // For now, return existing tags
    return this.tags;
  }

  // Data sanitization methods
  sanitize() {
    // Sanitize content - remove potentially harmful HTML/script tags
    if (this.content) {
      // Basic HTML sanitization (in production, use a proper sanitizer library)
      this.content = this.content
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        .replace(/<[^>]*>/g, '')
        .trim();
    }

    // Sanitize tags
    if (this.tags && Array.isArray(this.tags)) {
      this.tags = this.tags
        .filter(tag => typeof tag === 'string' && tag.trim().length > 0)
        .map(tag => tag.trim().toLowerCase())
        .slice(0, 10); // Limit to 10 tags
    }

    // Sanitize category
    if (this.category) {
      this.category = this.category.trim().toLowerCase();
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

  // Advanced search and filtering
  static async searchAdvanced(searchParams = {}) {
    const {
      query,
      userId,
      category,
      tags,
      dateFrom,
      dateTo,
      minEngagement,
      maxEngagement,
      moderationStatus,
      isPublic,
      limit = 50,
      offset = 0
    } = searchParams;

    let sqlQuery = 'SELECT * FROM posts WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    // Text search
    if (query) {
      sqlQuery += ` AND (content ILIKE $${paramIndex} OR tags::text ILIKE $${paramIndex})`;
      params.push(`%${query}%`);
      paramIndex++;
    }

    // User filter
    if (userId) {
      sqlQuery += ` AND user_id = $${paramIndex}`;
      params.push(userId);
      paramIndex++;
    }

    // Category filter
    if (category) {
      sqlQuery += ` AND category = $${paramIndex}`;
      params.push(category);
      paramIndex++;
    }

    // Tags filter
    if (tags && tags.length > 0) {
      sqlQuery += ` AND tags && $${paramIndex}`;
      params.push(tags);
      paramIndex++;
    }

    // Date range
    if (dateFrom) {
      sqlQuery += ` AND created_at >= $${paramIndex}`;
      params.push(dateFrom);
      paramIndex++;
    }

    if (dateTo) {
      sqlQuery += ` AND created_at <= $${paramIndex}`;
      params.push(dateTo);
      paramIndex++;
    }

    // Engagement score range
    if (minEngagement !== undefined) {
      sqlQuery += ` AND engagement_score >= $${paramIndex}`;
      params.push(minEngagement);
      paramIndex++;
    }

    if (maxEngagement !== undefined) {
      sqlQuery += ` AND engagement_score <= $${paramIndex}`;
      params.push(maxEngagement);
      paramIndex++;
    }

    // Moderation status
    if (moderationStatus) {
      sqlQuery += ` AND moderation_status = $${paramIndex}`;
      params.push(moderationStatus);
      paramIndex++;
    }

    // Public/private filter
    if (isPublic !== undefined) {
      sqlQuery += ` AND is_public = $${paramIndex}`;
      params.push(isPublic);
      paramIndex++;
    }

    sqlQuery += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(limit, offset);

    const result = await db.query(sqlQuery, params);
    return result.rows.map(row => new Post(row));
  }
}

module.exports = Post;
