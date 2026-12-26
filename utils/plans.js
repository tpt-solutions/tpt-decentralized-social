const { db } = require('../config/database');

/**
 * Subscription plans. Limits are enforced by the API, not by the payment provider.
 *
 * Accounts with no subscription are on Free. Free, Basic and Pro are the self-serve tiers;
 * Free has no price and cannot be bought. `priceEnv` names the Stripe price id for card
 * checkout. `usdcUnits` / `annualUsdcUnits` are the USDC prices in base units (6 decimals).
 * Enterprise is sold by hand, so it has no self-serve price.
 */
const PLANS = {
  free: { name: 'Free', priceUsd: 0, postLimit: 20, priceEnv: null, usdcUnits: null, annualUsdcUnits: null },
  basic: { name: 'Basic', priceUsd: 9.99, postLimit: 100, priceEnv: 'STRIPE_PRICE_BASIC', usdcUnits: 9990000n, annualUsdcUnits: 99900000n },
  pro: { name: 'Pro', priceUsd: 19.99, postLimit: null, priceEnv: 'STRIPE_PRICE_PRO', usdcUnits: 19990000n, annualUsdcUnits: 199900000n },
  enterprise: { name: 'Enterprise', priceUsd: null, postLimit: null, priceEnv: null, usdcUnits: null, annualUsdcUnits: null }
};

// Plans that a subscription row may name. Free is never stored as a subscription.
const PAID_PLAN_KEYS = Object.keys(PLANS).filter(k => k !== 'free');

// Crypto periods: monthly, or annual at ten months' price
const PERIOD_DAYS = { monthly: 30, annual: 365 };

// Stripe subscription statuses that keep the paid plan. past_due stays entitled
// while Stripe retries the payment; canceled and unpaid fall back to Free.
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
    [userId, ENTITLED_STATUSES, PAID_PLAN_KEYS]
  );
  if (result.rows.length === 0) {
    return { plan: 'free', status: null };
  }
  return { plan: result.rows[0].plan, status: result.rows[0].status };
}

module.exports = { PLANS, PAID_PLAN_KEYS, PERIOD_DAYS, ENTITLED_STATUSES, ENTITLED_PERIOD_SQL, currentPlan };
