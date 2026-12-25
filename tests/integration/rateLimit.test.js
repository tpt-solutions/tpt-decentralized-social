/**
 * Rate limiting integration tests
 * Kept in its own file: the limiter store is per process, so these counters stay isolated.
 */

const request = require('supertest');
const { db, createTables } = require('../../config/database');
const app = require('../../app');

const EMAIL = 'ratelimit-target@example.com';

describe('Rate limiting on auth endpoints', () => {
  beforeAll(async () => {
    await db.connect();
    await createTables();
  });

  afterAll(async () => {
    await db.end();
  });

  test('login returns 429 after 5 attempts for the same email', async () => {
    for (let i = 0; i < 5; i++) {
      await request(app)
        .post('/api/auth/login')
        .send({ email: EMAIL, password: 'wrong-password' })
        .expect(401);
    }

    const blocked = await request(app)
      .post('/api/auth/login')
      .send({ email: EMAIL, password: 'wrong-password' })
      .expect(429);

    expect(blocked.body.error).toBe('Rate limit exceeded');
    expect(blocked.headers).toHaveProperty('retry-after');
  });

  test('forgot-password returns 429 after 5 requests for the same email', async () => {
    const email = 'ratelimit-reset@example.com';
    for (let i = 0; i < 5; i++) {
      await request(app)
        .post('/api/auth/forgot-password')
        .send({ email })
        .expect(200);
    }

    await request(app)
      .post('/api/auth/forgot-password')
      .send({ email })
      .expect(429);
  });
});
