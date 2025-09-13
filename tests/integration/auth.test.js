/**
 * Authentication Integration Tests
 */

const request = require('supertest');
const { db } = require('../../config/database');
const { createTestUser, cleanupTestData } = require('../helpers/testHelpers');

const BASE_URL = 'http://localhost:3000';

describe('Authentication Integration', () => {
  let testUser;
  let server;

  beforeAll(async () => {
    // Start server for integration tests
    server = require('../../server');

    // Create test user
    testUser = await createTestUser({
      email: 'test@example.com',
      password: 'TestPassword123!',
      username: 'testuser'
    });
  });

  afterAll(async () => {
    // Clean up test data
    if (testUser && testUser.id) {
      await cleanupTestData('users', testUser.id);
    }

    // Close server
    if (server && server.close) {
      await server.close();
    }

    // Close database connection
    if (db && db.end) {
      await db.end();
    }
  });

  describe('POST /api/auth/register', () => {
    test('should register a new user successfully', async () => {
      const userData = {
        email: 'newuser@example.com',
        password: 'SecurePass123!',
        username: 'newuser',
        firstName: 'New',
        lastName: 'User'
      };

      const response = await request(BASE_URL)
        .post('/api/auth/register')
        .send(userData)
        .expect(201);

      expect(response.body).toHaveProperty('user');
      expect(response.body).toHaveProperty('token');
      expect(response.body.user.email).toBe(userData.email);
      expect(response.body.user.username).toBe(userData.username);

      // Clean up created user
      if (response.body.user.id) {
        await cleanupTestData('users', response.body.user.id);
      }
    });

    test('should return 400 for invalid email', async () => {
      const userData = {
        email: 'invalid-email',
        password: 'SecurePass123!',
        username: 'testuser2'
      };

      const response = await request(BASE_URL)
        .post('/api/auth/register')
        .send(userData)
        .expect(400);

      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toContain('email');
    });

    test('should return 400 for weak password', async () => {
      const userData = {
        email: 'test2@example.com',
        password: '123',
        username: 'testuser3'
      };

      const response = await request(BASE_URL)
        .post('/api/auth/register')
        .send(userData)
        .expect(400);

      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toContain('password');
    });

    test('should return 409 for existing email', async () => {
      const userData = {
        email: testUser.email,
        password: 'SecurePass123!',
        username: 'differentuser'
      };

      const response = await request(BASE_URL)
        .post('/api/auth/register')
        .send(userData)
        .expect(409);

      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toContain('email');
    });
  });

  describe('POST /api/auth/login', () => {
    test('should login successfully with correct credentials', async () => {
      const loginData = {
        email: testUser.email,
        password: 'TestPassword123!'
      };

      const response = await request(BASE_URL)
        .post('/api/auth/login')
        .send(loginData)
        .expect(200);

      expect(response.body).toHaveProperty('user');
      expect(response.body).toHaveProperty('token');
      expect(response.body.user.email).toBe(testUser.email);
      expect(response.body.user.username).toBe(testUser.username);
    });

    test('should return 401 for incorrect password', async () => {
      const loginData = {
        email: testUser.email,
        password: 'WrongPassword123!'
      };

      const response = await request(BASE_URL)
        .post('/api/auth/login')
        .send(loginData)
        .expect(401);

      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toContain('credentials');
    });

    test('should return 401 for non-existent email', async () => {
      const loginData = {
        email: 'nonexistent@example.com',
        password: 'SomePassword123!'
      };

      const response = await request(BASE_URL)
        .post('/api/auth/login')
        .send(loginData)
        .expect(401);

      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toContain('credentials');
    });
  });

  describe('GET /api/auth/me', () => {
    let authToken;

    beforeAll(async () => {
      // Login to get token
      const loginResponse = await request(BASE_URL)
        .post('/api/auth/login')
        .send({
          email: testUser.email,
          password: 'TestPassword123!'
        });

      authToken = loginResponse.body.token;
    });

    test('should return current user profile with valid token', async () => {
      const response = await request(BASE_URL)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('user');
      expect(response.body.user.email).toBe(testUser.email);
      expect(response.body.user.username).toBe(testUser.username);
    });

    test('should return 401 without token', async () => {
      const response = await request(BASE_URL)
        .get('/api/auth/me')
        .expect(401);

      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toContain('token');
    });

    test('should return 401 with invalid token', async () => {
      const response = await request(BASE_URL)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);

      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toContain('token');
    });
  });

  describe('POST /api/auth/logout', () => {
    let authToken;

    beforeAll(async () => {
      // Login to get token
      const loginResponse = await request(BASE_URL)
        .post('/api/auth/login')
        .send({
          email: testUser.email,
          password: 'TestPassword123!'
        });

      authToken = loginResponse.body.token;
    });

    test('should logout successfully', async () => {
      const response = await request(BASE_URL)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('message');
      expect(response.body.message).toContain('logout');
    });

    test('should return 401 without token', async () => {
      const response = await request(BASE_URL)
        .post('/api/auth/logout')
        .expect(401);

      expect(response.body).toHaveProperty('error');
    });
  });

  describe('POST /api/auth/forgot-password', () => {
    test('should send reset email for valid user', async () => {
      const response = await request(BASE_URL)
        .post('/api/auth/forgot-password')
        .send({ email: testUser.email })
        .expect(200);

      expect(response.body).toHaveProperty('message');
      expect(response.body.message).toContain('reset');
    });

    test('should return success even for non-existent email (security)', async () => {
      const response = await request(BASE_URL)
        .post('/api/auth/forgot-password')
        .send({ email: 'nonexistent@example.com' })
        .expect(200);

      expect(response.body).toHaveProperty('message');
    });

    test('should return 400 for invalid email format', async () => {
      const response = await request(BASE_URL)
        .post('/api/auth/forgot-password')
        .send({ email: 'invalid-email' })
        .expect(400);

      expect(response.body).toHaveProperty('error');
    });
  });

  describe('Rate Limiting', () => {
    test('should enforce rate limits on auth endpoints', async () => {
      const loginData = {
        email: testUser.email,
        password: 'WrongPassword123!'
      };

      // Make multiple failed login attempts
      const promises = [];
      for (let i = 0; i < 10; i++) {
        promises.push(
          request(BASE_URL)
            .post('/api/auth/login')
            .send(loginData)
        );
      }

      const responses = await Promise.all(promises);

      // At least one should be rate limited (429)
      const rateLimitedResponses = responses.filter(r => r.status === 429);
      expect(rateLimitedResponses.length).toBeGreaterThan(0);
    });
  });
});
