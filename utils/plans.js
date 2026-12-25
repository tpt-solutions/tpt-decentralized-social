const { db } = require('../config/database');

/**
 * Subscription plans. Limits are enforced by the API, not by the payment provider.
 *
 * An account with no subscription gets the Basic limits.
 * `priceEnv` names the Stripe price id used for card checkout.
 * `usdcUnits` is the price in USDC base units (6 decimals) for crypto payments.
 * Enterprise is sold by hand, so it has no self-serve price.
 */
const PLANS = {
  basic: { name: 'Basic', priceUsd: 9.99, postLimit: 100, priceEnv: 'STRIPE_PRICE_BASIC', usdcUnits: 9990000n },
  pro: { name: 'Pro', priceUsd: 19.99, postLimit: null, priceEnv: 'STRIPE_PRICE_PRO', usdcUnits: 19990000n },
  enterprise: { name: 'Enterprise', priceUsd: null, postLimit: null, priceEnv: null, usdcUnits: null }
};

// Stripe subscription statuses that keep the paid plan. past_due stays entitled
// while Stripe retries the payment; canceled and unpaid fall back to Basic.
const ENTITLED_STATUSES = ['active', 'trialing', 'past_due'];

// Crypto subscriptions end at period_end. Stripe rows have no period_end and are
// governed by their status alone.
const ENTITLED_PERIOD_SQL = '(period_end IS NULL OR period_end > NOW())';

/**
 * The plan a user is entitled to right now.
 * @returns {Promise<{plan: string, status: string|null}>}
 */
async function currentPlan(userId) {
  const result = await db.query(
    `SELECT plan, status FROM subscriptions
     WHERE user_id = $1 AND status = ANY($2) AND plan = ANY($3) AND ${ENTITLED_PERIOD_SQL}
     ORDER BY updated_at DESC
     LIMIT 1`,
    [userId, ENTITLED_STATUSES, Object.keys(PLANS)]
  );
  if (result.rows.length === 0) {
    return { plan: 'basic', status: null };
  }
  return { plan: result.rows[0].plan, status: result.rows[0].status };
}

module.exports = { PLANS, ENTITLED_STATUSES, ENTITLED_PERIOD_SQL, currentPlan };
