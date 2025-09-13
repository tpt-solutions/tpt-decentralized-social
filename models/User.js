const { db } = require('../config/database');
const { cacheManager } = require('../cache');
const { hashPassword, verifyPassword } = require('../utils/auth');
const { ErrorFactory, ValidationError, NotFoundError, DuplicateError } = require('../utils/errors');

class User {
  constructor(data = {}) {
    this.id = data.id || null;
    this.email = data.email || '';
    this.username = data.username || '';
    this.passwordHash = data.password_hash || data.passwordHash || '';
    this.publicKey = data.public_key || data.publicKey || '';
    this.privateKeyEncrypted = data.private_key_encrypted || data.privateKeyEncrypted || '';
    this.role = data.role || 'user';
    this.createdAt = data.created_at || data.createdAt || new Date().toISOString();
    this.updatedAt = data.updated_at || data.updatedAt || new Date().toISOString();

    // Additional fields that might be populated
    this.lastActivity = data.last_activity || data.lastActivity;
    this.emailVerified = data.email_verified || data.emailVerified || false;
    this.profileComplete = data.profile_complete || data.profileComplete || false;
    this.subscriptionStatus = data.subscription_status || data.subscriptionStatus;
  }

  // Static methods for data retrieval
  static async findById(id) {
    const cacheKey = `user:${id}`;
    const cached = cacheManager.analyticsCache.get(cacheKey);

    if (cached) return new User(cached);

    const query = 'SELECT * FROM users WHERE id = $1';
    const result = await db.query(query, [id]);

    if (result.rows.length === 0) {
      throw ErrorFactory.userNotFound(id);
    }

    const user = new User(result.rows[0]);
    cacheManager.analyticsCache.set(cacheKey, user, 300000); // 5 minutes

    return user;
  }

  static async findByEmail(email) {
    const cacheKey = `user_email:${email}`;
    const cached = cacheManager.analyticsCache.get(cacheKey);

    if (cached) return new User(cached);

    const query = 'SELECT * FROM users WHERE email = $1';
    const result = await db.query(query, [email]);

    if (result.rows.length === 0) {
      return null; // Email not found is not necessarily an error
    }

    const user = new User(result.rows[0]);
    cacheManager.analyticsCache.set(cacheKey, user, 300000); // 5 minutes

    return user;
  }

  static async findByUsername(username) {
    const cacheKey = `user_username:${username}`;
    const cached = cacheManager.analyticsCache.get(cacheKey);

    if (cached) return new User(cached);

    const query = 'SELECT * FROM users WHERE username = $1';
    const result = await db.query(query, [username]);

    if (result.rows.length === 0) {
      return null;
    }

    const user = new User(result.rows[0]);
    cacheManager.analyticsCache.set(cacheKey, user, 300000); // 5 minutes

    return user;
  }

  static async findAll(options = {}) {
    const { limit = 50, offset = 0, role, activeOnly = false } = options;

    let query = 'SELECT * FROM users WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (role) {
      query += ` AND role = $${paramIndex}`;
      params.push(role);
      paramIndex++;
    }

    if (activeOnly) {
      query += ` AND last_activity > NOW() - INTERVAL '30 days'`;
    }

    query += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(limit, offset);

    const result = await db.query(query, params);
    return result.rows.map(row => new User(row));
  }

  static async count(options = {}) {
    const { role, activeOnly = false } = options;

    let query = 'SELECT COUNT(*) as count FROM users WHERE 1=1';
    const params = [];

    if (role) {
      query += ' AND role = $1';
      params.push(role);
    }

    if (activeOnly) {
      query += ` AND last_activity > NOW() - INTERVAL '30 days'`;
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

    // Check for existing user
    const existingEmail = await User.findByEmail(this.email);
    if (existingEmail) {
      throw new DuplicateError('User', 'email');
    }

    const existingUsername = await User.findByUsername(this.username);
    if (existingUsername) {
      throw new DuplicateError('User', 'username');
    }

    const query = `
      INSERT INTO users (
        email, password_hash, username, public_key, private_key_encrypted,
        role, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `;

    const values = [
      this.email,
      this.passwordHash,
      this.username,
      this.publicKey,
      this.privateKeyEncrypted,
      this.role,
      this.createdAt,
      this.updatedAt
    ];

    const result = await db.query(query, values);
    const savedUser = new User(result.rows[0]);

    // Clear related caches
    this.clearCaches();

    return savedUser;
  }

  async update(updates = {}) {
    if (!this.id) {
      throw new Error('Cannot update user without ID');
    }

    // Apply updates to instance
    Object.assign(this, updates);
    this.updatedAt = new Date().toISOString();

    // Validate updated data
    this.validate();

    // Check for conflicts if email/username changed
    if (updates.email || updates.username) {
      const existingEmail = await User.findByEmail(this.email);
      if (existingEmail && existingEmail.id !== this.id) {
        throw new DuplicateError('User', 'email');
      }

      const existingUsername = await User.findByUsername(this.username);
      if (existingUsername && existingUsername.id !== this.id) {
        throw new DuplicateError('User', 'username');
      }
    }

    const query = `
      UPDATE users SET
        email = $1, username = $2, public_key = $3, private_key_encrypted = $4,
        role = $5, updated_at = $6, last_activity = $7, email_verified = $8,
        profile_complete = $9, subscription_status = $10
      WHERE id = $11
      RETURNING *
    `;

    const values = [
      this.email,
      this.username,
      this.publicKey,
      this.privateKeyEncrypted,
      this.role,
      this.updatedAt,
      this.lastActivity,
      this.emailVerified,
      this.profileComplete,
      this.subscriptionStatus,
      this.id
    ];

    const result = await db.query(query, values);
    const updatedUser = new User(result.rows[0]);

    // Clear caches
    this.clearCaches();

    return updatedUser;
  }

  async delete() {
    if (!this.id) {
      throw new Error('Cannot delete user without ID');
    }

    const query = 'DELETE FROM users WHERE id = $1 RETURNING *';
    const result = await db.query(query, [this.id]);

    if (result.rows.length === 0) {
      throw ErrorFactory.userNotFound(this.id);
    }

    // Clear caches
    this.clearCaches();

    return true;
  }

  // Authentication methods
  async setPassword(password) {
    this.passwordHash = await hashPassword(password);
    this.updatedAt = new Date().toISOString();
  }

  async verifyPassword(password) {
    return await verifyPassword(password, this.passwordHash);
  }

  // Activity tracking
  async recordActivity(action, details = {}) {
    const activityData = {
      userId: this.id,
      action,
      details: JSON.stringify(details),
      timestamp: new Date().toISOString(),
      ipAddress: details.ipAddress,
      userAgent: details.userAgent
    };

    const query = `
      INSERT INTO user_activity (user_id, action, details, ip_address, user_agent, timestamp)
      VALUES ($1, $2, $3, $4, $5, $6)
    `;

    await db.query(query, [
      activityData.userId,
      activityData.action,
      activityData.details,
      activityData.ipAddress,
      activityData.userAgent,
      activityData.timestamp
    ]);

    // Update last activity
    this.lastActivity = activityData.timestamp;
    await this.update({ lastActivity: this.lastActivity });
  }

  // Validation
  validate() {
    if (!this.email || !this.isValidEmail(this.email)) {
      throw ErrorFactory.invalidEmail();
    }

    if (!this.username || this.username.length < 3) {
      throw new ValidationError('Username must be at least 3 characters long');
    }

    if (!this.passwordHash && !this.id) {
      throw ErrorFactory.requiredField('password');
    }

    // Validate role
    const validRoles = ['user', 'moderator', 'admin', 'super_admin'];
    if (!validRoles.includes(this.role)) {
      throw new ValidationError(`Invalid role. Must be one of: ${validRoles.join(', ')}`);
    }
  }

  isValidEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  // Utility methods
  toJSON() {
    return {
      id: this.id,
      email: this.email,
      username: this.username,
      publicKey: this.publicKey,
      role: this.role,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      lastActivity: this.lastActivity,
      emailVerified: this.emailVerified,
      profileComplete: this.profileComplete,
      subscriptionStatus: this.subscriptionStatus
    };
  }

  toPublicJSON() {
    return {
      id: this.id,
      username: this.username,
      role: this.role,
      createdAt: this.createdAt,
      lastActivity: this.lastActivity,
      profileComplete: this.profileComplete
    };
  }

  clearCaches() {
    if (this.id) {
      cacheManager.analyticsCache.delete(`user:${this.id}`);
    }
    if (this.email) {
      cacheManager.analyticsCache.delete(`user_email:${this.email}`);
    }
    if (this.username) {
      cacheManager.analyticsCache.delete(`user_username:${this.username}`);
    }
  }

  // Static utility methods
  static async createUser(userData) {
    const user = new User(userData);
    return await user.save();
  }

  static async authenticateUser(email, password) {
    const user = await User.findByEmail(email);
    if (!user) {
      throw ErrorFactory.invalidCredentials();
    }

    const isValidPassword = await user.verifyPassword(password);
    if (!isValidPassword) {
      throw ErrorFactory.invalidCredentials();
    }

    // Record login activity
    await user.recordActivity('login', { success: true });

    return user;
  }

  static async getActiveUsers(timeRange = '24 hours') {
    const query = `
      SELECT * FROM users
      WHERE last_activity > NOW() - INTERVAL '${timeRange}'
      ORDER BY last_activity DESC
    `;

    const result = await db.query(query);
    return result.rows.map(row => new User(row));
  }

  static async getUserStats() {
    const query = `
      SELECT
        COUNT(*) as total_users,
        COUNT(CASE WHEN created_at > NOW() - INTERVAL '24 hours' THEN 1 END) as new_today,
        COUNT(CASE WHEN last_activity > NOW() - INTERVAL '24 hours' THEN 1 END) as active_today,
        COUNT(CASE WHEN role = 'admin' OR role = 'super_admin' THEN 1 END) as admin_users,
        AVG(EXTRACT(epoch FROM (NOW() - created_at))/86400) as avg_account_age_days
      FROM users
    `;

    const result = await db.query(query);
    return result.rows[0];
  }

  // Relationship methods
  async getPosts(options = {}) {
    const Post = require('./Post');
    return await Post.findByUserId(this.id, options);
  }

  async getSubscriptions(options = {}) {
    const Subscription = require('./Subscription');
    return await Subscription.findByUserId(this.id, options);
  }

  async getActiveSubscription() {
    const Subscription = require('./Subscription');
    return await Subscription.findActiveByUserId(this.id);
  }

  async getPayments(options = {}) {
    const Payment = require('./Payment');
    return await Payment.findByUserId(this.id, options);
  }

  async getPostCount() {
    const Post = require('./Post');
    return await Post.count({ userId: this.id });
  }

  async getSubscriptionCount() {
    const Subscription = require('./Subscription');
    return await Subscription.count({ userId: this.id });
  }

  async getPaymentCount() {
    const Payment = require('./Payment');
    return await Payment.count({ userId: this.id });
  }

  // Activity and engagement methods
  async getRecentActivity(limit = 10) {
    const query = `
      SELECT * FROM user_activity
      WHERE user_id = $1
      ORDER BY timestamp DESC
      LIMIT $2
    `;

    const result = await db.query(query, [this.id, limit]);
    return result.rows;
  }

  async getActivitySummary(timeRange = '30 days') {
    const query = `
      SELECT
        action,
        COUNT(*) as count,
        MAX(timestamp) as last_activity
      FROM user_activity
      WHERE user_id = $1 AND timestamp >= NOW() - INTERVAL '${timeRange}'
      GROUP BY action
      ORDER BY count DESC
    `;

    const result = await db.query(query, [this.id]);
    return result.rows;
  }

  // Social and network methods
  async getFollowers() {
    // This would require a followers/following table
    // For now, return empty array as placeholder
    return [];
  }

  async getFollowing() {
    // This would require a followers/following table
    // For now, return empty array as placeholder
    return [];
  }

  async follow(userId) {
    // This would require a followers/following table
    // Implementation would go here
    throw new Error('Follow functionality not yet implemented');
  }

  async unfollow(userId) {
    // This would require a followers/following table
    // Implementation would go here
    throw new Error('Unfollow functionality not yet implemented');
  }

  // Business and subscription methods
  async upgradeSubscription(tierId, paymentMethod) {
    const Subscription = require('./Subscription');
    const Payment = require('./Payment');

    // Cancel existing active subscription
    const activeSubscription = await this.getActiveSubscription();
    if (activeSubscription) {
      await activeSubscription.cancel('Upgrading to new tier');
    }

    // Create new subscription
    const subscriptionData = {
      userId: this.id,
      tierId: tierId,
      status: 'active',
      paymentMethod: paymentMethod,
      startDate: new Date().toISOString()
    };

    return await Subscription.createSubscription(subscriptionData);
  }

  async cancelSubscription(reason = '') {
    const activeSubscription = await this.getActiveSubscription();
    if (!activeSubscription) {
      throw new ValidationError('No active subscription found');
    }

    return await activeSubscription.cancel(reason);
  }

  // Data sanitization methods
  sanitize() {
    // Sanitize email
    if (this.email) {
      this.email = this.email.toLowerCase().trim();
    }

    // Sanitize username
    if (this.username) {
      this.username = this.username.trim().toLowerCase();
    }

    // Ensure role is valid
    const validRoles = ['user', 'moderator', 'admin', 'super_admin'];
    if (!validRoles.includes(this.role)) {
      this.role = 'user'; // Default to user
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
}

module.exports = User;
