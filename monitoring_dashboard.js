// TPT Decentralized Social Network - Advanced Monitoring Dashboard

const { cacheManager } = require('./cache');

class MonitoringDashboard {
  constructor(dbConfig, systems) {
    this.db = dbConfig;
    this.systems = systems;
    this.dashboards = new Map();
    this.widgets = new Map();
    this.alerts = new Map();
    this.metrics = new Map();

    this.initializeDashboards();
    this.initializeWidgets();
    this.startRealTimeUpdates();
  }

  // Initialize monitoring dashboards
  initializeDashboards() {
    // System Health Dashboard
    this.dashboards.set('system_health', {
      id: 'system_health',
      name: 'System Health',
      description: 'Real-time system performance and health metrics',
      category: 'infrastructure',
      widgets: ['cpu_usage', 'memory_usage', 'disk_usage', 'network_io'],
      refreshInterval: 30000,
      permissions: ['admin', 'moderator']
    });

    // Application Performance Dashboard
    this.dashboards.set('app_performance', {
      id: 'app_performance',
      name: 'Application Performance',
      description: 'Application response times, throughput, and error rates',
      category: 'application',
      widgets: ['response_time', 'error_rate', 'throughput', 'cache_hit_rate'],
      refreshInterval: 60000,
      permissions: ['admin', 'developer']
    });

    // Business Metrics Dashboard
    this.dashboards.set('business_metrics', {
      id: 'business_metrics',
      name: 'Business Metrics',
      description: 'Revenue, user growth, and engagement metrics',
      category: 'business',
      widgets: ['revenue_chart', 'user_growth', 'engagement_rate', 'conversion_funnel'],
      refreshInterval: 300000,
      permissions: ['admin', 'owner']
    });

    // Security Dashboard
    this.dashboards.set('security_monitoring', {
      id: 'security_monitoring',
      name: 'Security Monitoring',
      description: 'Security events, threats, and compliance status',
      category: 'security',
      widgets: ['security_events', 'threat_map', 'failed_logins', 'compliance_status'],
      refreshInterval: 30000,
      permissions: ['admin', 'security']
    });

    // User Analytics Dashboard
    this.dashboards.set('user_analytics', {
      id: 'user_analytics',
      name: 'User Analytics',
      description: 'User behavior, demographics, and engagement patterns',
      category: 'analytics',
      widgets: ['active_users', 'user_demographics', 'session_duration', 'feature_usage'],
      refreshInterval: 300000,
      permissions: ['admin', 'analyst']
    });

    // DevOps Dashboard
    this.dashboards.set('devops_monitoring', {
      id: 'devops_monitoring',
      name: 'DevOps Monitoring',
      description: 'Deployment status, CI/CD pipelines, and infrastructure metrics',
      category: 'devops',
      widgets: ['deployment_status', 'pipeline_status', 'infrastructure_health', 'auto_scaling'],
      refreshInterval: 60000,
      permissions: ['admin', 'devops']
    });
  }

  // Initialize dashboard widgets
  initializeWidgets() {
    // System widgets
    this.widgets.set('cpu_usage', {
      id: 'cpu_usage',
      name: 'CPU Usage',
      type: 'gauge',
      dataSource: 'performance_monitor',
      config: {
        min: 0,
        max: 100,
        unit: '%',
        thresholds: { warning: 70, critical: 90 }
      }
    });

    this.widgets.set('memory_usage', {
      id: 'memory_usage',
      name: 'Memory Usage',
      type: 'gauge',
      dataSource: 'performance_monitor',
      config: {
        min: 0,
        max: 100,
        unit: '%',
        thresholds: { warning: 80, critical: 95 }
      }
    });

    this.widgets.set('disk_usage', {
      id: 'disk_usage',
      name: 'Disk Usage',
      type: 'gauge',
      dataSource: 'performance_monitor',
      config: {
        min: 0,
        max: 100,
        unit: '%',
        thresholds: { warning: 85, critical: 95 }
      }
    });

    this.widgets.set('network_io', {
      id: 'network_io',
      name: 'Network I/O',
      type: 'line_chart',
      dataSource: 'performance_monitor',
      config: {
        timeRange: '1h',
        metrics: ['bytes_in', 'bytes_out'],
        unit: 'MB/s'
      }
    });

    // Application widgets
    this.widgets.set('response_time', {
      id: 'response_time',
      name: 'Response Time',
      type: 'line_chart',
      dataSource: 'performance_monitor',
      config: {
        timeRange: '1h',
        unit: 'ms',
        thresholds: { warning: 1000, critical: 2000 }
      }
    });

    this.widgets.set('error_rate', {
      id: 'error_rate',
      name: 'Error Rate',
      type: 'line_chart',
      dataSource: 'performance_monitor',
      config: {
        timeRange: '1h',
        unit: '%',
        thresholds: { warning: 5, critical: 10 }
      }
    });

    this.widgets.set('throughput', {
      id: 'throughput',
      name: 'Request Throughput',
      type: 'line_chart',
      dataSource: 'performance_monitor',
      config: {
        timeRange: '1h',
        unit: 'requests/min'
      }
    });

    this.widgets.set('cache_hit_rate', {
      id: 'cache_hit_rate',
      name: 'Cache Hit Rate',
      type: 'line_chart',
      dataSource: 'performance_monitor',
      config: {
        timeRange: '1h',
        unit: '%',
        thresholds: { warning: 80, critical: 70 }
      }
    });

    // Business widgets
    this.widgets.set('revenue_chart', {
      id: 'revenue_chart',
      name: 'Revenue Trend',
      type: 'area_chart',
      dataSource: 'business_intelligence',
      config: {
        timeRange: '30d',
        unit: '$',
        showGrowth: true
      }
    });

    this.widgets.set('user_growth', {
      id: 'user_growth',
      name: 'User Growth',
      type: 'line_chart',
      dataSource: 'business_intelligence',
      config: {
        timeRange: '30d',
        unit: 'users',
        showProjection: true
      }
    });

    this.widgets.set('engagement_rate', {
      id: 'engagement_rate',
      name: 'Engagement Rate',
      type: 'bar_chart',
      dataSource: 'business_intelligence',
      config: {
        timeRange: '7d',
        unit: '%'
      }
    });

    this.widgets.set('conversion_funnel', {
      id: 'conversion_funnel',
      name: 'Conversion Funnel',
      type: 'funnel_chart',
      dataSource: 'business_intelligence',
      config: {
        stages: ['visitors', 'signups', 'trials', 'paid_users'],
        showPercentages: true
      }
    });

    // Security widgets
    this.widgets.set('security_events', {
      id: 'security_events',
      name: 'Security Events',
      type: 'table',
      dataSource: 'security_monitor',
      config: {
        columns: ['timestamp', 'event_type', 'severity', 'source_ip'],
        limit: 10,
        autoRefresh: true
      }
    });

    this.widgets.set('threat_map', {
      id: 'threat_map',
      name: 'Threat Map',
      type: 'map',
      dataSource: 'security_monitor',
      config: {
        showBlockedIPs: true,
        showAttackVectors: true,
        timeRange: '24h'
      }
    });

    this.widgets.set('failed_logins', {
      id: 'failed_logins',
      name: 'Failed Login Attempts',
      type: 'line_chart',
      dataSource: 'security_monitor',
      config: {
        timeRange: '24h',
        unit: 'attempts',
        showGeoData: true
      }
    });

    this.widgets.set('compliance_status', {
      id: 'compliance_status',
      name: 'Compliance Status',
      type: 'status_list',
      dataSource: 'security_monitor',
      config: {
        standards: ['GDPR', 'CCPA', 'SOC2', 'ISO27001'],
        showLastAudit: true
      }
    });

    // User analytics widgets
    this.widgets.set('active_users', {
      id: 'active_users',
      name: 'Active Users',
      type: 'metric_card',
      dataSource: 'analytics_engine',
      config: {
        timeRanges: ['1h', '24h', '7d', '30d'],
        showComparison: true
      }
    });

    this.widgets.set('user_demographics', {
      id: 'user_demographics',
      name: 'User Demographics',
      type: 'pie_chart',
      dataSource: 'analytics_engine',
      config: {
        dimensions: ['country', 'age_group', 'device_type'],
        showPercentages: true
      }
    });

    this.widgets.set('session_duration', {
      id: 'session_duration',
      name: 'Session Duration',
      type: 'histogram',
      dataSource: 'analytics_engine',
      config: {
        timeRange: '7d',
        unit: 'minutes',
        buckets: 10
      }
    });

    this.widgets.set('feature_usage', {
      id: 'feature_usage',
      name: 'Feature Usage',
      type: 'bar_chart',
      dataSource: 'analytics_engine',
      config: {
        features: ['posts', 'comments', 'messages', 'communities', 'analytics'],
        timeRange: '30d',
        showGrowth: true
      }
    });

    // DevOps widgets
    this.widgets.set('deployment_status', {
      id: 'deployment_status',
      name: 'Deployment Status',
      type: 'status_grid',
      dataSource: 'deployment_system',
      config: {
        environments: ['development', 'staging', 'production'],
        showVersion: true,
        showUptime: true
      }
    });

    this.widgets.set('pipeline_status', {
      id: 'pipeline_status',
      name: 'CI/CD Pipeline Status',
      type: 'pipeline_view',
      dataSource: 'deployment_system',
      config: {
        showStages: true,
        showDuration: true,
        showLastRun: true
      }
    });

    this.widgets.set('infrastructure_health', {
      id: 'infrastructure_health',
      name: 'Infrastructure Health',
      type: 'health_grid',
      dataSource: 'deployment_system',
      config: {
        components: ['database', 'cache', 'load_balancer', 'cdn'],
        showMetrics: true
      }
    });

    this.widgets.set('auto_scaling', {
      id: 'auto_scaling',
      name: 'Auto Scaling Status',
      type: 'scaling_chart',
      dataSource: 'deployment_system',
      config: {
        showCurrentReplicas: true,
        showScalingEvents: true,
        timeRange: '24h'
      }
    });
  }

  // Start real-time dashboard updates
  startRealTimeUpdates() {
    // Update dashboards every 30 seconds
    setInterval(() => {
      this.updateDashboards();
    }, 30000);

    // Check for alerts every minute
    setInterval(() => {
      this.checkAlerts();
    }, 60000);

    console.log('Monitoring dashboard real-time updates started');
  }

  // Get dashboard data
  async getDashboard(dashboardId, userRole = 'admin') {
    const dashboard = this.dashboards.get(dashboardId);

    if (!dashboard) {
      throw new Error(`Dashboard ${dashboardId} not found`);
    }

    // Check permissions
    if (!dashboard.permissions.includes(userRole)) {
      throw new Error('Access denied to this dashboard');
    }

    // Get widget data
    const widgets = [];
    for (const widgetId of dashboard.widgets) {
      const widget = this.widgets.get(widgetId);
      if (widget) {
        const data = await this.getWidgetData(widget);
        widgets.push({
          ...widget,
          data: data
        });
      }
    }

    return {
      ...dashboard,
      widgets: widgets,
      lastUpdated: new Date().toISOString()
    };
  }

  // Get widget data
  async getWidgetData(widget) {
    try {
      const system = this.systems[widget.dataSource];

      if (!system) {
        return { error: `Data source ${widget.dataSource} not available` };
      }

      // Get data based on widget configuration
      switch (widget.id) {
        case 'cpu_usage':
          return await system.getCurrentMetrics().cpu_usage || 0;
        case 'memory_usage':
          return await system.getCurrentMetrics().memory_usage || 0;
        case 'disk_usage':
          return await system.getCurrentMetrics().disk_usage || 0;
        case 'response_time':
          return await system.getCurrentMetrics().response_time || 0;
        case 'error_rate':
          return await system.getCurrentMetrics().error_rate || 0;
        case 'throughput':
          return await system.getCurrentMetrics().throughput || 0;
        case 'cache_hit_rate':
          return await system.getCurrentMetrics().cache_hit_rate || 0;
        case 'revenue_chart':
          return await system.getRevenueAnalytics('7d');
        case 'user_growth':
          return await system.getUserGrowthAnalytics('7d');
        case 'security_events':
          return await system.getRecentSecurityEvents(10);
        case 'active_users':
          return await system.getPlatformAnalytics('1h');
        default:
          return { message: 'Widget data not implemented' };
      }
    } catch (err) {
      console.error(`Failed to get data for widget ${widget.id}:`, err);
      return { error: 'Failed to load widget data' };
    }
  }

  // Update all dashboards
  async updateDashboards() {
    for (const [dashboardId, dashboard] of this.dashboards.entries()) {
      try {
        // Cache dashboard data
        const dashboardData = await this.getDashboard(dashboardId);
        cacheManager.contentCache.setContent(
          `dashboard:${dashboardId}`,
          dashboardData,
          'application/json'
        );
      } catch (err) {
        console.error(`Failed to update dashboard ${dashboardId}:`, err);
      }
    }
  }

  // Check for alerts
  async checkAlerts() {
    const alerts = [];

    // Check system alerts
    const systemMetrics = await this.systems.performance_monitor?.getCurrentMetrics();
    if (systemMetrics) {
      if (systemMetrics.cpu_usage > 90) {
        alerts.push({
          id: `alert_${Date.now()}_cpu`,
          type: 'system',
          severity: 'critical',
          title: 'High CPU Usage',
          message: `CPU usage is at ${systemMetrics.cpu_usage}%`,
          timestamp: new Date().toISOString()
        });
      }

      if (systemMetrics.memory_usage > 95) {
        alerts.push({
          id: `alert_${Date.now()}_memory`,
          type: 'system',
          severity: 'critical',
          title: 'High Memory Usage',
          message: `Memory usage is at ${systemMetrics.memory_usage}%`,
          timestamp: new Date().toISOString()
        });
      }
    }

    // Check business alerts
    const businessMetrics = await this.systems.business_intelligence?.getBusinessOverview('7d');
    if (businessMetrics) {
      if (businessMetrics.newUsers < 10) { // Arbitrary threshold
        alerts.push({
          id: `alert_${Date.now()}_users`,
          type: 'business',
          severity: 'warning',
          title: 'Low User Growth',
          message: `Only ${businessMetrics.newUsers} new users this week`,
          timestamp: new Date().toISOString()
        });
      }
    }

    // Store alerts
    for (const alert of alerts) {
      if (!this.alerts.has(alert.type)) {
        this.alerts.set(alert.type, []);
      }
      this.alerts.get(alert.type).push(alert);
    }

    // Keep only last 100 alerts per type
    for (const [type, typeAlerts] of this.alerts.entries()) {
      if (typeAlerts.length > 100) {
        this.alerts.set(type, typeAlerts.slice(-100));
      }
    }

    return alerts;
  }

  // Get alerts
  getAlerts(type = null, limit = 50) {
    if (type) {
      return this.alerts.get(type)?.slice(-limit) || [];
    }

    const allAlerts = [];
    for (const alerts of this.alerts.values()) {
      allAlerts.push(...alerts);
    }

    return allAlerts
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      .slice(0, limit);
  }

  // Create custom dashboard
  async createCustomDashboard(config) {
    const dashboardId = `custom_${Date.now()}`;

    const dashboard = {
      id: dashboardId,
      name: config.name,
      description: config.description,
      category: 'custom',
      widgets: config.widgets || [],
      refreshInterval: config.refreshInterval || 60000,
      permissions: config.permissions || ['admin'],
      createdBy: config.createdBy,
      createdAt: new Date().toISOString()
    };

    this.dashboards.set(dashboardId, dashboard);

    return dashboardId;
  }

  // Update dashboard configuration
  async updateDashboard(dashboardId, updates) {
    const dashboard = this.dashboards.get(dashboardId);

    if (!dashboard) {
      throw new Error(`Dashboard ${dashboardId} not found`);
    }

    // Update dashboard properties
    Object.assign(dashboard, updates);
    dashboard.updatedAt = new Date().toISOString();

    return dashboard;
  }

  // Delete custom dashboard
  async deleteDashboard(dashboardId) {
    const dashboard = this.dashboards.get(dashboardId);

    if (!dashboard) {
      throw new Error(`Dashboard ${dashboardId} not found`);
    }

    if (dashboard.category !== 'custom') {
      throw new Error('Cannot delete system dashboards');
    }

    this.dashboards.delete(dashboardId);

    // Remove from cache
    cacheManager.contentCache.delete(`dashboard:${dashboardId}`);

    return true;
  }

  // Add widget to dashboard
  async addWidgetToDashboard(dashboardId, widgetId, position = null) {
    const dashboard = this.dashboards.get(dashboardId);
    const widget = this.widgets.get(widgetId);

    if (!dashboard) {
      throw new Error(`Dashboard ${dashboardId} not found`);
    }

    if (!widget) {
      throw new Error(`Widget ${widgetId} not found`);
    }

    if (!dashboard.widgets.includes(widgetId)) {
      dashboard.widgets.push(widgetId);
    }

    return dashboard;
  }

  // Remove widget from dashboard
  async removeWidgetFromDashboard(dashboardId, widgetId) {
    const dashboard = this.dashboards.get(dashboardId);

    if (!dashboard) {
      throw new Error(`Dashboard ${dashboardId} not found`);
    }

    const index = dashboard.widgets.indexOf(widgetId);
    if (index !== -1) {
      dashboard.widgets.splice(index, 1);
    }

    return dashboard;
  }

  // Get dashboard list
  getDashboardList(userRole = 'admin') {
    const dashboards = [];

    for (const [id, dashboard] of this.dashboards.entries()) {
      if (dashboard.permissions.includes(userRole)) {
        dashboards.push({
          id: dashboard.id,
          name: dashboard.name,
          description: dashboard.description,
          category: dashboard.category,
          widgetCount: dashboard.widgets.length,
          lastUpdated: dashboard.updatedAt || dashboard.createdAt
        });
      }
    }

    return dashboards;
  }

  // Export dashboard configuration
  exportDashboard(dashboardId) {
    const dashboard = this.dashboards.get(dashboardId);

    if (!dashboard) {
      throw new Error(`Dashboard ${dashboardId} not found`);
    }

    const exportData = {
      ...dashboard,
      widgets: dashboard.widgets.map(widgetId => {
        const widget = this.widgets.get(widgetId);
        return widget ? { id: widget.id, name: widget.name, type: widget.type } : null;
      }).filter(Boolean)
    };

    return exportData;
  }

  // Import dashboard configuration
  async importDashboard(config) {
    const dashboardId = config.id || `imported_${Date.now()}`;

    const dashboard = {
      ...config,
      id: dashboardId,
      category: 'imported',
      importedAt: new Date().toISOString()
    };

    this.dashboards.set(dashboardId, dashboard);

    return dashboardId;
  }

  // Get dashboard statistics
  getDashboardStats() {
    const stats = {
      totalDashboards: this.dashboards.size,
      totalWidgets: this.widgets.size,
      totalAlerts: 0,
      dashboardsByCategory: {},
      widgetsByType: {}
    };

    // Count alerts
    for (const alerts of this.alerts.values()) {
      stats.totalAlerts += alerts.length;
    }

    // Count dashboards by category
    for (const dashboard of this.dashboards.values()) {
      stats.dashboardsByCategory[dashboard.category] =
        (stats.dashboardsByCategory[dashboard.category] || 0) + 1;
    }

    // Count widgets by type
    for (const widget of this.widgets.values()) {
      stats.widgetsByType[widget.type] =
        (stats.widgetsByType[widget.type] || 0) + 1;
    }

    return stats;
  }

  // Generate dashboard report
  async generateDashboardReport(dashboardId, timeRange = '24h', format = 'json') {
    const dashboard = await this.getDashboard(dashboardId);

    const report = {
      dashboardId,
      dashboardName: dashboard.name,
      timeRange,
      generatedAt: new Date().toISOString(),
      widgets: dashboard.widgets.map(widget => ({
        id: widget.id,
        name: widget.name,
        type: widget.type,
        data: widget.data
      })),
      summary: {
        totalWidgets: dashboard.widgets.length,
        dataPoints: dashboard.widgets.reduce((sum, widget) => {
          return sum + (widget.data?.length || 1);
        }, 0),
        lastUpdated: dashboard.lastUpdated
      }
    };

    switch (format) {
      case 'csv':
        return this.convertReportToCSV(report);
      case 'pdf':
        return this.convertReportToPDF(report);
      case 'json':
      default:
        return report;
    }
  }

  // Convert report to CSV
  convertReportToCSV(report) {
    let csv = 'Widget,Type,Data Points\n';

    for (const widget of report.widgets) {
      csv += `${widget.name},${widget.type},${widget.data?.length || 1}\n`;
    }

    return csv;
  }

  // Convert report to PDF (placeholder)
  convertReportToPDF(report) {
    return {
      error: 'PDF generation not implemented',
      data: report
    };
  }

  // Set up dashboard sharing
  async setupDashboardSharing(dashboardId, shareConfig) {
    const dashboard = this.dashboards.get(dashboardId);

    if (!dashboard) {
      throw new Error(`Dashboard ${dashboardId} not found`);
    }

    dashboard.sharing = {
      enabled: shareConfig.enabled,
      publicUrl: shareConfig.public ? `/shared/dashboard/${dashboardId}` : null,
      password: shareConfig.password,
      expiresAt: shareConfig.expiresAt,
      accessCount: 0,
      lastAccessed: null
    };

    return dashboard.sharing;
  }

  // Get shared dashboard
  async getSharedDashboard(dashboardId, password = null) {
    const dashboard = this.dashboards.get(dashboardId);

    if (!dashboard || !dashboard.sharing?.enabled) {
      throw new Error('Dashboard not found or not shared');
    }

    if (dashboard.sharing.password && dashboard.sharing.password !== password) {
      throw new Error('Invalid password');
    }

    if (dashboard.sharing.expiresAt && new Date() > new Date(dashboard.sharing.expiresAt)) {
      throw new Error('Dashboard sharing has expired');
    }

    // Update access stats
    dashboard.sharing.accessCount++;
    dashboard.sharing.lastAccessed = new Date().toISOString();

    return await this.getDashboard(dashboardId, 'viewer');
  }

  // Clean up old data
  async cleanupOldData(daysOld = 30) {
    const cutoffDate = new Date(Date.now() - (daysOld * 24 * 60 * 60 * 1000));

    // Clean up old alerts
    for (const [type, alerts] of this.alerts.entries()) {
      const filteredAlerts = alerts.filter(alert =>
        new Date(alert.timestamp) > cutoffDate
      );

      if (filteredAlerts.length === 0) {
        this.alerts.delete(type);
      } else {
        this.alerts.set(type, filteredAlerts);
      }
    }

    console.log('Old monitoring dashboard data cleaned up');
  }
}

module.exports = MonitoringDashboard;
