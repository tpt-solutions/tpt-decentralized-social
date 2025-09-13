// TPT Decentralized Social Network - Advanced User Management System

const { cacheManager } = require('./cache');
const crypto = require('crypto');

class UserManagementEngine {
  constructor(dbConfig) {
    this.db = dbConfig;
    this.userSessions = new Map();
    this.userProfiles = new Map();
    this.userPreferences = new Map();
    this.userActivityLog = new Map();
    this.userRelationships = new Map();
    this.userPrivacySettings = new Map();
  }

  // User Registration with Advanced Validation
  async registerUser(userData) {
    const { email, password, username, firstName, lastName, dateOfBirth, country, language } = userData;

    try {
      // Validate user data
      const validation = await this.validateUserData(userData);
      if (!validation.valid) {
        return { success: false, errors: validation.errors };
      }

      // Check for existing user
      const existingUser = await this.checkExistingUser(email, username);
      if (existingUser.exists) {
        return { success: false, error: existingUser.message };
      }

      // Hash password
      const passwordHash = await this.hashPassword(password);

      // Generate cryptographic keys
      const { publicKey, privateKey } = this.generateCryptoKeys();

      // Encrypt private key
      const encryptedPrivateKey = this.encryptPrivateKey(privateKey, password);

      // Generate verification token
      const verificationToken = this.generateVerificationToken();

      // Create user profile
      const userProfile = {
        username,
        firstName,
        lastName,
        displayName: `${firstName} ${lastName}`,
        email,
        avatar: null,
        bio: '',
        location: country,
        website: '',
        dateOfBirth,
        language: language || 'en',
        timezone: this.detectTimezone(),
        isVerified: false,
        isPrivate: false,
        allowMessages: true,
        showOnlineStatus: true,
        emailNotifications: true,
        pushNotifications: true
      };

      // Insert user into database
      const userId = await this.createUserInDatabase({
        email,
        passwordHash,
        username,
        publicKey,
        encryptedPrivateKey,
        verificationToken,
        profile: userProfile
      });

      // Initialize user systems
      await this.initializeUserSystems(userId, userProfile);

      // Send verification email
      await this.sendVerificationEmail(email, verificationToken);

      return {
        success: true,
        userId,
        message: 'User registered successfully. Please check your email for verification.',
        publicKey
      };

    } catch (err) {
      console.error('User registration error:', err);
      return { success: false, error: 'Registration failed. Please try again.' };
    }
  }

  // Advanced User Validation
  async validateUserData(userData) {
    const errors = [];
    const { email, password, username, firstName, lastName, dateOfBirth, country } = userData;

    // Email validation
    if (!email || !this.isValidEmail(email)) {
      errors.push('Invalid email address');
    }

    // Password validation
    if (!password || password.length < 8) {
      errors.push('Password must be at least 8 characters long');
    }

    if (!this.isStrongPassword(password)) {
      errors.push('Password must contain uppercase, lowercase, number, and special character');
    }

    // Username validation
    if (!username || username.length < 3 || username.length > 30) {
      errors.push('Username must be between 3 and 30 characters');
    }

    if (!/^[a-zA-Z0-9_]+$/.test(username)) {
      errors.push('Username can only contain letters, numbers, and underscores');
    }

    // Name validation
    if (!firstName || firstName.length < 1 || firstName.length > 50) {
      errors.push('First name is required and must be less than 50 characters');
    }

    if (!lastName || lastName.length < 1 || lastName.length > 50) {
      errors.push('Last name is required and must be less than 50 characters');
    }

    // Age validation
    if (dateOfBirth) {
      const age = this.calculateAge(dateOfBirth);
      if (age < 13) {
        errors.push('You must be at least 13 years old to register');
      }
      if (age > 150) {
        errors.push('Invalid date of birth');
      }
    }

    // Country validation
    if (!country || !this.isValidCountry(country)) {
      errors.push('Invalid country');
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  // Check for existing user
  async checkExistingUser(email, username) {
    try {
      // Check email
      const emailCheck = await this.db.query('SELECT id FROM users WHERE email = $1', [email]);
      if (emailCheck.rows.length > 0) {
        return { exists: true, message: 'Email address already registered' };
      }

      // Check username
      const usernameCheck = await this.db.query('SELECT id FROM users WHERE username = $1', [username]);
      if (usernameCheck.rows.length > 0) {
        return { exists: true, message: 'Username already taken' };
      }

      return { exists: false };
    } catch (err) {
      console.error('Error checking existing user:', err);
      return { exists: true, message: 'Unable to verify user data' };
    }
  }

  // Password hashing
  async hashPassword(password) {
    const bcrypt = require('bcryptjs');
    return await bcrypt.hash(password, 12);
  }

  // Generate cryptographic keys
  generateCryptoKeys() {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });

    return { publicKey, privateKey };
  }

  // Encrypt private key
  encryptPrivateKey(privateKey, password) {
    const algorithm = 'aes-256-cbc';
    const key = crypto.scryptSync(password, 'salt', 32);
    const iv = crypto.randomBytes(16);

    const cipher = crypto.createCipher(algorithm, key);
    let encrypted = cipher.update(privateKey, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    return {
      encrypted: encrypted,
      iv: iv.toString('hex'),
      algorithm
    };
  }

  // Generate verification token
  generateVerificationToken() {
    return crypto.randomBytes(32).toString('hex');
  }

  // Create user in database
  async createUserInDatabase(userData) {
    const query = `
      INSERT INTO users (
        email, password_hash, username, public_key, private_key_encrypted,
        verification_token, profile_data, created_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
      RETURNING id
    `;

    const values = [
      userData.email,
      userData.passwordHash,
      userData.username,
      userData.publicKey,
      JSON.stringify(userData.encryptedPrivateKey),
      userData.verificationToken,
      JSON.stringify(userData.profile)
    ];

    const result = await this.db.query(query, values);
    return result.rows[0].id;
  }

  // Initialize user systems
  async initializeUserSystems(userId, profile) {
    // Initialize user preferences
    this.userPreferences.set(userId, {
      theme: 'light',
      language: profile.language,
      timezone: profile.timezone,
      emailFrequency: 'daily',
      notificationSettings: profile
    });

    // Initialize privacy settings
    this.userPrivacySettings.set(userId, {
      profileVisibility: 'public',
      showOnlineStatus: profile.showOnlineStatus,
      allowMessages: profile.allowMessages,
      showActivity: true,
      dataSharing: false
    });

    // Initialize activity log
    this.userActivityLog.set(userId, []);

    // Cache user profile
    cacheManager.contentCache.setContent(`user_profile:${userId}`, profile, 'application/json');

    console.log(`Initialized systems for user ${userId}`);
  }

  // User Authentication
  async authenticateUser(email, password, deviceInfo = {}) {
    try {
      // Get user from database
      const userQuery = 'SELECT * FROM users WHERE email = $1';
      const userResult = await this.db.query(userQuery, [email]);

      if (userResult.rows.length === 0) {
        return { success: false, error: 'Invalid credentials' };
      }

      const user = userResult.rows[0];

      // Verify password
      const bcrypt = require('bcryptjs');
      const isValidPassword = await bcrypt.compare(password, user.password_hash);

      if (!isValidPassword) {
        await this.logFailedLogin(user.id, deviceInfo);
        return { success: false, error: 'Invalid credentials' };
      }

      // Check if account is verified
      if (!user.is_verified) {
        return { success: false, error: 'Account not verified. Please check your email.' };
      }

      // Check if account is active
      if (user.status !== 'active') {
        return { success: false, error: 'Account is not active' };
      }

      // Generate session
      const session = await this.createUserSession(user.id, deviceInfo);

      // Update last login
      await this.updateLastLogin(user.id);

      // Log successful login
      await this.logUserActivity(user.id, 'login', deviceInfo);

      return {
        success: true,
        user: {
          id: user.id,
          email: user.email,
          username: user.username,
          role: user.role,
          profile: JSON.parse(user.profile_data)
        },
        session
      };

    } catch (err) {
      console.error('Authentication error:', err);
      return { success: false, error: 'Authentication failed' };
    }
  }

  // Create user session
  async createUserSession(userId, deviceInfo) {
    const sessionId = crypto.randomBytes(32).toString('hex');
    const session = {
      id: sessionId,
      userId,
      deviceInfo,
      createdAt: new Date().toISOString(),
      lastActivity: new Date().toISOString(),
      isActive: true
    };

    // Store session
    if (!this.userSessions.has(userId)) {
      this.userSessions.set(userId, new Map());
    }
    this.userSessions.get(userId).set(sessionId, session);

    // Cache session
    cacheManager.sessionCache.setSession(userId, session);

    return session;
  }

  // User Profile Management
  async updateUserProfile(userId, updates) {
    try {
      // Get current profile
      const currentProfile = await this.getUserProfile(userId);
      if (!currentProfile) {
        return { success: false, error: 'User profile not found' };
      }

      // Validate updates
      const validation = this.validateProfileUpdates(updates);
      if (!validation.valid) {
        return { success: false, errors: validation.errors };
      }

      // Merge updates
      const updatedProfile = { ...currentProfile, ...updates };

      // Update in database
      const query = 'UPDATE users SET profile_data = $1, updated_at = NOW() WHERE id = $2';
      await this.db.query(query, [JSON.stringify(updatedProfile), userId]);

      // Update cache
      cacheManager.contentCache.setContent(`user_profile:${userId}`, updatedProfile, 'application/json');

      // Log activity
      await this.logUserActivity(userId, 'profile_update', { updates });

      return { success: true, profile: updatedProfile };

    } catch (err) {
      console.error('Profile update error:', err);
      return { success: false, error: 'Failed to update profile' };
    }
  }

  // Get user profile
  async getUserProfile(userId) {
    // Check cache first
    const cached = cacheManager.contentCache.getContent(`user_profile:${userId}`);
    if (cached) {
      return cached;
    }

    // Get from database
    const query = 'SELECT profile_data FROM users WHERE id = $1';
    const result = await this.db.query(query, [userId]);

    if (result.rows.length === 0) {
      return null;
    }

    const profile = JSON.parse(result.rows[0].profile_data);

    // Cache profile
    cacheManager.contentCache.setContent(`user_profile:${userId}`, profile, 'application/json');

    return profile;
  }

  // User Privacy Settings
  async updatePrivacySettings(userId, settings) {
    try {
      // Validate settings
      const validation = this.validatePrivacySettings(settings);
      if (!validation.valid) {
        return { success: false, errors: validation.errors };
      }

      // Update settings
      this.userPrivacySettings.set(userId, settings);

      // Update in database
      const query = 'UPDATE users SET privacy_settings = $1 WHERE id = $2';
      await this.db.query(query, [JSON.stringify(settings), userId]);

      // Log activity
      await this.logUserActivity(userId, 'privacy_update', { settings });

      return { success: true, settings };

    } catch (err) {
      console.error('Privacy settings update error:', err);
      return { success: false, error: 'Failed to update privacy settings' };
    }
  }

  // User Relationships (Follow/Followers)
  async followUser(followerId, targetUserId) {
    try {
      // Check if already following
      const existingQuery = 'SELECT id FROM follows WHERE follower_id = $1 AND following_id = $2';
      const existing = await this.db.query(existingQuery, [followerId, targetUserId]);

      if (existing.rows.length > 0) {
        return { success: false, error: 'Already following this user' };
      }

      // Check privacy settings
      const targetPrivacy = this.userPrivacySettings.get(targetUserId);
      if (targetPrivacy && targetPrivacy.profileVisibility === 'private') {
        // Create follow request instead
        return await this.createFollowRequest(followerId, targetUserId);
      }

      // Create follow relationship
      const insertQuery = 'INSERT INTO follows (follower_id, following_id, created_at) VALUES ($1, $2, NOW())';
      await this.db.query(insertQuery, [followerId, targetUserId]);

      // Update relationship cache
      await this.updateRelationshipCache(followerId, targetUserId, 'follow');

      // Send notification
      const notificationEngine = require('./notifications');
      await notificationEngine.createNotification(targetUserId, 'follow', {
        followerId,
        followerName: await this.getUserDisplayName(followerId)
      });

      // Log activity
      await this.logUserActivity(followerId, 'follow', { targetUserId });
      await this.logUserActivity(targetUserId, 'followed', { followerId });

      return { success: true, message: 'Successfully followed user' };

    } catch (err) {
      console.error('Follow user error:', err);
      return { success: false, error: 'Failed to follow user' };
    }
  }

  async unfollowUser(followerId, targetUserId) {
    try {
      const deleteQuery = 'DELETE FROM follows WHERE follower_id = $1 AND following_id = $2';
      const result = await this.db.query(deleteQuery, [followerId, targetUserId]);

      if (result.rowCount === 0) {
        return { success: false, error: 'Not following this user' };
      }

      // Update relationship cache
      await this.updateRelationshipCache(followerId, targetUserId, 'unfollow');

      // Log activity
      await this.logUserActivity(followerId, 'unfollow', { targetUserId });

      return { success: true, message: 'Successfully unfollowed user' };

    } catch (err) {
      console.error('Unfollow user error:', err);
      return { success: false, error: 'Failed to unfollow user' };
    }
  }

  // Get user followers/following
  async getUserRelationships(userId, type = 'followers', limit = 50, offset = 0) {
    try {
      let query, params;

      if (type === 'followers') {
        query = `
          SELECT u.id, u.username, u.profile_data
          FROM follows f
          JOIN users u ON f.follower_id = u.id
          WHERE f.following_id = $1
          ORDER BY f.created_at DESC
          LIMIT $2 OFFSET $3
        `;
        params = [userId, limit, offset];
      } else {
        query = `
          SELECT u.id, u.username, u.profile_data
          FROM follows f
          JOIN users u ON f.following_id = u.id
          WHERE f.follower_id = $1
          ORDER BY f.created_at DESC
          LIMIT $2 OFFSET $3
        `;
        params = [userId, limit, offset];
      }

      const result = await this.db.query(query, params);

      const relationships = result.rows.map(row => ({
        id: row.id,
        username: row.username,
        profile: JSON.parse(row.profile_data)
      }));

      return { success: true, relationships };

    } catch (err) {
      console.error('Get user relationships error:', err);
      return { success: false, error: 'Failed to get relationships' };
    }
  }

  // User Activity Logging
  async logUserActivity(userId, action, details = {}) {
    const activity = {
      id: crypto.randomBytes(16).toString('hex'),
      userId,
      action,
      details,
      timestamp: new Date().toISOString(),
      ip: details.ip || 'unknown',
      userAgent: details.userAgent || 'unknown'
    };

    // Store in memory (for recent activities)
    if (!this.userActivityLog.has(userId)) {
      this.userActivityLog.set(userId, []);
    }

    const userActivities = this.userActivityLog.get(userId);
    userActivities.unshift(activity);

    // Keep only last 100 activities
    if (userActivities.length > 100) {
      userActivities.splice(100);
    }

    // Store in database (for long-term storage)
    try {
      const query = `
        INSERT INTO user_activity (user_id, action, details, ip_address, user_agent, created_at)
        VALUES ($1, $2, $3, $4, $5, NOW())
      `;
      await this.db.query(query, [
        userId,
        action,
        JSON.stringify(details),
        activity.ip,
        activity.userAgent
      ]);
    } catch (err) {
      console.error('Failed to log user activity to database:', err);
    }
  }

  // Get user activity history
  async getUserActivityHistory(userId, limit = 50, offset = 0) {
    try {
      const query = `
        SELECT action, details, created_at
        FROM user_activity
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT $2 OFFSET $3
      `;

      const result = await this.db.query(query, [userId, limit, offset]);

      return {
        success: true,
        activities: result.rows.map(row => ({
          action: row.action,
          details: JSON.parse(row.details),
          timestamp: row.created_at
        }))
      };

    } catch (err) {
      console.error('Get user activity history error:', err);
      return { success: false, error: 'Failed to get activity history' };
    }
  }

  // User Account Management
  async deactivateUser(userId, reason = '') {
    try {
      const query = 'UPDATE users SET status = $1, deactivated_at = NOW(), deactivation_reason = $2 WHERE id = $3';
      await this.db.query(query, ['deactivated', reason, userId]);

      // Clear user sessions
      if (this.userSessions.has(userId)) {
        this.userSessions.delete(userId);
      }

      // Clear user cache
      cacheManager.contentCache.delete(`user_profile:${userId}`);

      // Log deactivation
      await this.logUserActivity(userId, 'account_deactivated', { reason });

      return { success: true, message: 'Account deactivated successfully' };

    } catch (err) {
      console.error('Deactivate user error:', err);
      return { success: false, error: 'Failed to deactivate account' };
    }
  }

  async reactivateUser(userId) {
    try {
      const query = 'UPDATE users SET status = $1, deactivated_at = NULL, deactivation_reason = NULL WHERE id = $2';
      await this.db.query(query, ['active', userId]);

      // Log reactivation
      await this.logUserActivity(userId, 'account_reactivated');

      return { success: true, message: 'Account reactivated successfully' };

    } catch (err) {
      console.error('Reactivate user error:', err);
      return { success: false, error: 'Failed to reactivate account' };
    }
  }

  // Password Management
  async changePassword(userId, currentPassword, newPassword) {
    try {
      // Get current user
      const userQuery = 'SELECT password_hash FROM users WHERE id = $1';
      const userResult = await this.db.query(userQuery, [userId]);

      if (userResult.rows.length === 0) {
        return { success: false, error: 'User not found' };
      }

      // Verify current password
      const bcrypt = require('bcryptjs');
      const isValidPassword = await bcrypt.compare(currentPassword, userResult.rows[0].password_hash);

      if (!isValidPassword) {
        return { success: false, error: 'Current password is incorrect' };
      }

      // Validate new password
      if (!this.isStrongPassword(newPassword)) {
        return { success: false, error: 'New password does not meet requirements' };
      }

      // Hash new password
      const newPasswordHash = await this.hashPassword(newPassword);

      // Update password
      const updateQuery = 'UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2';
      await this.db.query(updateQuery, [newPasswordHash, userId]);

      // Log password change
      await this.logUserActivity(userId, 'password_changed');

      return { success: true, message: 'Password changed successfully' };

    } catch (err) {
      console.error('Change password error:', err);
      return { success: false, error: 'Failed to change password' };
    }
  }

  // Utility Functions
  isValidEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  isStrongPassword(password) {
    // At least 8 characters, 1 uppercase, 1 lowercase, 1 number, 1 special character
    const strongPasswordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
    return strongPasswordRegex.test(password);
  }

  calculateAge(dateOfBirth) {
    const today = new Date();
    const birthDate = new Date(dateOfBirth);
    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();

    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }

    return age;
  }

  isValidCountry(country) {
    // Simple country validation - in production, use a proper country list
    const validCountries = ['US', 'CA', 'GB', 'DE', 'FR', 'AU', 'JP', 'IN', 'BR', 'MX'];
    return validCountries.includes(country.toUpperCase());
  }

  detectTimezone() {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  }

  validateProfileUpdates(updates) {
    const errors = [];

    if (updates.firstName && (updates.firstName.length < 1 || updates.firstName.length > 50)) {
      errors.push('First name must be between 1 and 50 characters');
    }

    if (updates.lastName && (updates.lastName.length < 1 || updates.lastName.length > 50)) {
      errors.push('Last name must be between 1 and 50 characters');
    }

    if (updates.bio && updates.bio.length > 500) {
      errors.push('Bio must be less than 500 characters');
    }

    if (updates.website && !this.isValidUrl(updates.website)) {
      errors.push('Invalid website URL');
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  validatePrivacySettings(settings) {
    const errors = [];
    const validVisibilities = ['public', 'private', 'friends'];

    if (settings.profileVisibility && !validVisibilities.includes(settings.profileVisibility)) {
      errors.push('Invalid profile visibility setting');
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  isValidUrl(url) {
    try {
      new URL(url);
      return true;
    } catch {
      return false;
    }
  }

  async getUserDisplayName(userId) {
    const profile = await this.getUserProfile(userId);
    return profile ? profile.displayName : 'Unknown User';
  }

  async updateRelationshipCache(followerId, targetUserId, action) {
    // Update follower counts in cache
    const followerKey = `user_followers:${targetUserId}`;
    const followingKey = `user_following:${followerId}`;

    // Invalidate relevant caches
    cacheManager.queryCache.invalidateUserData(followerId);
    cacheManager.queryCache.invalidateUserData(targetUserId);
  }

  async createFollowRequest(followerId, targetUserId) {
    // Implementation for follow requests on private accounts
    const requestId = crypto.randomBytes(16).toString('hex');

    // Store follow request (in a real implementation, this would be in database)
    console.log(`Follow request created: ${followerId} -> ${targetUserId}`);

    return { success: true, message: 'Follow request sent', requestId };
  }

  async logFailedLogin(userId, deviceInfo) {
    await this.logUserActivity(userId, 'failed_login', deviceInfo);

    // Implement additional security measures for failed logins
    // (e.g., account lockout after multiple failed attempts)
  }

  async updateLastLogin(userId) {
    const query = 'UPDATE users SET last_login = NOW() WHERE id = $1';
    await this.db.query(query, [userId]);
  }

  async sendVerificationEmail(email, token) {
    // Implementation for sending verification email
    console.log(`Verification email sent to ${email} with token ${token}`);
  }
}

module.exports = UserManagementEngine;
