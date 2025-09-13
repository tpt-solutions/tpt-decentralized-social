const { db } = require('../../config/database');
const { cacheManager } = require('../../cache');

class RealTimeAnalytics {
  constructor() {
    this.metrics = new Map();
    this.realTimeStats = {
      activeUsers: 0,
      currentSessions: 0,
      apiRequests: 0,
      errors: 0,
      timestamp: new Date().toISOString()
    };
    this.isCollecting = false;
  }

  startCollection() {
    if (this.isCollecting) return;

    this.isCollecting = true;
    console.log('Real-time analytics collection started');

    // Update metrics every minute
    this.collectionInterval = setInterval(() => {
      this.updateRealTimeMetrics();
    }, 60000);

    // Clean old analytics data daily
    this.cleanupInterval = setInterval(() => {
      this.cleanupOldData();
    }, 24 * 60 * 60 * 1000);
  }

  stopCollection() {
    if (!this.isCollecting) return;

    this.isCollecting = false;
    if (this.collectionInterval) {
      clearInterval(this.collectionInterval);
    }
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }
    console.log('Real-time analytics collection stopped');
  }

  async updateRealTimeMetrics() {
    try {
      // Get active users (users active in last 5 minutes)
      const activeUsersQuery = `
        SELECT COUNT(DISTINCT user_id) as count
        FROM user_activity
        WHERE timestamp > NOW() - INTERVAL '5 minutes'
      `;
      const activeUsers = await db.query(activeUsersQuery);
      this.realTimeStats.activeUsers = parseInt(activeUsers.rows[0].count);

      // Get current sessions
      this.realTimeStats.currentSessions = cacheManager.sessionCache.size();

      // Get API requests in last minute
      const apiRequestsQuery = `
        SELECT COUNT(*) as count
        FROM api_logs
        WHERE timestamp > NOW() - INTERVAL '1 minute'
      `;
      const apiRequests = await db.query(apiRequestsQuery);
      this.realTimeStats.apiRequests = parseInt(apiRequests.rows[0].count);

      // Get errors in last minute
      const errorsQuery = `
        SELECT COUNT(*) as count
        FROM error_logs
        WHERE timestamp > NOW() - INTERVAL '1 minute'
      `;
      const errors = await db.query(errorsQuery);
      this.realTimeStats.errors = parseInt(errors.rows[0].count);

      // Update timestamp
      this.realTimeStats.timestamp = new Date().toISOString();

    } catch (err) {
      console.error('Failed to update real-time metrics:', err);
    }
  }

  getRealTimeStats() {
    return {
      ...this.realTimeStats,
      serverLoad: process.cpuUsage(),
      memoryUsage: process.memoryUsage(),
      uptime: process.uptime()
    };
  }

  async getLiveUserActivity(timeRange = '1 hour') {
    const query = `
      SELECT
        user_id,
        u.username,
        MAX(timestamp) as last_activity,
        COUNT(*) as activity_count,
        EXTRACT(epoch FROM (NOW() - MAX(timestamp))) as seconds_since_active
      FROM user_activity ua
      JOIN users u ON ua.user_id = u.id
      WHERE timestamp > NOW() - INTERVAL '${timeRange}'
      GROUP BY user_id, u.username
      HAVING MAX(timestamp) > NOW() - INTERVAL '5 minutes'
      ORDER BY last_activity DESC
      LIMIT 50
    `;

    const result = await db.query(query);
    return result.rows;
  }

  async getLiveContentActivity(timeRange = '1 hour') {
    const query = `
      SELECT
        'post' as type,
        p.id,
        p.content,
        u.username as author,
        p.created_at,
        p.views,
        p.likes,
        p.comments,
        EXTRACT(epoch FROM (NOW() - p.created_at)) as seconds_since_created
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.created_at > NOW() - INTERVAL '${timeRange}'
      ORDER BY p.created_at DESC
      LIMIT 20
    `;

    const result = await db.query(query);
    return result.rows;
  }

  async getLiveSystemMetrics() {
    const metrics = {
      timestamp: new Date().toISOString(),
      cpu: process.cpuUsage(),
      memory: process.memoryUsage(),
      uptime: process.uptime(),
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch
    };

    // Get database connection status
    try {
      await db.query('SELECT 1');
      metrics.databaseStatus = 'connected';
    } catch (err) {
      metrics.databaseStatus = 'disconnected';
      metrics.databaseError = err.message;
    }

    // Get cache statistics
    metrics.cacheStats = {
      sessions: cacheManager.sessionCache.size(),
      analytics: cacheManager.analyticsCache.size(),
      api: cacheManager.apiCache.size()
    };

    return metrics;
  }

  async getLiveApiMetrics(timeRange = '5 minutes') {
    const query = `
      SELECT
        endpoint,
        method,
        COUNT(*) as request_count,
        AVG(response_time) as avg_response_time,
        MAX(response_time) as max_response_time,
        MIN(response_time) as min_response_time,
        COUNT(CASE WHEN status_code >= 400 THEN 1 END) as error_count
      FROM api_logs
      WHERE timestamp > NOW() - INTERVAL '${timeRange}'
      GROUP BY endpoint, method
      ORDER BY request_count DESC
      LIMIT 20
    `;

    const result = await db.query(query);
    return result.rows;
  }

  async getLiveErrorMetrics(timeRange = '1 hour') {
    const query = `
      SELECT
        error_type,
        COUNT(*) as error_count,
        MAX(timestamp) as last_occurrence,
        string_agg(DISTINCT endpoint, ', ') as affected_endpoints
      FROM error_logs
      WHERE timestamp > NOW() - INTERVAL '${timeRange}'
      GROUP BY error_type
      ORDER BY error_count DESC
      LIMIT 10
    `;

    const result = await db.query(query);
    return result.rows;
  }

  async getLivePerformanceMetrics() {
    const query = `
      SELECT
        AVG(response_time) as avg_response_time,
        PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY response_time) as p95_response_time,
        PERCENTILE_CONT(0.99) WITHIN GROUP (ORDER BY response_time) as p99_response_time,
        COUNT(CASE WHEN response_time > 1000 THEN 1 END) as slow_requests,
        COUNT(*) as total_requests
      FROM api_logs
      WHERE timestamp > NOW() - INTERVAL '5 minutes'
    `;

    const result = await db.query(query);
    return result.rows[0] || {};
  }

  async getLiveGeographicActivity() {
    const query = `
      SELECT
        country,
        COUNT(DISTINCT user_id) as active_users,
        COUNT(*) as activity_count
      FROM user_activity ua
      JOIN users u ON ua.user_id = u.id
      WHERE ua.timestamp > NOW() - INTERVAL '10 minutes' AND u.country IS NOT NULL
      GROUP BY country
      ORDER BY active_users DESC
      LIMIT 10
    `;

    const result = await db.query(query);
    return result.rows;
  }

  async getLiveDeviceActivity() {
    const query = `
      SELECT
        device_type,
        browser,
        COUNT(DISTINCT session_id) as active_sessions,
        COUNT(*) as activity_count
      FROM user_sessions us
      JOIN user_activity ua ON us.session_id = ua.session_id
      WHERE us.start_time > NOW() - INTERVAL '10 minutes'
      GROUP BY device_type, browser
      ORDER BY active_sessions DESC
      LIMIT 10
    `;

    const result = await db.query(query);
    return result.rows;
  }

  async recordUserActivity(userId, action, details = {}, ipAddress = null, userAgent = null) {
    try {
      const query = `
        INSERT INTO user_activity (user_id, action, details, ip_address, user_agent, timestamp)
        VALUES ($1, $2, $3, $4, $5, NOW())
      `;

      await db.query(query, [userId, action, JSON.stringify(details), ipAddress, userAgent]);
    } catch (err) {
      console.error('Failed to record user activity:', err);
    }
  }

  async recordApiRequest(method, endpoint, responseTime, statusCode, userId = null, ipAddress = null) {
    try {
      const query = `
        INSERT INTO api_logs (method, endpoint, response_time, status_code, user_id, ip_address, timestamp)
        VALUES ($1, $2, $3, $4, $5, $6, NOW())
      `;

      await db.query(query, [method, endpoint, responseTime, statusCode, userId, ipAddress]);
    } catch (err) {
      console.error('Failed to record API request:', err);
    }
  }

  async recordError(errorType, message, stackTrace = null, endpoint = null, userId = null) {
    try {
      const query = `
        INSERT INTO error_logs (error_type, message, stack_trace, endpoint, user_id, timestamp)
        VALUES ($1, $2, $3, $4, $5, NOW())
      `;

      await db.query(query, [errorType, message, stackTrace, endpoint, userId]);
    } catch (err) {
      console.error('Failed to record error:', err);
    }
  }

  async getRealTimeDashboard() {
    const [
      stats,
      userActivity,
      contentActivity,
      systemMetrics,
      apiMetrics,
      errors
    ] = await Promise.all([
      this.getRealTimeStats(),
      this.getLiveUserActivity(),
      this.getLiveContentActivity(),
      this.getLiveSystemMetrics(),
      this.getLiveApiMetrics(),
      this.getLiveErrorMetrics()
    ]);

    return {
      stats,
      activeUsers: userActivity,
      recentContent: contentActivity,
      systemHealth: systemMetrics,
      apiPerformance: apiMetrics,
      recentErrors: errors,
      timestamp: new Date().toISOString()
    };
  }

  async cleanupOldData() {
    try {
      // Clean up old real-time analytics data (keep last 7 days)
      const queries = [
        'DELETE FROM user_activity WHERE timestamp < NOW() - INTERVAL \'7 days\'',
        'DELETE FROM api_logs WHERE timestamp < NOW() - INTERVAL \'7 days\'',
        'DELETE FROM error_logs WHERE timestamp < NOW() - INTERVAL \'7 days\''
      ];

      for (const query of queries) {
        await db.query(query);
      }

      console.log('Old real-time analytics data cleaned up');
    } catch (err) {
      console.error('Failed to cleanup old real-time analytics data:', err);
    }
  }

  // WebSocket broadcasting for real-time updates
  broadcastUpdate(wsServer, data) {
    if (wsServer && wsServer.broadcast) {
      wsServer.broadcast({
        type: 'analytics_update',
        data: data,
        timestamp: new Date().toISOString()
      });
    }
  }

  // Alert system for real-time monitoring
  async checkAlerts() {
    const alerts = [];

    const stats = this.getRealTimeStats();

    // Check error rate
    if (stats.errors > 10) {
      alerts.push({
        type: 'high_error_rate',
        severity: 'high',
        message: `High error rate detected: ${stats.errors} errors in last minute`,
        timestamp: new Date().toISOString()
      });
    }

    // Check response time degradation
    const performance = await this.getLivePerformanceMetrics();
    if (performance.avg_response_time > 2000) {
      alerts.push({
        type: 'slow_response_time',
        severity: 'medium',
        message: `Average response time is high: ${performance.avg_response_time}ms`,
        timestamp: new Date().toISOString()
      });
    }

    // Check user activity drop
    if (stats.activeUsers < 5) {
      alerts.push({
        type: 'low_activity',
        severity: 'low',
        message: `Low user activity: only ${stats.activeUsers} active users`,
        timestamp: new Date().toISOString()
      });
    }

    return alerts;
  }
}

module.exports = RealTimeAnalytics;
