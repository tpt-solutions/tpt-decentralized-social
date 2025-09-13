const { db } = require('../config/database');
const { cacheManager } = require('../cache');
const { ErrorFactory, ValidationError, NotFoundError } = require('../utils/errors');

class Payment {
  constructor(data = {}) {
    this.id = data.id || null;
    this.userId = data.user_id || data.userId || '';
    this.subscriptionId = data.subscription_id || data.subscriptionId || null;
    this.amount = data.amount || 0;
    this.currency = data.currency || 'USD';
    this.status = data.status || 'pending'; // pending, processing, completed, failed, refunded, cancelled
    this.paymentMethod = data.payment_method || data.paymentMethod || '';
    this.paymentProvider = data.payment_provider || data.paymentProvider || '';
    this.providerPaymentId = data.provider_payment_id || data.providerPaymentId || '';
    this.description = data.description || '';
    this.metadata = data.metadata || {};
    this.failureReason = data.failure_reason || data.failureReason || null;
    this.refundAmount = data.refund_amount || data.refundAmount || 0;
    this.refundReason = data.refund_reason || data.refundReason || null;
    this.processedAt = data.processed_at || data.processedAt || null;
    this.createdAt = data.created_at || data.createdAt || new Date().toISOString();
    this.updatedAt = data.updated_at || data.updatedAt || new Date().toISOString();
  }

  // Static methods for data retrieval
  static async findById(id) {
    const cacheKey = `payment:${id}`;
    const cached = cacheManager.analyticsCache.get(cacheKey);

    if (cached) return new Payment(cached);

    const query = 'SELECT * FROM payments WHERE id = $1';
    const result = await db.query(query, [id]);

    if (result.rows.length === 0) {
      throw ErrorFactory.notFound('Payment', id);
    }

    const payment = new Payment(result.rows[0]);
    cacheManager.analyticsCache.set(cacheKey, payment, 300000); // 5 minutes

    return payment;
  }

  static async findByUserId(userId, options = {}) {
    const { limit = 50, offset = 0, status } = options;

    let query = 'SELECT * FROM payments WHERE user_id = $1';
    const params = [userId];
    let paramIndex = 2;

    if (status) {
      query += ` AND status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    query += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(limit, offset);

    const result = await db.query(query, params);
    return result.rows.map(row => new Payment(row));
  }

  static async findBySubscriptionId(subscriptionId, options = {}) {
    const { limit = 50, offset = 0 } = options;

    const query = `
      SELECT * FROM payments
      WHERE subscription_id = $1
      ORDER BY created_at DESC
      LIMIT $2 OFFSET $3
    `;

    const result = await db.query(query, [subscriptionId, limit, offset]);
    return result.rows.map(row => new Payment(row));
  }

  static async findByProviderPaymentId(providerPaymentId) {
    const query = 'SELECT * FROM payments WHERE provider_payment_id = $1';
    const result = await db.query(query, [providerPaymentId]);

    if (result.rows.length === 0) {
      return null;
    }

    return new Payment(result.rows[0]);
  }

  static async findAll(options = {}) {
    const { status, paymentProvider, limit = 50, offset = 0 } = options;

    let query = 'SELECT * FROM payments WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (status) {
      query += ` AND status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (paymentProvider) {
      query += ` AND payment_provider = $${paramIndex}`;
      params.push(paymentProvider);
      paramIndex++;
    }

    query += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(limit, offset);

    const result = await db.query(query, params);
    return result.rows.map(row => new Payment(row));
  }

  static async count(options = {}) {
    const { status, userId, paymentProvider } = options;

    let query = 'SELECT COUNT(*) as count FROM payments WHERE 1=1';
    const params = [];
    let paramIndex = 1;

    if (status) {
      query += ` AND status = $${paramIndex}`;
      params.push(status);
      paramIndex++;
    }

    if (userId) {
      query += ` AND user_id = $${paramIndex}`;
      params.push(userId);
      paramIndex++;
    }

    if (paymentProvider) {
      query += ` AND payment_provider = $${paramIndex}`;
      params.push(paymentProvider);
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
      INSERT INTO payments (
        user_id, subscription_id, amount, currency, status, payment_method,
        payment_provider, provider_payment_id, description, metadata,
        created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      RETURNING *
    `;

    const values = [
      this.userId,
      this.subscriptionId,
      this.amount,
      this.currency,
      this.status,
      this.paymentMethod,
      this.paymentProvider,
      this.providerPaymentId,
      this.description,
      JSON.stringify(this.metadata),
      this.createdAt,
      this.updatedAt
    ];

    const result = await db.query(query, values);
    const savedPayment = new Payment(result.rows[0]);

    // Clear related caches
    this.clearCaches();

    return savedPayment;
  }

  async update(updates = {}) {
    if (!this.id) {
      throw new Error('Cannot update payment without ID');
    }

    // Apply updates to instance
    Object.assign(this, updates);
    this.updatedAt = new Date().toISOString();

    // Set processed timestamp if status changed to completed
    if (updates.status === 'completed' && !this.processedAt) {
      this.processedAt = new Date().toISOString();
    }

    // Validate updated data
    this.validate();

    const query = `
      UPDATE payments SET
        status = $1, provider_payment_id = $2, failure_reason = $3,
        refund_amount = $4, refund_reason = $5, processed_at = $6,
        metadata = $7, updated_at = $8
      WHERE id = $9
      RETURNING *
    `;

    const values = [
      this.status,
      this.providerPaymentId,
      this.failureReason,
      this.refundAmount,
      this.refundReason,
      this.processedAt,
      JSON.stringify(this.metadata),
      this.updatedAt,
      this.id
    ];

    const result = await db.query(query, values);
    const updatedPayment = new Payment(result.rows[0]);

    // Clear caches
    this.clearCaches();

    return updatedPayment;
  }

  async markCompleted(providerPaymentId = null) {
    const updates = { status: 'completed' };

    if (providerPaymentId) {
      updates.providerPaymentId = providerPaymentId;
    }

    return this.update(updates);
  }

  async markFailed(reason = '') {
    return this.update({
      status: 'failed',
      failureReason: reason
    });
  }

  async processRefund(amount, reason = '') {
    if (this.status !== 'completed') {
      throw new ValidationError('Only completed payments can be refunded');
    }

    if (amount > this.amount - this.refundAmount) {
      throw new ValidationError('Refund amount exceeds available balance');
    }

    this.refundAmount += amount;
    this.refundReason = reason;

    // Mark as fully refunded if entire amount is refunded
    if (this.refundAmount >= this.amount) {
      this.status = 'refunded';
    }

    return this.update({
      refundAmount: this.refundAmount,
      refundReason: this.refundReason,
      status: this.status
    });
  }

  // Status checks
  isPending() {
    return this.status === 'pending';
  }

  isProcessing() {
    return this.status === 'processing';
  }

  isCompleted() {
    return this.status === 'completed';
  }

  isFailed() {
    return this.status === 'failed';
  }

  isRefunded() {
    return this.status === 'refunded';
  }

  isCancelled() {
    return this.status === 'cancelled';
  }

  // Utility methods
  getRefundableAmount() {
    return Math.max(0, this.amount - this.refundAmount);
  }

  getNetAmount() {
    return this.amount - this.refundAmount;
  }

  // Validation
  validate() {
    if (!this.userId) {
      throw new ValidationError('User ID is required');
    }

    if (this.amount <= 0) {
      throw new ValidationError('Payment amount must be greater than 0');
    }

    if (!this.currency || this.currency.length !== 3) {
      throw new ValidationError('Currency must be a valid 3-letter code');
    }

    // Validate status
    const validStatuses = ['pending', 'processing', 'completed', 'failed', 'refunded', 'cancelled'];
    if (!validStatuses.includes(this.status)) {
      throw new ValidationError(`Invalid status. Must be one of: ${validStatuses.join(', ')}`);
    }

    // Validate refund amount
    if (this.refundAmount < 0 || this.refundAmount > this.amount) {
      throw new ValidationError('Invalid refund amount');
    }
  }

  // Utility methods
  toJSON() {
    return {
      id: this.id,
      userId: this.userId,
      subscriptionId: this.subscriptionId,
      amount: this.amount,
      currency: this.currency,
      status: this.status,
      paymentMethod: this.paymentMethod,
      paymentProvider: this.paymentProvider,
      providerPaymentId: this.providerPaymentId,
      description: this.description,
      metadata: this.metadata,
      failureReason: this.failureReason,
      refundAmount: this.refundAmount,
      refundReason: this.refundReason,
      processedAt: this.processedAt,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt
    };
  }

  toPublicJSON() {
    return {
      id: this.id,
      amount: this.amount,
      currency: this.currency,
      status: this.status,
      paymentMethod: this.paymentMethod,
      description: this.description,
      processedAt: this.processedAt,
      createdAt: this.createdAt
    };
  }

  clearCaches() {
    if (this.id) {
      cacheManager.analyticsCache.delete(`payment:${this.id}`);
    }
    if (this.userId) {
      cacheManager.analyticsCache.delete(`user_payments:${this.userId}`);
    }
    if (this.subscriptionId) {
      cacheManager.analyticsCache.delete(`subscription_payments:${this.subscriptionId}`);
    }
  }

  // Static utility methods
  static async createPayment(paymentData) {
    const payment = new Payment(paymentData);
    return await payment.save();
  }

  static async getPaymentStats(timeRange = '30d') {
    const query = `
      SELECT
        COUNT(*) as total_payments,
        COUNT(CASE WHEN status = 'completed' THEN 1 END) as successful_payments,
        COUNT(CASE WHEN status = 'failed' THEN 1 END) as failed_payments,
        SUM(CASE WHEN status = 'completed' THEN amount ELSE 0 END) as total_revenue,
        AVG(CASE WHEN status = 'completed' THEN amount ELSE NULL END) as avg_payment_amount,
        COUNT(DISTINCT user_id) as unique_paying_users
      FROM payments
      WHERE created_at >= NOW() - INTERVAL '${timeRange}'
    `;

    const result = await db.query(query);
    const data = result.rows[0];

    const successRate = data.total_payments > 0 ?
      (data.successful_payments / data.total_payments) * 100 : 0;

    return {
      totalPayments: parseInt(data.total_payments) || 0,
      successfulPayments: parseInt(data.successful_payments) || 0,
      failedPayments: parseInt(data.failed_payments) || 0,
      totalRevenue: parseFloat(data.total_revenue) || 0,
      averagePaymentAmount: parseFloat(data.avg_payment_amount) || 0,
      uniquePayingUsers: parseInt(data.unique_paying_users) || 0,
      successRate: Math.round(successRate * 100) / 100
    };
  }

  static async getRevenueByProvider(timeRange = '30d') {
    const query = `
      SELECT
        payment_provider,
        COUNT(*) as payment_count,
        SUM(amount) as total_amount,
        AVG(amount) as avg_amount
      FROM payments
      WHERE status = 'completed' AND created_at >= NOW() - INTERVAL '${timeRange}'
      GROUP BY payment_provider
      ORDER BY total_amount DESC
    `;

    const result = await db.query(query);
    return result.rows;
  }

  static async getFailedPayments(timeRange = '7d', limit = 50) {
    const query = `
      SELECT * FROM payments
      WHERE status = 'failed'
        AND created_at >= NOW() - INTERVAL '${timeRange}'
      ORDER BY created_at DESC
      LIMIT $1
    `;

    const result = await db.query(query, [limit]);
    return result.rows.map(row => new Payment(row));
  }

  static async getPendingPayments(limit = 100) {
    const query = `
      SELECT * FROM payments
      WHERE status IN ('pending', 'processing')
        AND created_at < NOW() - INTERVAL '1 hour' -- Older than 1 hour
      ORDER BY created_at ASC
      LIMIT $1
    `;

    const result = await db.query(query, [limit]);
    return result.rows.map(row => new Payment(row));
  }

  static async processRefunds() {
    // Find payments that need refund processing
    const query = `
      SELECT * FROM payments
      WHERE status = 'refunded'
        AND refund_amount > 0
        AND (metadata->>'refund_processed' IS NULL OR metadata->>'refund_processed' = 'false')
      LIMIT 10
    `;

    const result = await db.query(query);
    const pendingRefunds = result.rows.map(row => new Payment(row));

    const results = [];
    for (const payment of pendingRefunds) {
      try {
        // Process refund through payment provider
        await this.processPaymentRefund(payment);

        // Mark as processed
        payment.metadata = { ...payment.metadata, refund_processed: true };
        await payment.update({ metadata: payment.metadata });

        results.push({ id: payment.id, status: 'processed' });
      } catch (error) {
        console.error(`Failed to process refund for payment ${payment.id}:`, error);
        results.push({ id: payment.id, status: 'failed', error: error.message });
      }
    }

    return results;
  }

  static async processPaymentRefund(payment) {
    // Implementation would integrate with payment provider
    console.log(`Processing refund of ${payment.refundAmount} for payment ${payment.id} via ${payment.paymentProvider}`);
  }

  static async getMonthlyRevenue(year = null, month = null) {
    // Default to current month if not specified
    const targetDate = year && month ?
      new Date(year, month - 1, 1) :
      new Date();

    const yearNum = targetDate.getFullYear();
    const monthNum = targetDate.getMonth() + 1;

    const query = `
      SELECT
        DATE_TRUNC('day', created_at) as date,
        COUNT(*) as daily_payments,
        SUM(amount) as daily_revenue
      FROM payments
      WHERE status = 'completed'
        AND EXTRACT(YEAR FROM created_at) = $1
        AND EXTRACT(MONTH FROM created_at) = $2
      GROUP BY DATE_TRUNC('day', created_at)
      ORDER BY date ASC
    `;

    const result = await db.query(query, [yearNum, monthNum]);
    return result.rows;
  }

  static async getTopPayingUsers(limit = 10, timeRange = '30d') {
    const query = `
      SELECT
        u.username,
        COUNT(p.id) as payment_count,
        SUM(p.amount) as total_spent,
        AVG(p.amount) as avg_payment,
        MAX(p.created_at) as last_payment
      FROM payments p
      JOIN users u ON p.user_id = u.id
      WHERE p.status = 'completed' AND p.created_at >= NOW() - INTERVAL '${timeRange}'
      GROUP BY p.user_id, u.username
      ORDER BY total_spent DESC
      LIMIT $1
    `;

    const result = await db.query(query, [limit]);
    return result.rows;
  }

  // Relationship methods
  async getUser() {
    const User = require('./User');
    return await User.findById(this.userId);
  }

  async getSubscription() {
    if (!this.subscriptionId) return null;

    const Subscription = require('./Subscription');
    return await Subscription.findById(this.subscriptionId);
  }

  // Business logic methods with relationships
  async processPayment() {
    // This would integrate with payment providers
    // For now, simulate processing
    if (this.status === 'pending') {
      this.status = 'processing';
      await this.update({ status: this.status });

      // Simulate successful payment
      setTimeout(async () => {
        await this.markCompleted();
      }, 1000);
    }

    return this;
  }

  async issueRefund(reason = '', amount = null) {
    const refundAmount = amount || this.amount;

    if (refundAmount > this.getRefundableAmount()) {
      throw new ValidationError('Refund amount exceeds available balance');
    }

    // Process refund through payment provider
    const refundResult = await this.processRefundThroughProvider(refundAmount, reason);

    if (refundResult.success) {
      await this.processRefund(refundAmount, reason);
      return { success: true, refundId: refundResult.refundId };
    } else {
      throw new Error(`Refund failed: ${refundResult.error}`);
    }
  }

  async processRefundThroughProvider(amount, reason) {
    // This would integrate with payment provider's refund API
    // For now, simulate successful refund
    return {
      success: true,
      refundId: `refund_${Date.now()}`,
      amount: amount,
      reason: reason
    };
  }

  // Data sanitization methods
  sanitize() {
    // Sanitize amount
    if (typeof this.amount !== 'number' || this.amount < 0) {
      this.amount = 0;
    }

    // Sanitize currency
    if (this.currency) {
      this.currency = this.currency.toUpperCase();
    }

    // Sanitize status
    const validStatuses = ['pending', 'processing', 'completed', 'failed', 'refunded', 'cancelled'];
    if (!validStatuses.includes(this.status)) {
      this.status = 'pending'; // Default
    }

    // Sanitize payment method (remove sensitive data)
    if (this.paymentMethod) {
      // Mask sensitive payment method details
      this.paymentMethod = this.maskPaymentMethod(this.paymentMethod);
    }

    return this;
  }

  maskPaymentMethod(paymentMethod) {
    // Mask credit card numbers, bank account numbers, etc.
    if (paymentMethod.includes('****')) {
      return paymentMethod; // Already masked
    }

    // Simple masking for demo - in production use proper masking logic
    if (paymentMethod.length > 4) {
      return '*'.repeat(paymentMethod.length - 4) + paymentMethod.slice(-4);
    }

    return paymentMethod;
  }

  // Enhanced validation with sanitization
  validateWithSanitization() {
    // Sanitize first
    this.sanitize();

    // Then validate
    this.validate();

    return this;
  }

  // Advanced analytics methods
  async getPaymentTimeline() {
    // Get payment history for this user/subscription
    const query = `
      SELECT
        created_at as date,
        amount,
        status,
        payment_method
      FROM payments
      WHERE user_id = $1
        AND (subscription_id = $2 OR $2 IS NULL)
      ORDER BY created_at DESC
      LIMIT 20
    `;

    const result = await db.query(query, [this.userId, this.subscriptionId]);
    return result.rows;
  }

  async getFailureAnalysis() {
    if (this.status !== 'failed') {
      return null;
    }

    // Analyze failure patterns
    const query = `
      SELECT
        failure_reason,
        COUNT(*) as count
      FROM payments
      WHERE user_id = $1
        AND status = 'failed'
        AND created_at >= NOW() - INTERVAL '90 days'
      GROUP BY failure_reason
      ORDER BY count DESC
    `;

    const result = await db.query(query, [this.userId]);
    return result.rows;
  }

  // Compliance and audit methods
  async getAuditTrail() {
    const query = `
      SELECT * FROM payment_audit_log
      WHERE payment_id = $1
      ORDER BY created_at DESC
    `;

    const result = await db.query(query, [this.id]);
    return result.rows;
  }

  async recordAuditEvent(action, details = {}) {
    const auditData = {
      paymentId: this.id,
      userId: this.userId,
      action: action,
      details: JSON.stringify(details),
      timestamp: new Date().toISOString(),
      ipAddress: details.ipAddress,
      userAgent: details.userAgent
    };

    const query = `
      INSERT INTO payment_audit_log (
        payment_id, user_id, action, details, ip_address, user_agent, timestamp
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
    `;

    await db.query(query, [
      auditData.paymentId,
      auditData.userId,
      auditData.action,
      auditData.details,
      auditData.ipAddress,
      auditData.userAgent,
      auditData.timestamp
    ]);
  }

  // Risk assessment methods
  async assessRisk() {
    // Calculate payment risk score
    let riskScore = 0;

    // Check payment amount vs user history
    const userPayments = await this.getUser().then(user => user.getPayments());
    const avgAmount = userPayments.reduce((sum, p) => sum + p.amount, 0) / userPayments.length;

    if (this.amount > avgAmount * 3) {
      riskScore += 20; // Unusual high amount
    }

    // Check payment method consistency
    const uniqueMethods = [...new Set(userPayments.map(p => p.paymentMethod))];
    if (uniqueMethods.length > 3) {
      riskScore += 15; // Multiple payment methods
    }

    // Check recent failures
    const recentFailures = userPayments.filter(p =>
      p.status === 'failed' &&
      new Date(p.createdAt) > new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    );

    if (recentFailures.length > 2) {
      riskScore += 25; // Recent payment failures
    }

    return Math.min(100, riskScore);
  }
}

module.exports = Payment;
