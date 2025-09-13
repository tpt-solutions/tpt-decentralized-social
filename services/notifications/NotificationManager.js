const { BusinessService } = require('../business/BusinessService');
const { ErrorFactory, ValidationError } = require('../../utils/errors');

class NotificationManager extends BusinessService {
  constructor() {
    super('NotificationManager');
    this.notificationTypes = new Map();
    this.deliveryChannels = new Map();
    this.userPreferences = new Map();
    this.notificationQueue = [];
    this.templates = new Map();

    this.initializeNotificationTypes();
    this.initializeDeliveryChannels();
    this.initializeTemplates();
  }

  initializeNotificationTypes() {
    this.notificationTypes.set('post_like', {
      category: 'engagement',
      priority: 'low',
      defaultEnabled: true,
      cooldown: 300000, // 5 minutes
      description: 'Someone liked your post'
    });

    this.notificationTypes.set('post_comment', {
      category: 'engagement',
      priority: 'medium',
      defaultEnabled: true,
      cooldown: 60000, // 1 minute
      description: 'Someone commented on your post'
    });

    this.notificationTypes.set('follow', {
      category: 'social',
      priority: 'medium',
      defaultEnabled: true,
      cooldown: 0,
      description: 'Someone followed you'
    });

    this.notificationTypes.set('mention', {
      category: 'engagement',
      priority: 'high',
      defaultEnabled: true,
      cooldown: 0,
      description: 'Someone mentioned you'
    });

    this.notificationTypes.set('direct_message', {
      category: 'communication',
      priority: 'high',
      defaultEnabled: true,
      cooldown: 0,
      description: 'You received a direct message'
    });

    this.notificationTypes.set('moderation_action', {
      category: 'system',
      priority: 'high',
      defaultEnabled: true,
      cooldown: 0,
      description: 'Moderation action on your content'
    });

    this.notificationTypes.set('subscription_expiring', {
      category: 'business',
      priority: 'medium',
      defaultEnabled: true,
      cooldown: 86400000, // 24 hours
      description: 'Your subscription is expiring'
    });

    this.notificationTypes.set('achievement_unlocked', {
      category: 'gamification',
      priority: 'low',
      defaultEnabled: true,
      cooldown: 3600000, // 1 hour
      description: 'You unlocked an achievement'
    });
  }

  initializeDeliveryChannels() {
    this.deliveryChannels.set('in_app', {
      name: 'In-App Notifications',
      enabled: true,
      cost: 0,
      reliability: 1.0,
      speed: 'instant'
    });

    this.deliveryChannels.set('email', {
      name: 'Email',
      enabled: true,
      cost: 0.001, // Cost per email
      reliability: 0.95,
      speed: 'minutes'
    });

    this.deliveryChannels.set('push', {
      name: 'Push Notifications',
      enabled: true,
      cost: 0.002, // Cost per push
      reliability: 0.90,
      speed: 'instant'
    });

    this.deliveryChannels.set('sms', {
      name: 'SMS',
      enabled: false, // Disabled by default due to cost
      cost: 0.05, // Cost per SMS
      reliability: 0.98,
      speed: 'seconds'
    });
  }

  initializeTemplates() {
    this.templates.set('post_like', {
      subject: 'Someone liked your post!',
      inApp: '{{actor}} liked your post "{{postTitle}}"',
      email: `
        <h3>Someone liked your post!</h3>
        <p><strong>{{actor}}</strong> liked your post:</p>
        <blockquote>{{postContent}}</blockquote>
        <p><a href="{{postUrl}}">View post</a></p>
      `,
      push: '{{actor}} liked your post'
    });

    this.templates.set('follow', {
      subject: 'New follower!',
      inApp: '{{actor}} started following you',
      email: `
        <h3>You have a new follower!</h3>
        <p><strong>{{actor}}</strong> started following you.</p>
        <p><a href="{{actorUrl}}">View profile</a></p>
      `,
      push: '{{actor}} followed you'
    });

    this.templates.set('mention', {
      subject: 'You were mentioned!',
      inApp: '{{actor}} mentioned you in a post',
      email: `
        <h3>You were mentioned!</h3>
        <p><strong>{{actor}}</strong> mentioned you in their post:</p>
        <blockquote>{{postContent}}</blockquote>
        <p><a href="{{postUrl}}">View post</a></p>
      `,
      push: '{{actor}} mentioned you'
    });
  }

  async sendNotification(recipientId, type, data = {}, options = {}) {
    // Validate input
    this.validateBusinessRules({
      recipientId,
      type,
      data
    }, {
      recipientId: { required: true, type: 'string' },
      type: { required: true, enum: Array.from(this.notificationTypes.keys()) },
      data: { required: false, type: 'object' }
    });

    const notificationType = this.notificationTypes.get(type);
    if (!notificationType) {
      throw new ValidationError(`Unknown notification type: ${type}`);
    }

    // Check user preferences
    const userPrefs = await this.getUserNotificationPreferences(recipientId);
    if (!this.shouldSendNotification(userPrefs, type, notificationType)) {
      return { sent: false, reason: 'disabled_by_user' };
    }

    // Check cooldown
    if (await this.isOnCooldown(recipientId, type, notificationType.cooldown)) {
      return { sent: false, reason: 'cooldown_active' };
    }

    // Create notification
    const notification = {
      id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      recipientId,
      type,
      data,
      priority: notificationType.priority,
      channels: this.determineChannels(userPrefs, type, options),
      status: 'pending',
      createdAt: new Date().toISOString(),
      sentAt: null,
      readAt: null,
      expiresAt: this.calculateExpiry(notificationType.priority)
    };

    // Store notification
    await this.storeNotification(notification);

    // Queue for delivery
    await this.queueForDelivery(notification);

    // Log notification creation
    await this.logBusinessEvent('notification_created', recipientId, {
      notificationId: notification.id,
      type,
      channels: notification.channels,
      priority: notification.priority
    });

    return {
      sent: true,
      notificationId: notification.id,
      channels: notification.channels
    };
  }

  async getUserNotifications(userId, options = {}) {
    const {
      status = 'unread',
      limit = 50,
      offset = 0,
      type,
      priority
    } = options;

    let query = 'SELECT * FROM notifications WHERE recipient_id = $1';
    const params = [userId];
    let paramIndex = 2;

    if (status === 'unread') {
      query += ' AND read_at IS NULL';
    } else if (status === 'read') {
      query += ' AND read_at IS NOT NULL';
    }

    if (type) {
      query += ` AND type = $${paramIndex}`;
      params.push(type);
      paramIndex++;
    }

    if (priority) {
      query += ` AND priority = $${paramIndex}`;
      params.push(priority);
      paramIndex++;
    }

    query += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(limit, offset);

    const result = await this.db.query(query, params);
    return result.rows.map(row => this.deserializeNotification(row));
  }

  async markAsRead(notificationId, userId) {
    const notification = await this.getNotification(notificationId);
    if (!notification) {
      throw ErrorFactory.notFound('Notification', notificationId);
    }

    if (notification.recipientId !== userId) {
      throw new ValidationError('Notification does not belong to user');
    }

    if (notification.readAt) {
      return notification; // Already read
    }

    notification.readAt = new Date().toISOString();
    notification.status = 'read';

    await this.updateNotification(notification);

    // Log read event
    await this.logBusinessEvent('notification_read', userId, {
      notificationId,
      type: notification.type,
      timeToRead: Date.now() - new Date(notification.createdAt).getTime()
    });

    return notification;
  }

  async markAllAsRead(userId, type = null) {
    let query = 'UPDATE notifications SET read_at = $1, status = $2 WHERE recipient_id = $3 AND read_at IS NULL';
    const params = [new Date().toISOString(), 'read', userId];

    if (type) {
      query += ' AND type = $4';
      params.push(type);
    }

    const result = await this.db.query(query, params);

    // Log bulk read event
    await this.logBusinessEvent('notifications_bulk_read', userId, {
      count: result.rowCount,
      type: type || 'all'
    });

    return result.rowCount;
  }

  async setUserNotificationPreferences(userId, preferences) {
    const defaultPrefs = {
      enabled: true,
      channels: {
        in_app: true,
        email: true,
        push: false,
        sms: false
      },
      categories: {
        engagement: true,
        social: true,
        communication: true,
        system: true,
        business: true,
        gamification: true
      },
      types: {},
      quietHours: {
        enabled: false,
        start: '22:00',
        end: '08:00'
      },
      frequency: 'immediate' // immediate, hourly, daily
    };

    // Set defaults for notification types
    for (const [type, config] of this.notificationTypes.entries()) {
      defaultPrefs.types[type] = config.defaultEnabled;
    }

    const userPrefs = { ...defaultPrefs, ...preferences, userId };
    await this.setBusinessConfig(`user_notification_prefs_${userId}`, userPrefs);

    // Clear cache
    this.userPreferences.delete(userId);

    // Log preference change
    await this.logBusinessEvent('notification_preferences_updated', userId, {
      preferences: userPrefs
    });

    return userPrefs;
  }

  async getUserNotificationPreferences(userId) {
    const cacheKey = `user_prefs_${userId}`;
    const cached = this.userPreferences.get(cacheKey);

    if (cached) return cached;

    const prefs = await this.getBusinessConfig(`user_notification_prefs_${userId}`, null);

    if (!prefs) {
      // Create default preferences
      const defaultPrefs = await this.setUserNotificationPreferences(userId, {});
      this.userPreferences.set(cacheKey, defaultPrefs);
      return defaultPrefs;
    }

    this.userPreferences.set(cacheKey, prefs);
    return prefs;
  }

  async getNotificationStats(timeRange = '24h') {
    const cacheKey = `notif_stats:${timeRange}`;
    const cached = this.cache.get(cacheKey);

    if (cached) return cached;

    const query = `
      SELECT
        COUNT(*) as total_sent,
        COUNT(CASE WHEN read_at IS NOT NULL THEN 1 END) as total_read,
        COUNT(CASE WHEN status = 'delivered' THEN 1 END) as total_delivered,
        AVG(EXTRACT(epoch FROM (read_at - created_at))/3600) as avg_time_to_read,
        COUNT(DISTINCT recipient_id) as unique_recipients
      FROM notifications
      WHERE created_at >= NOW() - INTERVAL '${this.formatTimeRange(timeRange)}'
    `;

    const result = await this.db.query(query);
    const stats = result.rows[0];

    const typeStats = await this.getNotificationStatsByType(timeRange);

    const formattedStats = {
      totalSent: parseInt(stats.total_sent) || 0,
      totalRead: parseInt(stats.total_read) || 0,
      totalDelivered: parseInt(stats.total_delivered) || 0,
      avgTimeToRead: parseFloat(stats.avg_time_to_read) || 0,
      uniqueRecipients: parseInt(stats.unique_recipients) || 0,
      readRate: stats.total_sent > 0 ? (stats.total_read / stats.total_sent) * 100 : 0,
      deliveryRate: stats.total_sent > 0 ? (stats.total_delivered / stats.total_sent) * 100 : 0,
      byType: typeStats,
      timeRange
    };

    this.cache.set(cacheKey, formattedStats, 600000); // 10 minutes
    return formattedStats;
  }

  async getNotificationStatsByType(timeRange = '24h') {
    const query = `
      SELECT
        type,
        COUNT(*) as count,
        COUNT(CASE WHEN read_at IS NOT NULL THEN 1 END) as read_count,
        AVG(EXTRACT(epoch FROM (read_at - created_at))/3600) as avg_read_time
      FROM notifications
      WHERE created_at >= NOW() - INTERVAL '${this.formatTimeRange(timeRange)}'
      GROUP BY type
      ORDER BY count DESC
    `;

    const result = await this.db.query(query);
    const typeStats = {};

    result.rows.forEach(row => {
      typeStats[row.type] = {
        count: parseInt(row.count),
        readCount: parseInt(row.read_count),
        avgReadTime: parseFloat(row.avg_read_time) || 0,
        readRate: row.count > 0 ? (row.read_count / row.count) * 100 : 0
      };
    });

    return typeStats;
  }

  async processNotificationQueue() {
    const batchSize = 50;
    let processed = 0;

    // Get pending notifications
    const pendingNotifications = await this.getPendingNotifications(batchSize);

    for (const notification of pendingNotifications) {
      try {
        await this.deliverNotification(notification);
        processed++;
      } catch (error) {
        console.error(`Failed to deliver notification ${notification.id}:`, error);
        await this.markDeliveryFailed(notification, error.message);
      }
    }

    return processed;
  }

  async deliverNotification(notification) {
    const results = [];

    for (const channel of notification.channels) {
      try {
        const result = await this.deliverViaChannel(notification, channel);
        results.push({ channel, success: true, result });
      } catch (error) {
        results.push({ channel, success: false, error: error.message });
      }
    }

    // Update notification status
    const allSuccessful = results.every(r => r.success);
    notification.status = allSuccessful ? 'delivered' : 'partially_delivered';
    notification.sentAt = new Date().toISOString();
    notification.deliveryResults = results;

    await this.updateNotification(notification);

    return results;
  }

  async deliverViaChannel(notification, channel) {
    const channelConfig = this.deliveryChannels.get(channel);
    if (!channelConfig || !channelConfig.enabled) {
      throw new Error(`Channel ${channel} is not available`);
    }

    // Get template
    const template = this.templates.get(notification.type);
    if (!template) {
      throw new Error(`No template found for notification type ${notification.type}`);
    }

    // Render template
    const rendered = this.renderTemplate(template, notification, channel);

    // Deliver based on channel
    switch (channel) {
      case 'in_app':
        return await this.deliverInApp(notification, rendered);
      case 'email':
        return await this.deliverEmail(notification, rendered);
      case 'push':
        return await this.deliverPush(notification, rendered);
      case 'sms':
        return await this.deliverSMS(notification, rendered);
      default:
        throw new Error(`Unknown delivery channel: ${channel}`);
    }
  }

  renderTemplate(template, notification, channel) {
    const templateText = template[channel] || template.inApp;
    let rendered = templateText;

    // Replace placeholders
    const replacements = {
      actor: notification.data.actor || 'Someone',
      postTitle: notification.data.postTitle || 'your post',
      postContent: notification.data.postContent || '',
      postUrl: notification.data.postUrl || '#',
      actorUrl: notification.data.actorUrl || '#',
      ...notification.data
    };

    for (const [key, value] of Object.entries(replacements)) {
      rendered = rendered.replace(new RegExp(`{{${key}}}`, 'g'), value);
    }

    return rendered;
  }

  async deliverInApp(notification, content) {
    // Store in user's notification feed
    console.log(`Delivered in-app notification to ${notification.recipientId}: ${content}`);
    return { method: 'in_app', delivered: true };
  }

  async deliverEmail(notification, content) {
    // Send email using email service
    console.log(`Sent email notification to ${notification.recipientId}`);
    return { method: 'email', delivered: true };
  }

  async deliverPush(notification, content) {
    // Send push notification
    console.log(`Sent push notification to ${notification.recipientId}: ${content}`);
    return { method: 'push', delivered: true };
  }

  async deliverSMS(notification, content) {
    // Send SMS
    console.log(`Sent SMS notification to ${notification.recipientId}: ${content}`);
    return { method: 'sms', delivered: true };
  }

  // Helper methods
  shouldSendNotification(userPrefs, type, notificationType) {
    if (!userPrefs.enabled) return false;

    // Check category
    if (!userPrefs.categories[notificationType.category]) return false;

    // Check specific type
    if (userPrefs.types[type] === false) return false;

    // Check quiet hours
    if (this.isQuietHour(userPrefs.quietHours)) return false;

    return true;
  }

  determineChannels(userPrefs, type, options) {
    const channels = [];

    // Check user preferences for each channel
    for (const [channel, enabled] of Object.entries(userPrefs.channels)) {
      if (enabled && this.deliveryChannels.get(channel)?.enabled) {
        channels.push(channel);
      }
    }

    // Override with options if specified
    if (options.channels) {
      return options.channels.filter(channel => channels.includes(channel));
    }

    return channels;
  }

  calculateExpiry(priority) {
    const expiryTimes = {
      critical: 7 * 24 * 60 * 60 * 1000, // 7 days
      high: 3 * 24 * 60 * 60 * 1000,     // 3 days
      medium: 7 * 24 * 60 * 60 * 1000,   // 7 days
      low: 30 * 24 * 60 * 60 * 1000      // 30 days
    };

    const expiryTime = expiryTimes[priority] || expiryTimes.medium;
    return new Date(Date.now() + expiryTime).toISOString();
  }

  isQuietHour(quietHours) {
    if (!quietHours.enabled) return false;

    const now = new Date();
    const currentTime = now.getHours() * 100 + now.getMinutes();
    const startTime = this.parseTime(quietHours.start);
    const endTime = this.parseTime(quietHours.end);

    if (startTime < endTime) {
      return currentTime >= startTime && currentTime <= endTime;
    } else {
      // Overnight quiet hours
      return currentTime >= startTime || currentTime <= endTime;
    }
  }

  parseTime(timeString) {
    const [hours, minutes] = timeString.split(':').map(Number);
    return hours * 100 + minutes;
  }

  async isOnCooldown(userId, type, cooldown) {
    if (cooldown === 0) return false;

    const cacheKey = `cooldown_${userId}_${type}`;
    const lastSent = this.cache.get(cacheKey);

    if (!lastSent) return false;

    const timeSinceLast = Date.now() - lastSent;
    return timeSinceLast < cooldown;
  }

  // Database operations
  async storeNotification(notification) {
    const query = `
      INSERT INTO notifications (
        id, recipient_id, type, data, priority, channels,
        status, created_at, expires_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    `;

    const values = [
      notification.id,
      notification.recipientId,
      notification.type,
      JSON.stringify(notification.data),
      notification.priority,
      JSON.stringify(notification.channels),
      notification.status,
      notification.createdAt,
      notification.expiresAt
    ];

    await this.db.query(query, values);
  }

  async updateNotification(notification) {
    const query = `
      UPDATE notifications SET
        status = $1, sent_at = $2, read_at = $3, delivery_results = $4
      WHERE id = $5
    `;

    const values = [
      notification.status,
      notification.sentAt,
      notification.readAt,
      JSON.stringify(notification.deliveryResults || []),
      notification.id
    ];

    await this.db.query(query, values);
  }

  async getNotification(notificationId) {
    const query = 'SELECT * FROM notifications WHERE id = $1';
    const result = await this.db.query(query, [notificationId]);

    if (result.rows.length === 0) return null;

    return this.deserializeNotification(result.rows[0]);
  }

  deserializeNotification(row) {
    return {
      ...row,
      data: JSON.parse(row.data || '{}'),
      channels: JSON.parse(row.channels || '[]'),
      deliveryResults: JSON.parse(row.delivery_results || '[]')
    };
  }

  async getPendingNotifications(limit = 100) {
    const query = 'SELECT * FROM notifications WHERE status = $1 ORDER BY created_at ASC LIMIT $2';
    const result = await this.db.query(query, ['pending', limit]);
    return result.rows.map(row => this.deserializeNotification(row));
  }

  async markDeliveryFailed(notification, error) {
    notification.status = 'failed';
    notification.deliveryResults = [{ error }];
    await this.updateNotification(notification);
  }

  async getCapabilities() {
    return [
      ...super.getCapabilities(),
      'notification_delivery',
      'user_preferences',
      'multi_channel_support',
      'template_management',
      'queue_processing'
    ];
  }

  async calculateBusinessMetric(metricName, timeRange) {
    switch (metricName) {
      case 'notification_engagement':
        const stats = await this.getNotificationStats(timeRange);
        return {
          value: stats.readRate,
          unit: 'percentage',
          description: 'Notification read rate'
        };

      case 'notification_delivery_rate':
        const deliveryStats = await this.getNotificationStats(timeRange);
        return {
          value: deliveryStats.deliveryRate,
          unit: 'percentage',
          description: 'Notification delivery success rate'
        };

      default:
        return super.calculateBusinessMetric(metricName, timeRange);
    }
  }
}

module.exports = NotificationManager;
