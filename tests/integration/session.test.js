/**
 * Session, profile and password reset integration tests
 * Runs against the real test database (see .env.test) through the Express app.
 */

const request = require('supertest');
const { db, createTables } = require('../../config/database');
const app = require('../../app');
const mailer = require('../../utils/mailer');
const { issueSession, hashToken } = require('../../utils/auth');
const { createTestUser } = require('../helpers/testHelpers');

const EMAIL = 'session-user@example.com';
const USERNAME = 'sessionuser';
const PASSWORD = 'OriginalPass123!';
const NEW_PASSWORD = 'ChangedPass456!';

/** Token and session id for a new session. */
async function newSession(u) {
  const token = await issueSession({ userId: u.id, email: u.email });
  const jti = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).jti;
  return { token, jti };
}

describe('Session, profile and password reset', () => {
  let user;
  let session;

  beforeAll(async () => {
    await db.connect();
    await createTables();

    await db.query('DELETE FROM users WHERE email = $1 OR username = $2', [EMAIL, USERNAME]);

    user = await createTestUser({ email: EMAIL, password: PASSWORD, username: USERNAME });
    session = await newSession(user);
  });

  afterAll(async () => {
    if (user) {
      await db.query('DELETE FROM users WHERE id = $1', [user.id]);
    }
    await db.end();
  });

  describe('GET /api/auth/me', () => {
    test('returns 401 without a token', async () => {
      await request(app).get('/api/auth/me').expect(401);
    });

    test('returns the caller profile without secret fields', async () => {
      const response = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${session.token}`)
        .expect(200);

      expect(response.body).toMatchObject({ id: user.id, email: EMAIL, username: USERNAME, email_verified: true });
      expect(response.body).not.toHaveProperty('password_hash');
      expect(response.body).not.toHaveProperty('private_key_encrypted');
    });

    test('rejects a token with no matching session', async () => {
      const jwt = require('jsonwebtoken');
      const orphan = jwt.sign({ userId: user.id, email: EMAIL, jti: 'no-such-session' }, process.env.JWT_SECRET);
      await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${orphan}`)
        .expect(401);
    });
  });

  describe('POST /api/auth/logout', () => {
    test('ends the session: the token stops working', async () => {
      const logout = await newSession(user);

      await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${logout.token}`)
        .expect(200);

      await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${logout.token}`)
        .expect(200);

      const after = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${logout.token}`)
        .expect(401);
      expect(after.body.error).toBe('Session has ended; please log in again');

      await request(app)
        .post('/api/auth/mfa/setup')
        .set('Authorization', `Bearer ${logout.token}`)
        .expect(401);
    });

    test("logging out one session leaves the user's other sessions working", async () => {
      const first = await newSession(user);
      const second = await newSession(user);

      await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${first.token}`)
        .expect(200);

      await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${second.token}`)
        .expect(200);
    });

    test('logout requires a token', async () => {
      await request(app).post('/api/auth/logout').expect(401);
    });
  });

  describe('session expiry', () => {
    test('a session idle for more than 30 minutes is logged out', async () => {
      const idle = await newSession(user);
      await db.query(
        "UPDATE sessions SET last_seen_at = NOW() - INTERVAL '31 minutes' WHERE jti = $1",
        [idle.jti]
      );

      await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${idle.token}`)
        .expect(401);
    });

    test('activity keeps a session alive', async () => {
      const active = await newSession(user);
      await db.query(
        "UPDATE sessions SET last_seen_at = NOW() - INTERVAL '29 minutes' WHERE jti = $1",
        [active.jti]
      );

      await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${active.token}`)
        .expect(200);

      // The request refreshed last_seen_at, so the session is no longer close to idle
      const row = await db.query(
        "SELECT last_seen_at > NOW() - INTERVAL '1 minute' AS fresh FROM sessions WHERE jti = $1",
        [active.jti]
      );
      expect(row.rows[0].fresh).toBe(true);
    });

    test('a session past its absolute expiry is rejected', async () => {
      const old = await newSession(user);
      await db.query("UPDATE sessions SET expires_at = NOW() - INTERVAL '1 minute' WHERE jti = $1", [old.jti]);

      await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${old.token}`)
        .expect(401);
    });
  });

  describe('password reset', () => {
    test('rejects an invalid email with 400', async () => {
      await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'not-an-email' })
        .expect(400);
    });

    test('answers the same way for unknown emails and sends nothing', async () => {
      const spy = jest.spyOn(mailer, 'sendPasswordResetEmail').mockResolvedValue('smtp');

      const response = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'nobody-here@example.com' })
        .expect(200);

      expect(response.body.message).toMatch(/If an account exists/);
      expect(spy).not.toHaveBeenCalled();
    });

    test('sends a link for a known email and stores only a hash of the token', async () => {
      const spy = jest.spyOn(mailer, 'sendPasswordResetEmail').mockResolvedValue('smtp');

      await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: EMAIL.toUpperCase() })
        .expect(200);

      expect(spy).toHaveBeenCalledTimes(1);
      const [sentTo, rawToken] = spy.mock.calls[0];
      expect(sentTo).toBe(EMAIL);
      expect(rawToken).toMatch(/^[0-9a-f]{64}$/);

      const stored = await db.query(
        'SELECT token_hash FROM password_reset_tokens WHERE user_id = $1 AND used_at IS NULL',
        [user.id]
      );
      expect(stored.rows).toHaveLength(1);
      expect(stored.rows[0].token_hash).toBe(hashToken(rawToken));
      expect(stored.rows[0].token_hash).not.toBe(rawToken);
    });

    test('rejects a bogus token with 400', async () => {
      await request(app)
        .post('/api/auth/reset-password')
        .send({ token: 'f'.repeat(64), password: NEW_PASSWORD })
        .expect(400);
    });

    test('rejects a short new password with 400', async () => {
      await request(app)
        .post('/api/auth/reset-password')
        .send({ token: 'anything', password: 'short' })
        .expect(400);
    });

    test('a valid token sets the new password, ends existing sessions, and works once', async () => {
      const before = await newSession(user);

      const spy = jest.spyOn(mailer, 'sendPasswordResetEmail').mockResolvedValue('smtp');
      await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: EMAIL })
        .expect(200);
      const rawToken = spy.mock.calls[0][1];

      await request(app)
        .post('/api/auth/reset-password')
        .send({ token: rawToken, password: NEW_PASSWORD })
        .expect(200);

      // Sessions opened before the reset are gone
      await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${before.token}`)
        .expect(401);

      await request(app)
        .post('/api/auth/login')
        .send({ email: EMAIL, password: NEW_PASSWORD })
        .expect(200);

      const reused = await request(app)
        .post('/api/auth/reset-password')
        .send({ token: rawToken, password: 'AnotherPass789!' })
        .expect(400);
      expect(reused.body.error).toBe('Invalid or expired reset token');
    });

    test('an expired token is rejected', async () => {
      await db.query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, NOW() - INTERVAL '1 minute')`,
        [user.id, hashToken('expired-token-value')]
      );

      await request(app)
        .post('/api/auth/reset-password')
        .send({ token: 'expired-token-value', password: NEW_PASSWORD })
        .expect(400);
    });
  });
});
