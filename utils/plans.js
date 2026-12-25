const { db } = require('../config/database');

/**
 * Subscription plans. Limits are enforced by the API, not by Stripe.
 *
 * An account with no subscription gets the Basic limits.
 * `priceEnv` names the Stripe price id used for self-serve checkout.
 * Enterprise is sold by hand, so it has no checkout.
 */
const PLANS = {
  basic: { name: 'Basic', priceUsd: 9.99, postLimit: 100, priceEnv: 'STRIPE_PRICE_BASIC' },
  pro: { name: 'Pro', priceUsd: 19.99, postLimit: null, priceEnv: 'STRIPE_PRICE_PRO' },
  enterprise: { name: 'Enterprise', priceUsd: null, postLimit: null, priceEnv: null }
};

// Stripe subscription statuses that keep the paid plan. past_due stays entitled
// while Stripe retries the payment; canceled and unpaid fall back to Basic.
const ENTITLED_STATUSES = ['active', 'trialing', 'past_due'];

/**
 * The plan a user is entitled to right now.
 * @returns {Promise<{plan: string, status: string|null}>}
 */
async function currentPlan(userId) {
  const result = await db.query(
    `SELECT plan, status FROM subscriptions
     WHERE user_id = $1 AND status = ANY($2) AND plan = ANY($3)
     ORDER BY updated_at DESC
     LIMIT 1`,
    [userId, ENTITLED_STATUSES, Object.keys(PLANS)]
  );
  if (result.rows.length === 0) {
    return { plan: 'basic', status: null };
  }
  return { plan: result.rows[0].plan, status: result.rows[0].status };
}

module.exports = { PLANS, ENTITLED_STATUSES, currentPlan };
