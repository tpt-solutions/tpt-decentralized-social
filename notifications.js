// TPT Decentralized Social Network - Notification System

const { cacheManager } = require('./cache');

class NotificationEngine {
  constructor(dbConfig, webSocketServer) {
    this.db = dbConfig;
    this.wss = webSocketServer;
    this.notifications = new Map(); // userId -> notifications array
    this.notificationSettings = new Map(); // userId -> settings
    this.templates = new Map();
    this.scheduledNotifications = new Map();

    this.initializeTemplates();
    this.initializeDefaultSettings();
  }

  // Initialize notification templates
  initializeTemplates() {
    this.templates.set('welcome', {
      title: 'Welcome to TPT Social!',
      message: 'Thank you for joining our decentralized social network.',
      type: 'system',
      icon: '🎉'
    });

    this.templates.set('post_like', {
      title: 'Someone liked your post',
      message: '{{username}} liked your post "{{postTitle}}"',
      type: 'interaction',
      icon: '❤️'
    });

    this.templates.set('post_comment', {
      title: 'New comment on your post',
      message: '{{username}} commented on your post "{{postTitle}}"',
      type: 'interaction',
      icon: '💬'
    });

    this.templates.set('follow', {
      title: 'New follower',
      message: '{{username}} started following you',
      type: 'social',
      icon: '👥'
    });

    this.templates.set('message', {
      title: 'New message',
      message: 'You have a new message from {{username}}',
      type: 'communication',
      icon: '✉️'
    });

    this.templates.set('community_invite', {
      title: 'Community invitation',
      message: 'You have been invited to join {{communityName}}',
      type: 'social',
      icon: '📨'
    });

    this.templates.set('subscription_expiring', {
      title: 'Subscription expiring soon',
      message: 'Your {{planName}} subscription expires in {{daysLeft}} days',
      type: 'billing',
      icon: '⏰'
    });

    this.templates.set('payment_success', {
      title: 'Payment successful',
      message: 'Your payment of ${{amount}} has been processed successfully',
      type: 'billing',
      icon: '💳'
    });

    this.templates.set('moderation_action', {
      title: 'Content moderation',
      message: 'Your content has been {{action}} for: {{reason}}',
      type: 'moderation',
      icon: '⚠️'
    });

    this.templates.set('security_alert', {
      title: 'Security alert',
      message: 'Unusual activity detected on your account',
      type: 'security',
      icon: '🔒'
    });
  }

  // Initialize default notification settings
  initializeDefaultSettings() {
    this.defaultSettings = {
      email: {
        enabled: true,
        frequency: 'immediate', // immediate, daily, weekly
        types: {
          system: true,
          interaction: true,
          social: true,
          communication: true,
          billing: true,
          moderation: true,
          security: true
        }
      },
      push: {
        enabled: true,
        types: {
          system: true,
          interaction: true,
          social: false,
          communication: true,
          billing: true,
          moderation: true,
          security: true
        }
      },
      inApp: {
        enabled: true,
        sound: true,
        badge: true,
        types: {
          system: true,
          interaction: true,
          social: true,
          communication: true,
          billing: true,
          moderation: true,
          security: true
        }
      }
    };
  }

  // Create and send notification
  async createNotification(userId, templateName, data = {}, options = {}) {
    try {
      const template = this.templates.get(templateName);
      if (!template) {
        throw new Error(`Notification template '${templateName}' not found`);
      }

      // Get user settings
      const userSettings = await this.getUserNotificationSettings(userId);

      // Create notification
      const notification = {
        id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
        userId,
        template: templateName,
        title: this.interpolate(template.title, data),
        message: this.interpolate(template.message, data),
        type: template.type,
        icon: template.icon,
        data,
        read: false,
        createdAt: new Date().toISOString(),
        expiresAt: options.expiresAt || null,
        priority: options.priority || 'normal' // low, normal, high, urgent
      };

      // Store notification
      if (!this.notifications.has(userId)) {
        this.notifications.set(userId, []);
      }
      this.notifications.get(userId).unshift(notification);

      // Keep only last 100 notifications per user
      const userNotifications = this.notifications.get(userId);
      if (userNotifications.length > 100) {
        userNotifications.splice(100);
      }

      // Send real-time notification via WebSocket
      if (this.wss && userSettings.inApp.enabled && userSettings.inApp.types[template.type]) {
        this.wss.sendNotification(userId, notification);
      }

      // Send email notification
      if (userSettings.email.enabled && userSettings.email.types[template.type]) {
        await this.sendEmailNotification(userId, notification, userSettings.email.frequency);
      }

      // Send push notification (if implemented)
      if (userSettings.push.enabled && userSettings.push.types[template.type]) {
        await this.sendPushNotification(userId, notification);
      }

      // Cache notification
      cacheManager.contentCache.setContent(`notification:${notification.id}`, notification, 'application/json');

      console.log(`Notification sent to user ${userId}: ${templateName}`);

      return notification.id;

    } catch (err) {
      console.error('Failed to create notification:', err);
      return null;
    }
  }

  // Interpolate template variables
  interpolate(template, data) {
    let result = template;
    for (const [key, value] of Object.entries(data)) {
      const regex = new RegExp(`{{${key}}}`, 'g');
      result = result.replace(regex, value);
    }
    return result;
  }

  // Get user notification settings
  async getUserNotificationSettings(userId) {
    // In a real implementation, this would fetch from database
    // For now, return default settings
    if (!this.notificationSettings.has(userId)) {
      this.notificationSettings.set(userId, JSON.parse(JSON.stringify(this.defaultSettings)));
    }

    return this.notificationSettings.get(userId);
  }

  // Update user notification settings
  async updateUserNotificationSettings(userId, settings) {
    this.notificationSettings.set(userId, settings);

    // In a real implementation, save to database
    console.log(`Updated notification settings for user ${userId}`);

    return true;
  }

  // Get user notifications
  async getUserNotifications(userId, options = {}) {
    const { limit = 50, offset = 0, unreadOnly = false, type = null } = options;

    if (!this.notifications.has(userId)) {
      return [];
    }

    let userNotifications = this.notifications.get(userId);

    // Filter by type
    if (type) {
      userNotifications = userNotifications.filter(n => n.type === type);
    }

    // Filter by read status
    if (unreadOnly) {
      userNotifications = userNotifications.filter(n => !n.read);
    }

    // Apply pagination
    return userNotifications.slice(offset, offset + limit);
  }

  // Mark notification as read
  async markAsRead(userId, notificationId) {
    if (!this.notifications.has(userId)) {
      return false;
    }

    const notification = this.notifications.get(userId).find(n => n.id === notificationId);
    if (notification) {
      notification.read = true;
      notification.readAt = new Date().toISOString();

      // Update cache
      cacheManager.contentCache.setContent(`notification:${notificationId}`, notification, 'application/json');

      return true;
    }

    return false;
  }

  // Mark all notifications as read
  async markAllAsRead(userId) {
    if (!this.notifications.has(userId)) {
      return 0;
    }

    let count = 0;
    const userNotifications = this.notifications.get(userId);

    for (const notification of userNotifications) {
      if (!notification.read) {
        notification.read = true;
        notification.readAt = new Date().toISOString();
        count++;
      }
    }

    return count;
  }

  // Delete notification
  async deleteNotification(userId, notificationId) {
    if (!this.notifications.has(userId)) {
      return false;
    }

    const userNotifications = this.notifications.get(userId);
    const index = userNotifications.findIndex(n => n.id === notificationId);

    if (index !== -1) {
      userNotifications.splice(index, 1);

      // Remove from cache
      cacheManager.contentCache.delete(`notification:${notificationId}`);

      return true;
    }

    return false;
  }

  // Send email notification
  async sendEmailNotification(userId, notification, frequency) {
    // In a real implementation, this would queue emails based on frequency
    // For now, just log the email that would be sent
    console.log(`Email notification queued for user ${userId}: ${notification.title}`);

    // Implementation would use the email system from server.js
    // This is a placeholder for the actual email sending logic
  }

  // Send push notification
  async sendPushNotification(userId, notification) {
    // In a real implementation, this would integrate with push notification services
    // like Firebase Cloud Messaging, OneSignal, etc.
    console.log(`Push notification sent to user ${userId}: ${notification.title}`);

    // Placeholder for push notification logic
  }

  // Schedule notification
  async scheduleNotification(userId, templateName, data, scheduleTime, options = {}) {
    const scheduleId = Date.now().toString();

    const scheduledNotification = {
      id: scheduleId,
      userId,
      templateName,
      data,
      scheduleTime,
      options,
      createdAt: new Date().toISOString()
    };

    if (!this.scheduledNotifications.has(userId)) {
      this.scheduledNotifications.set(userId, []);
    }
    this.scheduledNotifications.get(userId).push(scheduledNotification);

    // Set timeout to send notification at scheduled time
    const delay = new Date(scheduleTime) - new Date();
    if (delay > 0) {
      setTimeout(async () => {
        await this.createNotification(userId, templateName, data, options);

        // Remove from scheduled notifications
        const userScheduled = this.scheduledNotifications.get(userId);
        if (userScheduled) {
          const index = userScheduled.findIndex(n => n.id === scheduleId);
          if (index !== -1) {
            userScheduled.splice(index, 1);
          }
        }
      }, delay);
    }

    return scheduleId;
  }

  // Cancel scheduled notification
  async cancelScheduledNotification(userId, scheduleId) {
    if (!this.scheduledNotifications.has(userId)) {
      return false;
    }

    const userScheduled = this.scheduledNotifications.get(userId);
    const index = userScheduled.findIndex(n => n.id === scheduleId);

    if (index !== -1) {
      userScheduled.splice(index, 1);
      return true;
    }

    return false;
  }

  // Get notification statistics
  async getNotificationStats(timeRange = '24h') {
    const stats = {
      totalSent: 0,
      byType: {},
      byChannel: {
        email: 0,
        push: 0,
        inApp: 0
      },
      deliveryRates: {
        email: 0,
        push: 0,
        inApp: 0
      }
    };

    // Count notifications by type
    for (const [userId, userNotifications] of this.notifications.entries()) {
      for (const notification of userNotifications) {
        stats.totalSent++;

        // Count by type
        stats.byType[notification.type] = (stats.byType[notification.type] || 0) + 1;
      }
    }

    return stats;
  }

  // Bulk notification sending
  async sendBulkNotification(userIds, templateName, data, options = {}) {
    const results = {
      successful: 0,
      failed: 0,
      errors: []
    };

    for (const userId of userIds) {
      try {
        await this.createNotification(userId, templateName, data, options);
        results.successful++;
      } catch (err) {
        results.failed++;
        results.errors.push({ userId, error: err.message });
      }
    }

    return results;
  }

  // Notification preferences management
  async updateNotificationPreferences(userId, preferences) {
    const currentSettings = await this.getUserNotificationSettings(userId);

    // Merge preferences with current settings
    const updatedSettings = this.deepMerge(currentSettings, preferences);

    await this.updateUserNotificationSettings(userId, updatedSettings);

    return updatedSettings;
  }

  // Deep merge utility
  deepMerge(target, source) {
    const result = { ...target };

    for (const key in source) {
      if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
        result[key] = this.deepMerge(target[key] || {}, source[key]);
      } else {
        result[key] = source[key];
      }
    }

    return result;
  }

  // Clean up old notifications
  async cleanupOldNotifications(daysOld = 30) {
    const cutoffDate = new Date(Date.now() - (daysOld * 24 * 60 * 60 * 1000));

    for (const [userId, userNotifications] of this.notifications.entries()) {
      const filteredNotifications = userNotifications.filter(notification =>
        new Date(notification.createdAt) > cutoffDate
      );

      if (filteredNotifications.length === 0) {
        this.notifications.delete(userId);
      } else {
        this.notifications.set(userId, filteredNotifications);
      }
    }

    console.log('Old notifications cleaned up');
  }

  // Export notification data
  async exportNotificationData(userId, format = 'json') {
    const notifications = await this.getUserNotifications(userId, { limit: 1000 });
    const settings = await this.getUserNotificationSettings(userId);

    const data = {
      userId,
      notifications,
      settings,
      exportedAt: new Date().toISOString()
    };

    switch (format) {
      case 'csv':
        return this.convertNotificationsToCSV(notifications);
      case 'json':
      default:
        return JSON.stringify(data, null, 2);
    }
  }

  convertNotificationsToCSV(notifications) {
    let csv = 'ID,Type,Title,Message,Read,Created At\n';

    for (const notification of notifications) {
      csv += `${notification.id},${notification.type},"${notification.title}","${notification.message}",${notification.read},${notification.createdAt}\n`;
    }

    return csv;
  }

  // Real-time notification broadcasting
  broadcastNotification(notification, targetUsers = null) {
    if (!this.wss) return;

    if (targetUsers) {
      // Send to specific users
      for (const userId of targetUsers) {
        this.wss.sendNotification(userId, notification);
      }
    } else {
      // Broadcast to all connected users
      this.wss.broadcast({
        type: 'broadcast_notification',
        notification
      });
    }
  }

  // Initialize user with default notifications
  async initializeUserNotifications(userId) {
    // Send welcome notification
    await this.createNotification(userId, 'welcome');

    // Set default notification settings
    await this.updateUserNotificationSettings(userId, this.defaultSettings);

    console.log(`Initialized notifications for user ${userId}`);
  }
}

module.exports = NotificationEngine;
