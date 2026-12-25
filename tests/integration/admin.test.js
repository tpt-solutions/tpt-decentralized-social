/**
 * Permissions and admin endpoint integration tests
 * Runs against the real test database (see .env.test) through the Express app.
 */

const request = require('supertest');
const { db, createTables } = require('../../config/database');
const app = require('../../app');
const { issueSession } = require('../../utils/auth');
const { createTestUser } = require('../helpers/testHelpers');

const ADMIN = { email: 'admin-test@example.com', username: 'admintest' };
const PLAIN = { email: 'plain-test@example.com', username: 'plaintest' };

describe('Permissions and admin endpoints', () => {
  let admin;
  let plain;
  let adminToken;
  let plainToken;

  beforeAll(async () => {
    await db.connect();
    await createTables();
    await db.query('DELETE FROM users WHERE email = ANY($1) OR username = ANY($2)',
      [[ADMIN.email, PLAIN.email], [ADMIN.username, PLAIN.username]]);

    admin = await createTestUser({ ...ADMIN, password: 'AdminPass123!', role: 'admin' });
    plain = await createTestUser({ ...PLAIN, password: 'PlainPass123!', role: 'user' });
    adminToken = await issueSession({ userId: admin.id, email: admin.email });
    plainToken = await issueSession({ userId: plain.id, email: plain.email });
  });

  afterAll(async () => {
    await db.query('DELETE FROM users WHERE id = ANY($1)', [[admin.id, plain.id]]);
    await db.end();
  });

  test('returns 401 without a token', async () => {
    await request(app).get('/api/admin/users').expect(401);
  });

  test('returns 403 for a signed-in user without the permission', async () => {
    const res = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${plainToken}`)
      .expect(403);
    expect(res.body.error).toBe('Insufficient permissions');
  });

  test('lists users for an admin, without secret fields', async () => {
    const res = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const emails = res.body.users.map(u => u.email);
    expect(emails).toEqual(expect.arrayContaining([ADMIN.email, PLAIN.email]));
    for (const u of res.body.users) {
      expect(u).not.toHaveProperty('password_hash');
      expect(u).not.toHaveProperty('private_key_encrypted');
    }
  });

  test('clamps the page size and ignores negative offsets', async () => {
    const res = await request(app)
      .get('/api/admin/users?limit=100000&offset=-5')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(res.body.limit).toBe(100);
    expect(res.body.offset).toBe(0);
  });

  test('access is checked against the database, so a demoted admin loses it at once', async () => {
    await db.query("UPDATE users SET role = 'user' WHERE id = $1", [admin.id]);
    try {
      await request(app)
        .get('/api/admin/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(403);
    } finally {
      await db.query("UPDATE users SET role = 'admin' WHERE id = $1", [admin.id]);
    }
  });
});
