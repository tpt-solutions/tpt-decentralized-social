/**
 * Authentication Integration Tests
 * Runs against the real test database (see .env.test) through the Express app.
 */

const request = require('supertest');
const { db, createTables } = require('../../config/database');
const app = require('../../app');
const { createTestUser, cleanupTestData } = require('../helpers/testHelpers');
const { decrypt } = require('../../utils/secretBox');

const TEST_EMAIL = 'test@example.com';
const NEW_USER_EMAIL = 'newuser@example.com';

describe('Authentication Integration', () => {
  let testUser;

  beforeAll(async () => {
    await db.connect();
    await createTables();

    // Remove leftovers from any previous run that did not clean up
    await db.query(
      'DELETE FROM users WHERE email = ANY($1) OR username = ANY($2)',
      [[TEST_EMAIL, NEW_USER_EMAIL], ['testuser', 'newuser', 'differentuser']]
    );

    testUser = await createTestUser({
      email: TEST_EMAIL,
      password: 'TestPassword123!',
      username: 'testuser'
    });
  });

  afterAll(async () => {
    if (testUser && testUser.id) {
      await cleanupTestData('users', testUser.id);
    }
    await db.end();
  });

  describe('POST /api/auth/register', () => {
    test('should register a new user successfully', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          email: NEW_USER_EMAIL,
          password: 'SecurePass123!',
          username: 'newuser'
        })
        .expect(201);

      // No token until the email address is verified
      expect(response.body).not.toHaveProperty('token');
      expect(response.body.emailVerificationRequired).toBe(true);
      expect(response.body).toHaveProperty('userId');
      expect(response.body).toHaveProperty('publicKey');

      // The private key is stored encrypted, not as plaintext PEM
      const stored = await db.query(
        'SELECT private_key_encrypted FROM users WHERE id = $1',
        [response.body.userId]
      );
      const storedKey = stored.rows[0].private_key_encrypted;
      expect(storedKey.startsWith('v1:')).toBe(true);
      expect(storedKey).not.toContain('BEGIN PRIVATE KEY');
      expect(decrypt(storedKey)).toContain('BEGIN PRIVATE KEY');

      await cleanupTestData('users', response.body.userId);
    });

    test('should return 400 for invalid email', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'invalid-email',
          password: 'SecurePass123!',
          username: 'testuser2'
        })
        .expect(400);

      expect(response.body.error).toContain('email');
    });

    test('should return 400 for weak password', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'test2@example.com',
          password: '123',
          username: 'testuser3'
        })
        .expect(400);

      expect(response.body.error).toContain('password');
    });

    test('should return 409 for existing email', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          email: testUser.email,
          password: 'SecurePass123!',
          username: 'differentuser'
        })
        .expect(409);

      expect(response.body.error).toContain('email');
    });
  });

  describe('POST /api/auth/login', () => {
    test('should login successfully with correct credentials', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({ email: testUser.email, password: 'TestPassword123!' })
        .expect(200);

      expect(response.body).toHaveProperty('token');
      expect(response.body.userId).toBe(testUser.id);
      expect(response.body).toHaveProperty('publicKey');
    });

    test('should return 401 for incorrect password', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({ email: testUser.email, password: 'WrongPassword123!' })
        .expect(401);

      expect(response.body.error).toContain('credentials');
    });

    test('should return 401 for non-existent email', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({ email: 'nonexistent@example.com', password: 'SomePassword123!' })
        .expect(401);

      expect(response.body.error).toContain('credentials');
    });
  });
});
