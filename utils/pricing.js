/**
 * Pricing Utilities
 * Provides comprehensive pricing calculations and business logic
 */

/**
 * Pricing tiers configuration
 */
const PRICING_TIERS = {
  FREE: {
    id: 'free',
    name: 'Free',
    price: 0,
    currency: 'USD',
    billingCycle: 'monthly',
    features: ['basic_posts', 'limited_storage', 'community_support'],
    limits: {
      postsPerMonth: 10,
      storageGB: 1,
      apiCallsPerMonth: 1000
    }
  },
  BASIC: {
    id: 'basic',
    name: 'Basic',
    price: 9.99,
    currency: 'USD',
    billingCycle: 'monthly',
    features: ['unlimited_posts', 'storage_10gb', 'email_support', 'api_access'],
    limits: {
      postsPerMonth: -1, // unlimited
      storageGB: 10,
      apiCallsPerMonth: 10000
    }
  },
  PRO: {
    id: 'pro',
    name: 'Professional',
    price: 29.99,
    currency: 'USD',
    billingCycle: 'monthly',
    features: ['unlimited_posts', 'storage_100gb', 'priority_support', 'advanced_analytics', 'custom_integrations'],
    limits: {
      postsPerMonth: -1,
      storageGB: 100,
      apiCallsPerMonth: 100000
    }
  },
  ENTERPRISE: {
    id: 'enterprise',
    name: 'Enterprise',
    price: 99.99,
    currency: 'USD',
    billingCycle: 'monthly',
    features: ['unlimited_posts', 'unlimited_storage', 'dedicated_support', 'white_label', 'sla_guarantee'],
    limits: {
      postsPerMonth: -1,
      storageGB: -1, // unlimited
      apiCallsPerMonth: -1 // unlimited
    }
  }
};

/**
 * Billing cycle multipliers
 */
const BILLING_MULTIPLIERS = {
  monthly: 1,
  quarterly: 3,
  yearly: 12
};

/**
 * Discount types
 */
const DISCOUNT_TYPES = {
  PERCENTAGE: 'percentage',
  FIXED: 'fixed',
  TRIAL: 'trial'
};

/**
 * Currency exchange rates (simplified - in production use real API)
 */
const EXCHANGE_RATES = {
  USD: 1.0,
  EUR: 0.85,
  GBP: 0.73,
  JPY: 110.0,
  CAD: 1.25,
  AUD: 1.35
};

/**
 * Calculate price for a tier with billing cycle
 * @param {string} tierId - Pricing tier ID
 * @param {string} billingCycle - Billing cycle (monthly, quarterly, yearly)
 * @param {string} currency - Target currency (default: USD)
 * @returns {Object} Price calculation result
 */
function calculateTierPrice(tierId, billingCycle = 'monthly', currency = 'USD') {
  const tier = PRICING_TIERS[tierId.toUpperCase()];
  if (!tier) {
    throw new Error(`Invalid pricing tier: ${tierId}`);
  }

  const multiplier = BILLING_MULTIPLIERS[billingCycle];
  if (!multiplier) {
    throw new Error(`Invalid billing cycle: ${billingCycle}`);
  }

  const basePrice = tier.price * multiplier;
  const exchangeRate = EXCHANGE_RATES[currency] || 1.0;
  const convertedPrice = basePrice * exchangeRate;

  // Calculate savings for longer billing cycles
  let savings = 0;
  if (billingCycle === 'yearly') {
    savings = basePrice * 0.2; // 20% yearly discount
  } else if (billingCycle === 'quarterly') {
    savings = basePrice * 0.1; // 10% quarterly discount
  }

  return {
    tierId: tier.id,
    tierName: tier.name,
    basePrice: tier.price,
    billingCycle,
    multiplier,
    subtotal: basePrice,
    savings,
    total: convertedPrice - savings,
    currency,
    exchangeRate,
    features: tier.features,
    limits: tier.limits
  };
}

/**
 * Apply discount to price
 * @param {number} price - Original price
 * @param {Object} discount - Discount configuration
 * @returns {Object} Discount calculation result
 */
function applyDiscount(price, discount) {
  if (!discount || !price) return { originalPrice: price, discountAmount: 0, finalPrice: price };

  const { type, value, maxDiscount } = discount;
  let discountAmount = 0;

  switch (type) {
    case DISCOUNT_TYPES.PERCENTAGE:
      discountAmount = price * (value / 100);
      break;
    case DISCOUNT_TYPES.FIXED:
      discountAmount = value;
      break;
    case DISCOUNT_TYPES.TRIAL:
      discountAmount = price; // 100% discount for trial
      break;
    default:
      return { originalPrice: price, discountAmount: 0, finalPrice: price };
  }

  // Apply maximum discount limit if specified
  if (maxDiscount && discountAmount > maxDiscount) {
    discountAmount = maxDiscount;
  }

  const finalPrice = Math.max(0, price - discountAmount);

  return {
    originalPrice: price,
    discountAmount,
    discountType: type,
    discountValue: value,
    finalPrice,
    savings: discountAmount
  };
}

/**
 * Calculate prorated amount for plan changes
 * @param {string} currentTierId - Current tier ID
 * @param {string} newTierId - New tier ID
 * @param {string} billingCycle - Billing cycle
 * @param {Date|string} currentPeriodEnd - Current billing period end date
 * @returns {Object} Proration calculation result
 */
function calculateProration(currentTierId, newTierId, billingCycle, currentPeriodEnd) {
  const currentTier = PRICING_TIERS[currentTierId.toUpperCase()];
  const newTier = PRICING_TIERS[newTierId.toUpperCase()];

  if (!currentTier || !newTier) {
    throw new Error('Invalid tier IDs provided');
  }

  const now = new Date();
  const periodEnd = new Date(currentPeriodEnd);
  const totalDays = getBillingCycleDays(billingCycle);
  const remainingDays = Math.max(0, Math.ceil((periodEnd - now) / (1000 * 60 * 60 * 24)));

  const currentDailyRate = currentTier.price / totalDays;
  const newDailyRate = newTier.price / totalDays;

  const currentUnusedAmount = currentDailyRate * remainingDays;
  const newChargeAmount = newDailyRate * remainingDays;
  const prorationAmount = newChargeAmount - currentUnusedAmount;

  return {
    currentTier: currentTierId,
    newTier: newTierId,
    billingCycle,
    totalDays,
    remainingDays,
    currentUnusedAmount,
    newChargeAmount,
    prorationAmount,
    isCredit: prorationAmount < 0
  };
}

/**
 * Get number of days in billing cycle
 * @param {string} billingCycle - Billing cycle
 * @returns {number} Number of days
 */
function getBillingCycleDays(billingCycle) {
  switch (billingCycle) {
    case 'monthly':
      return 30;
    case 'quarterly':
      return 90;
    case 'yearly':
      return 365;
    default:
      return 30;
  }
}

/**
 * Calculate usage-based pricing
 * @param {Object} usage - Usage metrics
 * @param {Object} rates - Pricing rates per unit
 * @returns {Object} Usage calculation result
 */
function calculateUsagePricing(usage, rates) {
  const calculations = {};
  let totalCost = 0;

  for (const [metric, amount] of Object.entries(usage)) {
    const rate = rates[metric];
    if (rate) {
      const cost = amount * rate;
      calculations[metric] = {
        amount,
        rate,
        cost
      };
      totalCost += cost;
    }
  }

  return {
    calculations,
    totalCost,
    currency: 'USD'
  };
}

/**
 * Generate invoice data
 * @param {Object} subscription - Subscription data
 * @param {Object} usage - Usage data (optional)
 * @param {Object} discount - Discount data (optional)
 * @returns {Object} Invoice data
 */
function generateInvoice(subscription, usage = null, discount = null) {
  const tierPrice = calculateTierPrice(subscription.tierId, subscription.billingCycle);

  let subtotal = tierPrice.total;
  let totalDiscount = 0;
  let usageCharges = 0;

  // Calculate usage charges if provided
  if (usage) {
    const usagePricing = calculateUsagePricing(usage, {
      apiCalls: 0.001, // $0.001 per API call
      storageGB: 0.10,  // $0.10 per GB
      bandwidthGB: 0.05 // $0.05 per GB
    });
    usageCharges = usagePricing.totalCost;
    subtotal += usageCharges;
  }

  // Apply discount if provided
  if (discount) {
    const discountResult = applyDiscount(subtotal, discount);
    totalDiscount = discountResult.discountAmount;
    subtotal = discountResult.finalPrice;
  }

  // Calculate tax (simplified - 8.5% for example)
  const taxRate = 0.085;
  const taxAmount = subtotal * taxRate;
  const total = subtotal + taxAmount;

  return {
    invoiceId: generateInvoiceId(),
    subscriptionId: subscription.id,
    userId: subscription.userId,
    billingPeriod: {
      start: subscription.currentPeriodStart,
      end: subscription.currentPeriodEnd
    },
    items: [
      {
        description: `${tierPrice.tierName} Plan (${tierPrice.billingCycle})`,
        amount: tierPrice.total,
        quantity: 1
      },
      ...(usage ? [{
        description: 'Usage Charges',
        amount: usageCharges,
        quantity: 1
      }] : [])
    ],
    subtotal,
    discount: totalDiscount,
    tax: taxAmount,
    taxRate,
    total,
    currency: tierPrice.currency,
    dueDate: subscription.currentPeriodEnd,
    status: 'pending'
  };
}

/**
 * Generate unique invoice ID
 * @returns {string} Invoice ID
 */
function generateInvoiceId() {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substr(2, 5);
  return `INV-${timestamp}-${random}`.toUpperCase();
}

/**
 * Calculate revenue metrics
 * @param {Array} subscriptions - Array of subscription objects
 * @param {string} timeRange - Time range for analysis
 * @returns {Object} Revenue metrics
 */
function calculateRevenueMetrics(subscriptions, timeRange = 'monthly') {
  const now = new Date();
  let startDate;

  switch (timeRange) {
    case 'weekly':
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      break;
    case 'monthly':
      startDate = new Date(now.getFullYear(), now.getMonth(), 1);
      break;
    case 'quarterly':
      const quarterStart = Math.floor(now.getMonth() / 3) * 3;
      startDate = new Date(now.getFullYear(), quarterStart, 1);
      break;
    case 'yearly':
      startDate = new Date(now.getFullYear(), 0, 1);
      break;
    default:
      startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  }

  const filteredSubscriptions = subscriptions.filter(sub =>
    new Date(sub.createdAt) >= startDate && sub.status === 'active'
  );

  const metrics = {
    totalRevenue: 0,
    monthlyRecurringRevenue: 0,
    averageRevenuePerUser: 0,
    churnRate: 0,
    newSubscriptions: 0,
    cancelledSubscriptions: 0,
    revenueByTier: {},
    timeRange
  };

  for (const subscription of filteredSubscriptions) {
    const tier = PRICING_TIERS[subscription.tierId.toUpperCase()];
    if (tier) {
      const revenue = tier.price * BILLING_MULTIPLIERS[subscription.billingCycle];
      metrics.totalRevenue += revenue;
      metrics.monthlyRecurringRevenue += tier.price;

      if (!metrics.revenueByTier[tier.id]) {
        metrics.revenueByTier[tier.id] = 0;
      }
      metrics.revenueByTier[tier.id] += revenue;
    }
  }

  if (filteredSubscriptions.length > 0) {
    metrics.averageRevenuePerUser = metrics.totalRevenue / filteredSubscriptions.length;
  }

  return metrics;
}

/**
 * Validate pricing configuration
 * @param {Object} pricingConfig - Pricing configuration to validate
 * @returns {Object} Validation result
 */
function validatePricingConfig(pricingConfig) {
  const errors = [];
  const warnings = [];

  // Validate required fields
  if (!pricingConfig.id) errors.push('Pricing config must have an id');
  if (!pricingConfig.name) errors.push('Pricing config must have a name');
  if (typeof pricingConfig.price !== 'number') errors.push('Price must be a number');
  if (pricingConfig.price < 0) errors.push('Price cannot be negative');

  // Validate billing cycle
  if (!BILLING_MULTIPLIERS[pricingConfig.billingCycle]) {
    errors.push('Invalid billing cycle');
  }

  // Validate currency
  if (!EXCHANGE_RATES[pricingConfig.currency]) {
    warnings.push(`Currency ${pricingConfig.currency} not in exchange rate table`);
  }

  // Validate limits
  if (pricingConfig.limits) {
    for (const [key, value] of Object.entries(pricingConfig.limits)) {
      if (typeof value !== 'number' && value !== -1) {
        errors.push(`Limit ${key} must be a number or -1 (unlimited)`);
      }
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings
  };
}

/**
 * Get pricing tier by ID
 * @param {string} tierId - Tier ID
 * @returns {Object} Pricing tier configuration
 */
function getPricingTier(tierId) {
  return PRICING_TIERS[tierId.toUpperCase()] || null;
}

/**
 * Get all pricing tiers
 * @returns {Object} All pricing tiers
 */
function getAllPricingTiers() {
  return PRICING_TIERS;
}

/**
 * Check if user can upgrade to a tier
 * @param {string} currentTierId - Current tier ID
 * @param {string} targetTierId - Target tier ID
 * @returns {boolean} True if upgrade is allowed
 */
function canUpgradeTier(currentTierId, targetTierId) {
  const tiers = Object.keys(PRICING_TIERS);
  const currentIndex = tiers.indexOf(currentTierId.toUpperCase());
  const targetIndex = tiers.indexOf(targetTierId.toUpperCase());

  return targetIndex > currentIndex;
}

/**
 * Get upgrade/downgrade path between tiers
 * @param {string} fromTierId - Source tier ID
 * @param {string} toTierId - Target tier ID
 * @returns {Object} Upgrade/downgrade information
 */
function getTierChangeInfo(fromTierId, toTierId) {
  const fromTier = PRICING_TIERS[fromTierId.toUpperCase()];
  const toTier = PRICING_TIERS[toTierId.toUpperCase()];

  if (!fromTier || !toTier) {
    throw new Error('Invalid tier IDs');
  }

  const isUpgrade = canUpgradeTier(fromTierId, toTierId);
  const priceDifference = toTier.price - fromTier.price;

  return {
    fromTier: fromTierId,
    toTier: toTierId,
    isUpgrade,
    isDowngrade: !isUpgrade,
    priceDifference,
    featuresAdded: toTier.features.filter(f => !fromTier.features.includes(f)),
    featuresRemoved: fromTier.features.filter(f => !toTier.features.includes(f))
  };
}

module.exports = {
  PRICING_TIERS,
  BILLING_MULTIPLIERS,
  DISCOUNT_TYPES,
  EXCHANGE_RATES,
  calculateTierPrice,
  applyDiscount,
  calculateProration,
  calculateUsagePricing,
  generateInvoice,
  calculateRevenueMetrics,
  validatePricingConfig,
  getPricingTier,
  getAllPricingTiers,
  canUpgradeTier,
  getTierChangeInfo
};
