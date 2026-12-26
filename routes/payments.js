const express = require('express');
const { db } = require('../config/database');
const { authenticate } = require('../utils/auth');
const { getStripe } = require('../utils/stripe');
const { PLANS, PERIOD_DAYS, ENTITLED_STATUSES, currentPlan } = require('../utils/plans');
const { readCryptoConfig, formatUsdc } = require('../utils/chainWatcher');

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const INTENT_TTL_MINUTES = 60;
const MAX_PENDING_INTENTS = 3;
const REFUND_POLICY = 'Payments sent for a quote that is wrong in amount, sent late, or sent from a different wallet are refunded manually within 14 days. Contact support with the transaction hash.';

const router = express.Router();

function frontendBase() {
  return process.env.FRONTEND_URL || 'http://localhost:3000';
}

/** Only plans sold through Stripe checkout (Basic, Pro) may be written from webhooks. */
function isSelfServePlan(plan) {
  return Boolean(PLANS[plan] && PLANS[plan].priceEnv);
}

/** Create or update a subscription row, keyed by the Stripe subscription id. */
async function upsertSubscription({ stripeId, userId, plan, status }) {
  await db.query(
    `INSERT INTO subscriptions (user_id, plan, status, stripe_subscription_id, created_at, updated_at)
     VALUES ($1, $2, $3, $4, NOW(), NOW())
     ON CONFLICT (stripe_subscription_id) DO UPDATE
       SET user_id = EXCLUDED.user_id, plan = EXCLUDED.plan,
           status = EXCLUDED.status, updated_at = NOW()`,
    [userId, plan, status, stripeId]
  );
}

async function userIdForCustomer(customerId) {
  if (!customerId) return null;
  const result = await db.query('SELECT id FROM users WHERE stripe_customer_id = $1', [customerId]);
  return result.rows.length ? result.rows[0].id : null;
}

/** Apply one verified Stripe event to our records. Every write is idempotent. */
async function applyStripeEvent(event) {
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object;
      const userId = Number(session.client_reference_id);
      if (!userId) return;
      if (session.customer) {
        await db.query('UPDATE users SET stripe_customer_id = $2 WHERE id = $1', [userId, session.customer]);
      }
      // Record the subscription now so the plan applies straight away; the
      // customer.subscription.* events that follow keep the status current.
      const plan = session.metadata && session.metadata.plan;
      if (session.subscription && isSelfServePlan(plan)) {
        await upsertSubscription({ stripeId: session.subscription, userId, plan, status: 'active' });
      }
      return;
    }

    case 'customer.subscription.created':
    case 'customer.subscription.updated': {
      const sub = event.data.object;
      const plan = sub.metadata && sub.metadata.plan;
      const userId = Number(sub.metadata && sub.metadata.userId) || await userIdForCustomer(sub.customer);
      if (!userId || !isSelfServePlan(plan)) return;
      await upsertSubscription({ stripeId: sub.id, userId, plan, status: sub.status });
      return;
    }

    case 'customer.subscription.deleted': {
      const sub = event.data.object;
      await db.query(
        `UPDATE subscriptions SET status = 'canceled', updated_at = NOW()
         WHERE stripe_subscription_id = $1`,
        [sub.id]
      );
      return;
    }

    case 'invoice.payment_failed': {
      // Stripe retries the payment (dunning). Access continues while past_due.
      const invoice = event.data.object;
      if (!invoice.subscription) return;
      await db.query(
        `UPDATE subscriptions SET status = 'past_due', updated_at = NOW()
         WHERE stripe_subscription_id = $1`,
        [invoice.subscription]
      );
      return;
    }

    default:
      // Other event types are acknowledged and ignored
      return;
  }
}

/**
 * POST /api/payments/webhook
 * Mounted before express.json() in app.js: Stripe's signature is over the raw body.
 */
async function handleWebhook(req, res) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    return res.status(503).json({ error: 'Webhooks are not configured' });
  }

  let event;
  try {
    event = getStripe().webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (err) {
    return res.status(400).json({ error: 'Invalid signature' });
  }

  try {
    await applyStripeEvent(event);
    return res.status(200).json({ received: true });
  } catch (err) {
    // 5xx makes Stripe retry the event later
    console.error(`Stripe event ${event.id} (${event.type}) failed:`, err);
    return res.status(500).json({ error: 'Webhook processing failed' });
  }
}

// Everything below needs a signed-in user
router.use(authenticate);

// GET /api/payments/subscription
router.get('/subscription', async (req, res) => {
  try {
    const { plan, status } = await currentPlan(req.user.userId);
    const config = PLANS[plan];
    return res.status(200).json({
      plan,
      name: config.name,
      status,
      postLimit: config.postLimit,
      entitledStatuses: ENTITLED_STATUSES
    });
  } catch (err) {
    console.error('Failed to load subscription:', err);
    return res.status(500).json({ error: 'Failed to load subscription' });
  }
});

// POST /api/payments/checkout  body: { plan: "basic" | "pro" }
router.post('/checkout', async (req, res) => {
  const plan = req.body && req.body.plan;
  const config = PLANS[plan];
  if (!config || !config.priceEnv) {
    return res.status(400).json({ error: 'Choose a plan that can be bought online: basic or pro' });
  }

  const priceId = process.env[config.priceEnv];
  if (!priceId) {
    return res.status(503).json({ error: 'Billing is not configured' });
  }

  try {
    const entitled = await currentPlan(req.user.userId);
    if (entitled.status && ENTITLED_STATUSES.includes(entitled.status)) {
      return res.status(409).json({ error: `You already have an active ${PLANS[entitled.plan].name} subscription` });
    }

    const userResult = await db.query(
      'SELECT id, email, stripe_customer_id FROM users WHERE id = $1',
      [req.user.userId]
    );
    if (userResult.rows.length === 0) {
      return res.status(401).json({ error: 'User not found' });
    }
    const user = userResult.rows[0];

    const session = await getStripe().checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      client_reference_id: String(user.id),
      ...(user.stripe_customer_id ? { customer: user.stripe_customer_id } : { customer_email: user.email }),
      subscription_data: { metadata: { userId: String(user.id), plan } },
      metadata: { plan },
      success_url: `${frontendBase()}/?checkout=success`,
      cancel_url: `${frontendBase()}/?checkout=cancelled`
    });

    return res.status(200).json({ url: session.url });
  } catch (err) {
    if (err.code === 'BILLING_NOT_CONFIGURED') {
      return res.status(503).json({ error: 'Billing is not configured' });
    }
    console.error('Checkout failed:', err);
    return res.status(500).json({ error: 'Could not start checkout' });
  }
});

// POST /api/payments/crypto/intents  body: { plan: "basic" | "pro", payerAddress: "0x..." }
// Returns the exact USDC amount to send from payerAddress to the merchant address.
// Nothing is held by the service: the customer pays the merchant directly on chain.
router.post('/crypto/intents', async (req, res) => {
  const { plan, payerAddress, period = 'monthly' } = req.body || {};
  const config = PLANS[plan];
  if (!config || !config.usdcUnits) {
    return res.status(400).json({ error: 'Choose a plan that can be paid in USDC: basic or pro' });
  }
  if (!Object.prototype.hasOwnProperty.call(PERIOD_DAYS, period)) {
    return res.status(400).json({ error: 'period must be monthly or annual' });
  }
  const amountUnits = period === 'annual' ? config.annualUsdcUnits : config.usdcUnits;
  if (typeof payerAddress !== 'string' || !ADDRESS_RE.test(payerAddress)) {
    return res.status(400).json({ error: 'payerAddress must be an Ethereum address (0x followed by 40 hex characters)' });
  }

  const chain = readCryptoConfig();
  if (!chain) {
    return res.status(503).json({ error: 'Crypto payments are not configured' });
  }

  try {
    // The cap check and the insert are one statement, so the count cannot be stale
    const result = await db.query(
      `INSERT INTO crypto_intents (user_id, plan, payer_address, amount_units, expires_at, period_days)
       SELECT $1, $2, $3, $4, NOW() + ($5 || ' minutes')::interval, $7
       WHERE (SELECT COUNT(*) FROM crypto_intents
              WHERE user_id = $1 AND status = 'pending' AND expires_at > NOW()) < $6
       RETURNING id, plan, amount_units, expires_at, period_days`,
      [req.user.userId, plan, payerAddress.toLowerCase(), amountUnits.toString(),
       String(INTENT_TTL_MINUTES), MAX_PENDING_INTENTS, PERIOD_DAYS[period]]
    );
    if (result.rows.length === 0) {
      return res.status(429).json({ error: 'You have too many unpaid purchases open. Wait for them to expire or complete one.' });
    }
    const row = result.rows[0];
    return res.status(201).json({
      id: row.id,
      plan: row.plan,
      amount: formatUsdc(row.amount_units),
      amountUnits: String(row.amount_units),
      period,
      periodDays: row.period_days,
      refundPolicy: REFUND_POLICY,
      token: chain.token,
      chainId: chain.chainId,
      payTo: chain.merchant,
      payerAddress: payerAddress.toLowerCase(),
      expiresAt: row.expires_at
    });
  } catch (err) {
    console.error('Failed to create crypto purchase:', err);
    return res.status(500).json({ error: 'Could not start the crypto purchase' });
  }
});

// GET /api/payments/crypto/intents/:id - status of one of your own purchases
router.get('/crypto/intents/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: 'Invalid purchase id' });
  }
  try {
    const result = await db.query(
      `SELECT id, plan, status, tx_hash, expires_at, paid_at FROM crypto_intents
       WHERE id = $1 AND user_id = $2`,
      [id, req.user.userId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Purchase not found' });
    }
    return res.status(200).json(result.rows[0]);
  } catch (err) {
    console.error('Failed to load crypto purchase:', err);
    return res.status(500).json({ error: 'Failed to load purchase' });
  }
});

module.exports = { router, handleWebhook, applyStripeEvent };
