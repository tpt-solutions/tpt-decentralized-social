/**
 * Notification Utilities
 * Provides comprehensive notification management and delivery
 */

/**
 * Notification types
 */
const NOTIFICATION_TYPES = {
  EMAIL: 'email',
  PUSH: 'push',
  SMS: 'sms',
  IN_APP: 'in_app',
  WEBHOOK: 'webhook'
};

/**
 * Notification priorities
 */
const NOTIFICATION_PRIORITIES = {
  LOW: 'low',
  NORMAL: 'normal',
  HIGH: 'high',
  URGENT: 'urgent'
};

/**
 * Notification statuses
 */
const NOTIFICATION_STATUSES = {
  PENDING: 'pending',
  SENT: 'sent',
  DELIVERED: 'delivered',
  READ: 'read',
  FAILED: 'failed',
  CANCELLED: 'cancelled'
};

/**
 * Notification channels configuration
 */
const CHANNEL_CONFIG = {
  [NOTIFICATION_TYPES.EMAIL]: {
    batchSize: 50,
    rateLimit: 100, // per minute
    retryAttempts: 3,
    retryDelay: 300000 // 5 minutes
  },
  [NOTIFICATION_TYPES.PUSH]: {
    batchSize: 100,
    rateLimit: 500,
    retryAttempts: 2,
    retryDelay: 60000 // 1 minute
  },
  [NOTIFICATION_TYPES.SMS]: {
    batchSize: 10,
    rateLimit: 20,
    retryAttempts: 1,
    retryDelay: 60000
  },
  [NOTIFICATION_TYPES.IN_APP]: {
    batchSize: 200,
    rateLimit: 1000,
    retryAttempts: 0,
    retryDelay: 0
  },
  [NOTIFICATION_TYPES.WEBHOOK]: {
    batchSize: 25,
    rateLimit: 200,
    retryAttempts: 5,
    retryDelay: 120000 // 2 minutes
  }
};

/**
 * Notification queue (in-memory - in production use Redis/Message Queue)
 */
class NotificationQueue {
  constructor() {
    this.queue = new Map();
    this.processing = false;
  }

  /**
   * Add notification to queue
   * @param {Object} notification - Notification object
   */
  add(notification) {
    const channel = notification.channel || NOTIFICATION_TYPES.IN_APP;

    if (!this.queue.has(channel)) {
      this.queue.set(channel, []);
    }

    this.queue.get(channel).push({
      ...notification,
      id: generateNotificationId(),
      status: NOTIFICATION_STATUSES.PENDING,
      createdAt: new Date().toISOString(),
      attempts: 0
    });

    this.processQueue(channel);
  }

  /**
   * Process queue for a channel
   * @param {string} channel - Notification channel
   */
  async processQueue(channel) {
    if (this.processing) return;

    this.processing = true;

    try {
      const channelQueue = this.queue.get(channel) || [];
      const config = CHANNEL_CONFIG[channel];

      if (!config) {
        console.error(`Unknown notification channel: ${channel}`);
        return;
      }

      // Process in batches
      const batchSize = config.batchSize;
      const batch = channelQueue.splice(0, batchSize);

      if (batch.length > 0) {
        await this.processBatch(channel, batch, config);
      }

    } catch (error) {
      console.error(`Error processing notification queue for ${channel}:`, error);
    } finally {
      this.processing = false;

      // Continue processing if there are more items
      if ((this.queue.get(channel) || []).length > 0) {
        setTimeout(() => this.processQueue(channel), 1000);
      }
    }
  }

  /**
   * Process a batch of notifications
   * @param {string} channel - Notification channel
   * @param {Array} batch - Batch of notifications
   * @param {Object} config - Channel configuration
   */
  async processBatch(channel, batch, config) {
    const results = [];

    for (const notification of batch) {
      try {
        const result = await sendNotification(notification, channel);
        results.push({ ...notification, status: NOTIFICATION_STATUSES.SENT, result });
      } catch (error) {
        notification.attempts++;
        notification.lastError = error.message;

        if (notification.attempts < config.retryAttempts) {
          // Retry later
          setTimeout(() => {
            this.add(notification);
          }, config.retryDelay);
          results.push({ ...notification, status: NOTIFICATION_STATUSES.PENDING });
        } else {
          // Mark as failed
          results.push({ ...notification, status: NOTIFICATION_STATUSES.FAILED });
        }
      }
    }

    // Update batch results
    this.updateBatchResults(channel, results);
  }

  /**
   * Update batch results
   * @param {string} channel - Notification channel
   * @param {Array} results - Results array
   */
  updateBatchResults(channel, results) {
    // In production, this would update a database
    console.log(`Processed ${results.length} notifications for ${channel}`);

    // Log results for monitoring
    const successCount = results.filter(r => r.status === NOTIFICATION_STATUSES.SENT).length;
    const failureCount = results.filter(r => r.status === NOTIFICATION_STATUSES.FAILED).length;

    console.log(`Channel ${channel}: ${successCount} sent, ${failureCount} failed`);
  }

  /**
   * Get queue status
   * @returns {Object} Queue status
   */
  getStatus() {
    const status = {};

    for (const [channel, queue] of this.queue.entries()) {
      status[channel] = {
        queued: queue.length,
        pending: queue.filter(n => n.status === NOTIFICATION_STATUSES.PENDING).length,
        failed: queue.filter(n => n.status === NOTIFICATION_STATUSES.FAILED).length
      };
    }

    return status;
  }
}

const notificationQueue = new NotificationQueue();

/**
 * Send notification via specified channel
 * @param {Object} notification - Notification object
 * @param {string} channel - Notification channel
 * @returns {Promise<Object>} Send result
 */
async function sendNotification(notification, channel) {
  switch (channel) {
    case NOTIFICATION_TYPES.EMAIL:
      return await sendEmail(notification);
    case NOTIFICATION_TYPES.PUSH:
      return await sendPush(notification);
    case NOTIFICATION_TYPES.SMS:
      return await sendSMS(notification);
    case NOTIFICATION_TYPES.IN_APP:
      return await sendInApp(notification);
    case NOTIFICATION_TYPES.WEBHOOK:
      return await sendWebhook(notification);
    default:
      throw new Error(`Unsupported notification channel: ${channel}`);
  }
}

/**
 * Send email notification
 * @param {Object} notification - Email notification
 * @returns {Promise<Object>} Send result
 */
async function sendEmail(notification) {
  const { to, subject, body, attachments = [] } = notification;

  // In production, integrate with email service (SendGrid, SES, etc.)
  console.log(`Sending email to ${to}: ${subject}`);

  // Simulate email sending
  await new Promise(resolve => setTimeout(resolve, 100));

  return {
    messageId: generateMessageId(),
    delivered: true,
    timestamp: new Date().toISOString()
  };
}

/**
 * Send push notification
 * @param {Object} notification - Push notification
 * @returns {Promise<Object>} Send result
 */
async function sendPush(notification) {
  const { to, title, body, data = {} } = notification;

  // In production, integrate with push service (FCM, APNS, etc.)
  console.log(`Sending push to ${to}: ${title}`);

  // Simulate push sending
  await new Promise(resolve => setTimeout(resolve, 50));

  return {
    messageId: generateMessageId(),
    delivered: true,
    timestamp: new Date().toISOString()
  };
}

/**
 * Send SMS notification
 * @param {Object} notification - SMS notification
 * @returns {Promise<Object>} Send result
 */
async function sendSMS(notification) {
  const { to, body } = notification;

  // In production, integrate with SMS service (Twilio, etc.)
  console.log(`Sending SMS to ${to}: ${body}`);

  // Simulate SMS sending
  await new Promise(resolve => setTimeout(resolve, 200));

  return {
    messageId: generateMessageId(),
    delivered: true,
    timestamp: new Date().toISOString()
  };
}

/**
 * Send in-app notification
 * @param {Object} notification - In-app notification
 * @returns {Promise<Object>} Send result
 */
async function sendInApp(notification) {
  const { userId, title, body, data = {} } = notification;

  // In production, store in database and emit via WebSocket
  console.log(`Sending in-app to user ${userId}: ${title}`);

  // Simulate in-app sending
  await new Promise(resolve => setTimeout(resolve, 10));

  return {
    messageId: generateMessageId(),
    delivered: true,
    timestamp: new Date().toISOString()
  };
}

/**
 * Send webhook notification
 * @param {Object} notification - Webhook notification
 * @returns {Promise<Object>} Send result
 */
async function sendWebhook(notification) {
  const { url, payload, headers = {} } = notification;

  // In production, make HTTP request to webhook URL
  console.log(`Sending webhook to ${url}`);

  // Simulate webhook sending
  await new Promise(resolve => setTimeout(resolve, 150));

  return {
    messageId: generateMessageId(),
    delivered: true,
    timestamp: new Date().toISOString(),
    response: { status: 200, message: 'OK' }
  };
}

/**
 * Create notification
 * @param {Object} options - Notification options
 * @returns {Object} Notification object
 */
function createNotification(options) {
  const {
    type = NOTIFICATION_TYPES.IN_APP,
    priority = NOTIFICATION_PRIORITIES.NORMAL,
    recipient,
    title,
    body,
    data = {},
    template,
    scheduledFor,
    expiresAt
  } = options;

  return {
    id: generateNotificationId(),
    type,
    priority,
    recipient,
    title,
    body,
    data,
    template,
    scheduledFor,
    expiresAt,
    status: NOTIFICATION_STATUSES.PENDING,
    createdAt: new Date().toISOString(),
    attempts: 0
  };
}

/**
 * Send notification immediately
 * @param {Object} notification - Notification to send
 * @returns {Promise<Object>} Send result
 */
async function sendNotificationImmediately(notification) {
  const channel = notification.type || NOTIFICATION_TYPES.IN_APP;
  return await sendNotification(notification, channel);
}

/**
 * Queue notification for later delivery
 * @param {Object} notification - Notification to queue
 */
function queueNotification(notification) {
  notificationQueue.add(notification);
}

/**
 * Send bulk notifications
 * @param {Array} notifications - Array of notifications
 * @param {Object} options - Bulk options
 * @returns {Promise<Array>} Send results
 */
async function sendBulkNotifications(notifications, options = {}) {
  const { batchSize = 50, delay = 100 } = options;
  const results = [];

  for (let i = 0; i < notifications.length; i += batchSize) {
    const batch = notifications.slice(i, i + batchSize);

    const batchPromises = batch.map(notification => sendNotificationImmediately(notification));
    const batchResults = await Promise.allSettled(batchPromises);

    results.push(...batchResults);

    // Delay between batches to avoid rate limits
    if (i + batchSize < notifications.length) {
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  return results;
}

/**
 * Get notification templates
 * @returns {Object} Available templates
 */
function getNotificationTemplates() {
  return {
    welcome: {
      title: 'Welcome to TPT!',
      body: 'Thank you for joining our decentralized social network.',
      type: NOTIFICATION_TYPES.EMAIL
    },
    password_reset: {
      title: 'Password Reset Requested',
      body: 'Click the link below to reset your password.',
      type: NOTIFICATION_TYPES.EMAIL,
      priority: NOTIFICATION_PRIORITIES.HIGH
    },
    subscription_expiring: {
      title: 'Subscription Expiring Soon',
      body: 'Your subscription will expire in {{days}} days.',
      type: NOTIFICATION_TYPES.EMAIL
    },
    new_follower: {
      title: 'New Follower',
      body: '{{username}} started following you.',
      type: NOTIFICATION_TYPES.IN_APP
    },
    post_liked: {
      title: 'Post Liked',
      body: '{{username}} liked your post.',
      type: NOTIFICATION_TYPES.IN_APP
    },
    comment_received: {
      title: 'New Comment',
      body: '{{username}} commented on your post.',
      type: NOTIFICATION_TYPES.IN_APP
    },
    security_alert: {
      title: 'Security Alert',
      body: 'Unusual activity detected on your account.',
      type: NOTIFICATION_TYPES.EMAIL,
      priority: NOTIFICATION_PRIORITIES.URGENT
    }
  };
}

/**
 * Render notification template
 * @param {string} templateName - Template name
 * @param {Object} variables - Template variables
 * @returns {Object} Rendered notification
 */
function renderTemplate(templateName, variables = {}) {
  const templates = getNotificationTemplates();
  const template = templates[templateName];

  if (!template) {
    throw new Error(`Template not found: ${templateName}`);
  }

  let title = template.title;
  let body = template.body;

  // Replace variables
  for (const [key, value] of Object.entries(variables)) {
    const regex = new RegExp(`\\{\\{${key}\\}\\}`, 'g');
    title = title.replace(regex, value);
    body = body.replace(regex, value);
  }

  return {
    ...template,
    title,
    body,
    variables
  };
}

/**
 * Schedule notification for future delivery
 * @param {Object} notification - Notification to schedule
 * @param {Date|string} scheduledTime - When to send
 */
function scheduleNotification(notification, scheduledTime) {
  notification.scheduledFor = new Date(scheduledTime).toISOString();
  notification.status = NOTIFICATION_STATUSES.PENDING;

  // In production, store in database with scheduled job
  console.log(`Notification scheduled for ${notification.scheduledFor}`);
}

/**
 * Cancel scheduled notification
 * @param {string} notificationId - Notification ID to cancel
 */
function cancelNotification(notificationId) {
  // In production, update database status
  console.log(`Notification cancelled: ${notificationId}`);
}

/**
 * Get notification delivery statistics
 * @param {Object} filters - Filter options
 * @returns {Object} Delivery statistics
 */
function getDeliveryStats(filters = {}) {
  // In production, query database for statistics
  return {
    total: 1000,
    sent: 950,
    delivered: 920,
    read: 800,
    failed: 50,
    deliveryRate: 92,
    openRate: 80
  };
}

/**
 * Generate unique notification ID
 * @returns {string} Notification ID
 */
function generateNotificationId() {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substr(2, 5);
  return `notif_${timestamp}_${random}`.toUpperCase();
}

/**
 * Generate unique message ID
 * @returns {string} Message ID
 */
function generateMessageId() {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substr(2, 5);
  return `msg_${timestamp}_${random}`.toUpperCase();
}

/**
 * Validate notification object
 * @param {Object} notification - Notification to validate
 * @returns {Object} Validation result
 */
function validateNotification(notification) {
  const errors = [];

  if (!notification.recipient) {
    errors.push('Recipient is required');
  }

  if (!notification.title && !notification.body) {
    errors.push('Either title or body is required');
  }

  if (notification.type && !Object.values(NOTIFICATION_TYPES).includes(notification.type)) {
    errors.push('Invalid notification type');
  }

  if (notification.priority && !Object.values(NOTIFICATION_PRIORITIES).includes(notification.priority)) {
    errors.push('Invalid notification priority');
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}

/**
 * Get user notification preferences
 * @param {string} userId - User ID
 * @returns {Object} User preferences
 */
function getUserPreferences(userId) {
  // In production, fetch from database
  return {
    email: {
      marketing: true,
      security: true,
      updates: true
    },
    push: {
      likes: true,
      comments: true,
      follows: true,
      mentions: true
    },
    sms: {
      security: true,
      marketing: false
    },
    inApp: {
      all: true
    }
  };
}

/**
 * Update user notification preferences
 * @param {string} userId - User ID
 * @param {Object} preferences - New preferences
 */
function updateUserPreferences(userId, preferences) {
  // In production, update database
  console.log(`Updated preferences for user ${userId}`);
}

/**
 * Send test notification
 * @param {string} channel - Notification channel
 * @param {string} recipient - Test recipient
 * @returns {Promise<Object>} Test result
 */
async function sendTestNotification(channel, recipient) {
  const testNotification = createNotification({
    type: channel,
    recipient,
    title: 'Test Notification',
    body: 'This is a test notification from TPT.',
    priority: NOTIFICATION_PRIORITIES.NORMAL
  });

  return await sendNotificationImmediately(testNotification);
}

module.exports = {
  NOTIFICATION_TYPES,
  NOTIFICATION_PRIORITIES,
  NOTIFICATION_STATUSES,
  createNotification,
  sendNotificationImmediately,
  queueNotification,
  sendBulkNotifications,
  renderTemplate,
  scheduleNotification,
  cancelNotification,
  getDeliveryStats,
  validateNotification,
  getUserPreferences,
  updateUserPreferences,
  sendTestNotification,
  notificationQueue
};
