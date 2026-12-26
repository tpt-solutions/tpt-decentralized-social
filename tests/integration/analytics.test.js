/**
 * Admin analytics integration tests
 * Checks the aggregate shape and that the figures move with the data.
 */

const request = require('supertest');
const { db, createTables } = require('../../config/database');
const app = require('../../app');
const { issueSession } = require('../../utils/auth');
const { createTestUser } = require('../helpers/testHelpers');

const LIKE = 'analytics-%@example.com';

async function cleanup() {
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

describe('Admin analytics', () => {
  let admin;
  let adminToken;

  beforeAll(async () => {
    await db.connect();
    await createTables();
    await cleanup();
    admin = await createTestUser({
      email: 'analytics-admin@example.com',
      password: 'AdminPass123!',
      username: 'analyticsadmin',
      role: 'admin'
    });
    adminToken = await issueSession({ userId: admin.id, email: admin.email });
  });

  afterAll(async () => {
    await cleanup();
    await db.end();
  });

  test('requires a session with users:read', async () => {
    await request(app).get('/api/admin/analytics').expect(401);

    const plain = await createTestUser({
      email: 'analytics-plain@example.com',
      password: 'PlainPass123!',
      username: 'analyticsplain',
      role: 'user'
    });
    const plainToken = await issueSession({ userId: plain.id, email: plain.email });
    await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${plainToken}`)
      .expect(403);
  });

  test('counts users, posts and plans without any per-user data', async () => {
    // Other suites share this database and run in parallel, so bound the
    // response by counts read just before and just after the request.
    const countUsers = async () => (await db.query('SELECT COUNT(*)::int AS n FROM users')).rows[0].n;
    const countPosts = async () => (await db.query('SELECT COUNT(*)::int AS n FROM posts')).rows[0].n;

    const payer = await createTestUser({
      email: 'analytics-payer@example.com',
      password: 'PayerPass123!',
      username: 'analyticspayer'
    });
    await db.query(
      `INSERT INTO subscriptions (user_id, plan, status, stripe_subscription_id, created_at, updated_at)
       VALUES ($1, 'pro', 'active', 'sub_test_analytics', NOW(), NOW())`,
      [payer.id]
    );
    await db.query(
      `INSERT INTO posts (user_id, content, content_hash, is_public, tags, created_at, updated_at)
       VALUES ($1, 'public one', NULL, true, '[]'::jsonb, NOW(), NOW()),
              ($1, 'private one', NULL, false, '[]'::jsonb, NOW(), NOW())`,
      [payer.id]
    );

    const usersBefore = await countUsers();
    const postsBefore = await countPosts();
    const res = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${adminToken}`);
    const usersAfter = await countUsers();
    const postsAfter = await countPosts();
    expect(res.status).toBe(200);

    expect(res.body.users.total).toBeGreaterThanOrEqual(usersBefore);
    expect(res.body.users.total).toBeLessThanOrEqual(usersAfter);
    expect(res.body.plans.pro).toBeGreaterThanOrEqual(1);
    expect(res.body.posts.total).toBeGreaterThanOrEqual(postsBefore);
    expect(res.body.posts.total).toBeLessThanOrEqual(postsAfter);
    expect(res.body.posts.public).toBeGreaterThanOrEqual(1);

    expect(JSON.stringify(res.body)).not.toContain('analytics-payer@example.com');
  });

  test('plan counts always sum to the total number of users', async () => {
    const res = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${adminToken}`);
    const { free, basic, pro, enterprise } = res.body.plans;
    expect(free + basic + pro + enterprise).toBe(res.body.users.total);
  });
});
