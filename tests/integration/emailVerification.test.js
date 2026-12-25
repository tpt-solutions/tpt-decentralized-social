/**
 * Email verification integration tests
 * Runs against the real test database (see .env.test) through the Express app.
 */

const request = require('supertest');
const { db, createTables } = require('../../config/database');
const app = require('../../app');
const mailer = require('../../utils/mailer');

const EMAIL = 'verify-user@example.com';
const USERNAME = 'verifyuser';
const PASSWORD = 'VerifyPass123!';

describe('Email verification', () => {
  beforeAll(async () => {
    await db.connect();
    await createTables();
    await db.query('DELETE FROM users WHERE email = $1 OR username = $2', [EMAIL, USERNAME]);
  });

  afterAll(async () => {
    await db.query('DELETE FROM users WHERE email = $1 OR username = $2', [EMAIL, USERNAME]);
    await db.end();
  });

  let verifySpy;
  let rawToken; // the emailed verification token, captured at registration
  beforeEach(() => {
    verifySpy = jest.spyOn(mailer, 'sendEmailVerificationEmail').mockResolvedValue('smtp');
  });

  test('registration sends a verification email and issues no token', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: EMAIL, password: PASSWORD, username: USERNAME })
      .expect(201);

    expect(res.body).not.toHaveProperty('token');
    expect(verifySpy).toHaveBeenCalledTimes(1);
    expect(verifySpy.mock.calls[0][0]).toBe(EMAIL);
    rawToken = verifySpy.mock.calls[0][1];
  });

  test('login is refused until the email is verified', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: EMAIL, password: PASSWORD })
      .expect(403);

    expect(res.body.error).toMatch(/Email not verified/);
  });

  test('a wrong password on an unverified account gets 401, not 403', async () => {
    await request(app)
      .post('/api/auth/login')
      .send({ email: EMAIL, password: 'wrong-password' })
      .expect(401);
  });

  test('an invalid verification token is rejected', async () => {
    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: 'f'.repeat(64) })
      .expect(400);
  });

  test('the emailed token verifies the account, and only once', async () => {
    expect(rawToken).toMatch(/^[0-9a-f]{64}$/);

    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: rawToken })
      .expect(200);

    const reused = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: rawToken })
      .expect(400);
    expect(reused.body.error).toBe('Invalid or expired verification link');
  });

  test('after verification, login works and the profile shows it', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: EMAIL, password: PASSWORD })
      .expect(200);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.token}`)
      .expect(200);
    expect(me.body.email_verified).toBe(true);
  });

  test('resend does nothing for an already verified address (same answer)', async () => {
    verifySpy.mockClear();
    const res = await request(app)
      .post('/api/auth/resend-verification')
      .send({ email: EMAIL })
      .expect(200);

    expect(res.body.message).toMatch(/If an unverified account exists/);
    expect(verifySpy).not.toHaveBeenCalled();
  });

  test('resend rejects an invalid email with 400', async () => {
    await request(app)
      .post('/api/auth/resend-verification')
      .send({ email: 'nope' })
      .expect(400);
  });

  test('resend replaces the earlier link for an unverified account', async () => {
    const pendingEmail = 'verify-pending@example.com';
    const pendingName = 'verifypending';
    await db.query('DELETE FROM users WHERE email = $1 OR username = $2', [pendingEmail, pendingName]);

    await request(app)
      .post('/api/auth/register')
      .send({ email: pendingEmail, password: PASSWORD, username: pendingName })
      .expect(201);
    const firstToken = verifySpy.mock.calls[verifySpy.mock.calls.length - 1][1];

    await request(app)
      .post('/api/auth/resend-verification')
      .send({ email: pendingEmail })
      .expect(200);
    const secondToken = verifySpy.mock.calls[verifySpy.mock.calls.length - 1][1];
    expect(secondToken).not.toBe(firstToken);

    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: firstToken })
      .expect(400);

    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: secondToken })
      .expect(200);

    await db.query('DELETE FROM users WHERE email = $1', [pendingEmail]);
  });
});
