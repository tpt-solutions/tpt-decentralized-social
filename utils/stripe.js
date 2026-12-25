const Stripe = require('stripe');

/**
 * Stripe client, created on first use so the app starts without billing configured.
 * Requires STRIPE_SECRET_KEY. Webhooks additionally need STRIPE_WEBHOOK_SECRET.
 */
let client = null;

function getStripe() {
  if (!client) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) {
      const err = new Error('STRIPE_SECRET_KEY is not set');
      err.code = 'BILLING_NOT_CONFIGURED';
      throw err;
    }
    client = new Stripe(key);
  }
  return client;
}

module.exports = { getStripe };
