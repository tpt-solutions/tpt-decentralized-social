/**
 * Account export and deletion integration tests
 * Runs against the real test database through the Express app.
 */

const request = require('supertest');
const { db, createTables } = require('../../config/database');
const app = require('../../app');
const { issueSession } = require('../../utils/auth');
const { createTestUser } = require('../helpers/testHelpers');

const LIKE = 'acct-%@example.com';

async function cleanup() {
  await db.query(
    `DELETE FROM payments WHERE user_id IN (SELECT id FROM users WHERE email LIKE $1)`,
    [LIKE]
  );
  await db.query(
    `DELETE FROM subscriptions WHERE user_id IN (SELECT id FROM users WHERE email LIKE $1)`,
    [LIKE]
  );
  await db.query(
    `DELETE FROM posts WHERE user_id IN (SELECT id FROM users WHERE email LIKE $1)`,
    [LIKE]
  );
  await db.query('DELETE FROM users WHERE email LIKE $1', [LIKE]);
}

async function makeUser(name) {
  const user = await createTestUser({
    email: `acct-${name}@example.com`,
    password: 'TestPassword123!',
    username: `acct${name}`
  });
  const token = await issueSession({ userId: user.id, email: user.email });
  return { ...user, token };
}

describe('Account export and deletion', () => {
  beforeAll(async () => {
    await db.connect();
    await createTables();
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    await db.end();
  });

  describe('GET /api/account/export', () => {
    test('requires authentication', async () => {
      await request(app).get('/api/account/export').expect(401);
    });

    test('returns the caller’s data and none of the secrets', async () => {
      const user = await makeUser('export');
      await db.query(
        `INSERT INTO posts (user_id, content, content_hash, is_public, tags, created_at, updated_at)
         VALUES ($1, 'my post', 'abc', true, '[]'::jsonb, NOW(), NOW())`,
        [user.id]
      );
      await db.query(
        `INSERT INTO payments (user_id, amount, currency, status, created_at)
         VALUES ($1, 9.99, 'USD', 'succeeded', NOW())`,
        [user.id]
      );

      const res = await request(app)
        .get('/api/account/export')
        .set('Authorization', `Bearer ${user.token}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-disposition']).toContain('account-export.json');
      expect(res.body.account).toMatchObject({ id: user.id, email: user.email, username: user.username });
      expect(res.body.posts).toHaveLength(1);
      expect(res.body.posts[0].content).toBe('my post');
      expect(res.body.payments).toHaveLength(1);

      const serialised = JSON.stringify(res.body);
      expect(serialised).not.toContain('password_hash');
      expect(serialised).not.toContain('private_key');
      expect(serialised).not.toContain('mfa_secret');
    });
  });

  describe('DELETE /api/account', () => {
    test('requires authentication', async () => {
      await request(app).delete('/api/account').send({ password: 'x' }).expect(401);
    });

    test('requires the password', async () => {
      const user = await makeUser('nopass');
      const res = await request(app)
        .delete('/api/account')
        .set('Authorization', `Bearer ${user.token}`)
        .send({});
      expect(res.status).toBe(400);
    });

    test('rejects a wrong password and keeps the account', async () => {
      const user = await makeUser('wrongpass');
      const res = await request(app)
        .delete('/api/account')
        .set('Authorization', `Bearer ${user.token}`)
        .send({ password: 'not-the-password' });
      expect(res.status).toBe(403);

      const still = await db.query('SELECT 1 FROM users WHERE id = $1', [user.id]);
      expect(still.rows.length).toBe(1);
    });

    test('refuses while an entitled subscription exists, Basic included', async () => {
      const user = await makeUser('paid');
      await db.query(
        `INSERT INTO subscriptions (user_id, plan, status, stripe_subscription_id, created_at, updated_at)
         VALUES ($1, 'basic', 'active', 'sub_test_acct_paid', NOW(), NOW())`,
        [user.id]
      );
      const res = await request(app)
        .delete('/api/account')
        .set('Authorization', `Bearer ${user.token}`)
        .send({ password: 'TestPassword123!' });
      expect(res.status).toBe(409);
      const still = await db.query('SELECT 1 FROM users WHERE id = $1', [user.id]);
      expect(still.rows.length).toBe(1);
    });

    test('deletes posts and sessions, and keeps payment records unlinked', async () => {
      const user = await makeUser('gone');
      await db.query(
        `INSERT INTO posts (user_id, content, content_hash, is_public, tags, created_at, updated_at)
         VALUES ($1, 'bye', 'def', false, '[]'::jsonb, NOW(), NOW())`,
        [user.id]
      );
      await db.query(
        `INSERT INTO subscriptions (user_id, plan, status, stripe_subscription_id, created_at, updated_at)
         VALUES ($1, 'pro', 'canceled', 'sub_test_acct_gone', NOW(), NOW())`,
        [user.id]
      );
      const payment = await db.query(
        `INSERT INTO payments (user_id, amount, currency, status, created_at)
         VALUES ($1, 19.99, 'USD', 'succeeded', NOW()) RETURNING id`,
        [user.id]
      );

      const res = await request(app)
        .delete('/api/account')
        .set('Authorization', `Bearer ${user.token}`)
        .send({ password: 'TestPassword123!' });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ deleted: true });

      expect((await db.query('SELECT 1 FROM users WHERE id = $1', [user.id])).rows.length).toBe(0);
      expect((await db.query('SELECT 1 FROM posts WHERE user_id = $1', [user.id])).rows.length).toBe(0);
      expect((await db.query('SELECT 1 FROM subscriptions WHERE user_id = $1', [user.id])).rows.length).toBe(0);
      expect((await db.query('SELECT 1 FROM sessions WHERE user_id = $1', [user.id])).rows.length).toBe(0);

      const kept = await db.query('SELECT user_id, amount FROM payments WHERE id = $1', [payment.rows[0].id]);
      expect(kept.rows[0].user_id).toBeNull();
      expect(Number(kept.rows[0].amount)).toBe(19.99);

      // The old token no longer works
      await request(app).get('/api/auth/me').set('Authorization', `Bearer ${user.token}`).expect(401);
    });
  });
});
