/**
 * Payments API Integration Tests
 * Runs against the real test database through the Express app.
 * Stripe's API is stubbed with jest.spyOn; webhooks are signed locally with
 * Stripe's test-header helper, so no network or Stripe account is needed.
 */

const request = require('supertest');
const { db, createTables } = require('../../config/database');
const app = require('../../app');
const { issueSession } = require('../../utils/auth');
const { getStripe } = require('../../utils/stripe');
const { createTestUser } = require('../helpers/testHelpers');

const EMAIL_LIKE = 'pay-%@example.com';
const USERNAME_LIKE = 'payuser%';

async function cleanup() {
  // subscriptions reference users without ON DELETE CASCADE: delete them first
  await db.query(
    `DELETE FROM subscriptions WHERE user_id IN
       (SELECT id FROM users WHERE email LIKE $1 OR username LIKE $2)`,
    [EMAIL_LIKE, USERNAME_LIKE]
  );
  await db.query(
    `DELETE FROM posts WHERE user_id IN
       (SELECT id FROM users WHERE email LIKE $1 OR username LIKE $2)`,
    [EMAIL_LIKE, USERNAME_LIKE]
  );
  await db.query('DELETE FROM users WHERE email LIKE $1 OR username LIKE $2', [EMAIL_LIKE, USERNAME_LIKE]);
}

async function makeUser(name) {
  const user = await createTestUser({
    email: `pay-${name}@example.com`,
    password: 'TestPassword123!',
    username: `payuser${name}`
  });
  const token = await issueSession({ userId: user.id, email: user.email });
  return { ...user, token };
}

async function seedPosts(userId, count) {
  await db.query(
    `INSERT INTO posts (user_id, content, content_hash, is_public, tags, created_at, updated_at)
     SELECT $1, 'seed ' || g, NULL, false, '[]'::jsonb, NOW(), NOW()
     FROM generate_series(1, $2) AS g`,
    [userId, count]
  );
}

async function setSubscription({ userId, plan, status, stripeId }) {
  await db.query(
    `INSERT INTO subscriptions (user_id, plan, status, stripe_subscription_id, created_at, updated_at)
     VALUES ($1, $2, $3, $4, NOW(), NOW())`,
    [userId, plan, status, stripeId]
  );
}

function signedWebhook(event) {
  const payload = JSON.stringify(event);
  const signature = getStripe().webhooks.generateTestHeaderString({
    payload,
    secret: process.env.STRIPE_WEBHOOK_SECRET
  });
  return request(app)
    .post('/api/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('Stripe-Signature', signature)
    .send(payload);
}

describe('Payments API Integration', () => {
  beforeAll(async () => {
    await db.connect();
    await createTables();
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    await db.end();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('GET /api/payments/subscription', () => {
    test('requires authentication', async () => {
      const res = await request(app).get('/api/payments/subscription');
      expect(res.status).toBe(401);
    });

    test('reports Basic with no subscription', async () => {
      const user = await makeUser('sub-none');
      const res = await request(app)
        .get('/api/payments/subscription')
        .set('Authorization', `Bearer ${user.token}`);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ plan: 'basic', status: null, postLimit: 100 });
    });
  });

  describe('Basic plan post limit', () => {
    test('blocks the 101st post with 402, and Pro lifts the limit', async () => {
      const user = await makeUser('limit');
      await seedPosts(user.id, 100);

      const blocked = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${user.token}`)
        .send({ content: 'one more' });
      expect(blocked.status).toBe(402);
      expect(blocked.body).toMatchObject({ plan: 'basic', postLimit: 100 });

      await setSubscription({ userId: user.id, plan: 'pro', status: 'active', stripeId: 'sub_test_limit_pro' });

      const allowed = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${user.token}`)
        .send({ content: 'after upgrade' });
      expect(allowed.status).toBe(201);
    });

    test('a canceled subscription falls back to the Basic limit', async () => {
      const user = await makeUser('cancelled');
      await seedPosts(user.id, 100);
      await setSubscription({ userId: user.id, plan: 'pro', status: 'canceled', stripeId: 'sub_test_cancelled' });

      const res = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${user.token}`)
        .send({ content: 'should be blocked' });
      expect(res.status).toBe(402);
    });

    test('past_due keeps the paid plan', async () => {
      const user = await makeUser('pastdue');
      await seedPosts(user.id, 100);
      await setSubscription({ userId: user.id, plan: 'pro', status: 'past_due', stripeId: 'sub_test_pastdue' });

      const res = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${user.token}`)
        .send({ content: 'still allowed' });
      expect(res.status).toBe(201);
    });
  });

  describe('POST /api/payments/checkout', () => {
    test('requires authentication', async () => {
      const res = await request(app).post('/api/payments/checkout').send({ plan: 'pro' });
      expect(res.status).toBe(401);
    });

    test('rejects enterprise and unknown plans', async () => {
      const user = await makeUser('checkout-bad');
      for (const plan of ['enterprise', 'gold', undefined]) {
        const res = await request(app)
          .post('/api/payments/checkout')
          .set('Authorization', `Bearer ${user.token}`)
          .send({ plan });
        expect(res.status).toBe(400);
      }
    });

    test('returns 503 when the plan has no price configured', async () => {
      const user = await makeUser('checkout-noprice');
      const saved = process.env.STRIPE_PRICE_PRO;
      delete process.env.STRIPE_PRICE_PRO;
      try {
        const res = await request(app)
          .post('/api/payments/checkout')
          .set('Authorization', `Bearer ${user.token}`)
          .send({ plan: 'pro' });
        expect(res.status).toBe(503);
      } finally {
        process.env.STRIPE_PRICE_PRO = saved;
      }
    });

    test('refuses a user who already has an entitled subscription', async () => {
      const user = await makeUser('checkout-owned');
      await setSubscription({ userId: user.id, plan: 'basic', status: 'active', stripeId: 'sub_test_owned' });
      const create = jest.spyOn(getStripe().checkout.sessions, 'create');

      const res = await request(app)
        .post('/api/payments/checkout')
        .set('Authorization', `Bearer ${user.token}`)
        .send({ plan: 'pro' });
      expect(res.status).toBe(409);
      expect(create).not.toHaveBeenCalled();
    });

    test('creates a subscription session and returns its URL', async () => {
      const user = await makeUser('checkout-ok');
      const create = jest
        .spyOn(getStripe().checkout.sessions, 'create')
        .mockResolvedValue({ url: 'https://checkout.stripe.test/session' });

      const res = await request(app)
        .post('/api/payments/checkout')
        .set('Authorization', `Bearer ${user.token}`)
        .send({ plan: 'basic' });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ url: 'https://checkout.stripe.test/session' });
      expect(create).toHaveBeenCalledTimes(1);
      const params = create.mock.calls[0][0];
      expect(params).toMatchObject({
        mode: 'subscription',
        line_items: [{ price: process.env.STRIPE_PRICE_BASIC, quantity: 1 }],
        client_reference_id: String(user.id),
        customer_email: user.email,
        subscription_data: { metadata: { userId: String(user.id), plan: 'basic' } }
      });
    });

    test('reports 500 without leaking details when Stripe fails', async () => {
      const user = await makeUser('checkout-fail');
      jest.spyOn(getStripe().checkout.sessions, 'create').mockRejectedValue(new Error('network down'));

      const res = await request(app)
        .post('/api/payments/checkout')
        .set('Authorization', `Bearer ${user.token}`)
        .send({ plan: 'pro' });
      expect(res.status).toBe(500);
      expect(res.body.error).toBe('Could not start checkout');
    });
  });

  describe('POST /api/payments/webhook', () => {
    test('returns 503 when no webhook secret is configured', async () => {
      const saved = process.env.STRIPE_WEBHOOK_SECRET;
      delete process.env.STRIPE_WEBHOOK_SECRET;
      try {
        const res = await request(app)
          .post('/api/payments/webhook')
          .set('Content-Type', 'application/json')
          .send('{}');
        expect(res.status).toBe(503);
      } finally {
        process.env.STRIPE_WEBHOOK_SECRET = saved;
      }
    });

    test('rejects a request with a bad signature', async () => {
      const res = await request(app)
        .post('/api/payments/webhook')
        .set('Content-Type', 'application/json')
        .set('Stripe-Signature', 't=1,v1=deadbeef')
        .send('{"id":"evt_bad","type":"ping","data":{"object":{}}}');
      expect(res.status).toBe(400);
    });

    test('rejects a request with no signature header', async () => {
      const res = await request(app)
        .post('/api/payments/webhook')
        .set('Content-Type', 'application/json')
        .send('{"id":"evt_none"}');
      expect(res.status).toBe(400);
    });

    test('acknowledges unknown event types', async () => {
      const res = await signedWebhook({ id: 'evt_unknown', type: 'charge.refunded', data: { object: {} } });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ received: true });
    });

    test('checkout.session.completed stores the customer and the subscription', async () => {
      const user = await makeUser('wh-checkout');
      const res = await signedWebhook({
        id: 'evt_checkout_1',
        type: 'checkout.session.completed',
        data: {
          object: {
            client_reference_id: String(user.id),
            customer: 'cus_test_checkout',
            subscription: 'sub_test_checkout',
            metadata: { plan: 'pro' }
          }
        }
      });
      expect(res.status).toBe(200);

      const u = await db.query('SELECT stripe_customer_id FROM users WHERE id = $1', [user.id]);
      expect(u.rows[0].stripe_customer_id).toBe('cus_test_checkout');
      const s = await db.query(
        'SELECT plan, status FROM subscriptions WHERE stripe_subscription_id = $1',
        ['sub_test_checkout']
      );
      expect(s.rows[0]).toEqual({ plan: 'pro', status: 'active' });
    });

    test('a replayed checkout event does not duplicate the subscription', async () => {
      const user = await makeUser('wh-replay');
      const event = {
        id: 'evt_replay',
        type: 'checkout.session.completed',
        data: {
          object: {
            client_reference_id: String(user.id),
            customer: 'cus_test_replay',
            subscription: 'sub_test_replay',
            metadata: { plan: 'basic' }
          }
        }
      };
      expect((await signedWebhook(event)).status).toBe(200);
      expect((await signedWebhook(event)).status).toBe(200);

      const s = await db.query('SELECT COUNT(*)::int AS n FROM subscriptions WHERE stripe_subscription_id = $1', ['sub_test_replay']);
      expect(s.rows[0].n).toBe(1);
    });

    test('subscription created/updated events set the plan and status', async () => {
      const user = await makeUser('wh-sub');
      const base = {
        id: 'sub_test_lifecycle',
        customer: 'cus_test_lifecycle',
        metadata: { userId: String(user.id), plan: 'pro' }
      };

      expect((await signedWebhook({
        id: 'evt_sub_created',
        type: 'customer.subscription.created',
        data: { object: { ...base, status: 'trialing' } }
      })).status).toBe(200);

      let row = await db.query('SELECT plan, status FROM subscriptions WHERE stripe_subscription_id = $1', [base.id]);
      expect(row.rows[0]).toEqual({ plan: 'pro', status: 'trialing' });

      expect((await signedWebhook({
        id: 'evt_sub_updated',
        type: 'customer.subscription.updated',
        data: { object: { ...base, status: 'active' } }
      })).status).toBe(200);

      row = await db.query('SELECT plan, status FROM subscriptions WHERE stripe_subscription_id = $1', [base.id]);
      expect(row.rows[0].status).toBe('active');
    });

    test('ignores a subscription event whose plan is not one we sell', async () => {
      const res = await signedWebhook({
        id: 'evt_sub_enterprise',
        type: 'customer.subscription.created',
        data: {
          object: {
            id: 'sub_test_enterprise',
            customer: 'cus_none',
            status: 'active',
            metadata: { userId: '1', plan: 'enterprise' }
          }
        }
      });
      expect(res.status).toBe(200);
      const row = await db.query('SELECT 1 FROM subscriptions WHERE stripe_subscription_id = $1', ['sub_test_enterprise']);
      expect(row.rows.length).toBe(0);
    });

    test('subscription.deleted cancels the subscription', async () => {
      const user = await makeUser('wh-deleted');
      await setSubscription({ userId: user.id, plan: 'pro', status: 'active', stripeId: 'sub_test_deleted' });

      const res = await signedWebhook({
        id: 'evt_sub_deleted',
        type: 'customer.subscription.deleted',
        data: { object: { id: 'sub_test_deleted', status: 'canceled' } }
      });
      expect(res.status).toBe(200);
      const row = await db.query('SELECT status FROM subscriptions WHERE stripe_subscription_id = $1', ['sub_test_deleted']);
      expect(row.rows[0].status).toBe('canceled');
    });

    test('invoice.payment_failed marks the subscription past_due', async () => {
      const user = await makeUser('wh-invoice');
      await setSubscription({ userId: user.id, plan: 'pro', status: 'active', stripeId: 'sub_test_invoice' });

      const res = await signedWebhook({
        id: 'evt_invoice_failed',
        type: 'invoice.payment_failed',
        data: { object: { subscription: 'sub_test_invoice' } }
      });
      expect(res.status).toBe(200);
      const row = await db.query('SELECT status FROM subscriptions WHERE stripe_subscription_id = $1', ['sub_test_invoice']);
      expect(row.rows[0].status).toBe('past_due');
    });

    test('returns 500 when processing fails, so Stripe retries', async () => {
      // A user id that does not exist violates the foreign key, so the write fails
      const res = await signedWebhook({
        id: 'evt_fk_fail',
        type: 'customer.subscription.created',
        data: {
          object: {
            id: 'sub_test_fk_fail',
            customer: 'cus_fk',
            status: 'active',
            metadata: { userId: '2147483000', plan: 'pro' }
          }
        }
      });
      expect(res.status).toBe(500);
    });
  });
});
