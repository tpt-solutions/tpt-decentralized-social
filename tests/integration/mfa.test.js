/**
 * Multi-factor authentication integration tests
 * Runs against the real test database (see .env.test) through the Express app.
 * Each scenario uses its own account so the login rate limit (5 per 15 minutes per email) is not hit.
 */

const request = require('supertest');
const { db, createTables } = require('../../config/database');
const app = require('../../app');
const totp = require('../../utils/totp');
const { issueSession } = require('../../utils/auth');
const { createTestUser } = require('../helpers/testHelpers');

const PASSWORD = 'MfaPassword123!';
const ACCOUNTS = {
  flow: { email: 'mfa-flow@example.com', username: 'mfaflow' },
  login: { email: 'mfa-login@example.com', username: 'mfalogin' },
  recovery: { email: 'mfa-recovery@example.com', username: 'mfarecovery' }
};

const currentStep = () => Math.floor(Date.now() / 1000 / totp.STEP_SECONDS);

async function signedIn(account) {
  const user = await createTestUser({ ...account, password: PASSWORD });
  const token = await issueSession({ userId: user.id, email: user.email });
  return { user, token };
}

describe('Multi-factor authentication', () => {
  beforeAll(async () => {
    await db.connect();
    await createTables();
    // Accounts from earlier runs (the tests create several)
    await db.query("DELETE FROM users WHERE email LIKE 'mfa-%@example.com'");
  });

  afterAll(async () => {
    await db.query("DELETE FROM users WHERE email LIKE 'mfa-%@example.com'");
    await db.end();
  });

  describe('enrolment', () => {
    test('setup returns a secret and an authenticator URI, but does not enable MFA', async () => {
      const { user, token } = await signedIn(ACCOUNTS.flow);

      const res = await request(app)
        .post('/api/auth/mfa/setup')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(res.body.otpauthUri).toMatch(/^otpauth:\/\/totp\//);

      const row = await db.query('SELECT mfa_enabled, mfa_secret_encrypted FROM users WHERE id = $1', [user.id]);
      expect(row.rows[0].mfa_enabled).toBe(false);
      // The secret is stored encrypted, never as the base32 text
      expect(row.rows[0].mfa_secret_encrypted).not.toContain(res.body.secret);
    });

    test('enable rejects a wrong code', async () => {
      const { token } = await signedIn({ email: 'mfa-wrong@example.com', username: 'mfawrong' });
      await request(app).post('/api/auth/mfa/setup').set('Authorization', `Bearer ${token}`).expect(200);
      await request(app)
        .post('/api/auth/mfa/enable')
        .set('Authorization', `Bearer ${token}`)
        .send({ code: '000000' })
        .expect(400);
    });

    test('enable with a correct code turns MFA on and returns recovery codes once', async () => {
      const { token } = await signedIn({ email: 'mfa-enable@example.com', username: 'mfaenable' });
      const setup = await request(app).post('/api/auth/mfa/setup').set('Authorization', `Bearer ${token}`).expect(200);

      const res = await request(app)
        .post('/api/auth/mfa/enable')
        .set('Authorization', `Bearer ${token}`)
        .send({ code: totp.codeAt(setup.body.secret, currentStep()) })
        .expect(200);

      expect(res.body.recoveryCodes).toHaveLength(8);
      expect(res.body.recoveryCodes[0]).toMatch(/^[0-9a-f]{5}-[0-9a-f]{5}$/);

      await request(app).post('/api/auth/mfa/setup').set('Authorization', `Bearer ${token}`).expect(409);
    });
  });

  describe('login with MFA', () => {
    let secret;
    let recoveryCodes;

    beforeAll(async () => {
      const { token } = await signedIn(ACCOUNTS.login);
      const setup = await request(app).post('/api/auth/mfa/setup').set('Authorization', `Bearer ${token}`);
      secret = setup.body.secret;
      const enable = await request(app)
        .post('/api/auth/mfa/enable')
        .set('Authorization', `Bearer ${token}`)
        .send({ code: totp.codeAt(secret, currentStep()) });
      recoveryCodes = enable.body.recoveryCodes;
    });

    test('password alone is not enough', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: ACCOUNTS.login.email, password: PASSWORD })
        .expect(401);
      expect(res.body.mfaRequired).toBe(true);
    });

    test('a wrong code is refused', async () => {
      await request(app)
        .post('/api/auth/login')
        .send({ email: ACCOUNTS.login.email, password: PASSWORD, code: '111111' })
        .expect(401);
    });

    test('a current code logs in, and the same code cannot be used twice', async () => {
      // The enrolment code used the current step, so log in with the next step's code
      const code = totp.codeAt(secret, currentStep() + 1);

      await request(app)
        .post('/api/auth/login')
        .send({ email: ACCOUNTS.login.email, password: PASSWORD, code })
        .expect(200);

      await request(app)
        .post('/api/auth/login')
        .send({ email: ACCOUNTS.login.email, password: PASSWORD, code })
        .expect(401);
    });

    test('disable needs a valid code, and works with a recovery code', async () => {
      const { token } = await signedIn({ email: 'mfa-disable@example.com', username: 'mfadisable' });
      const setup = await request(app).post('/api/auth/mfa/setup').set('Authorization', `Bearer ${token}`);
      const enable = await request(app)
        .post('/api/auth/mfa/enable')
        .set('Authorization', `Bearer ${token}`)
        .send({ code: totp.codeAt(setup.body.secret, currentStep()) });

      await request(app)
        .post('/api/auth/mfa/disable')
        .set('Authorization', `Bearer ${token}`)
        .send({ code: '999999' })
        .expect(400);

      await request(app)
        .post('/api/auth/mfa/disable')
        .set('Authorization', `Bearer ${token}`)
        .send({ code: enable.body.recoveryCodes[0] })
        .expect(200);

      // Disabled: password alone works again
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'mfa-disable@example.com', password: PASSWORD })
        .expect(200);
    });
  });

  describe('recovery codes', () => {
    test('a recovery code logs in once, then is spent', async () => {
      const { token } = await signedIn(ACCOUNTS.recovery);
      const setup = await request(app).post('/api/auth/mfa/setup').set('Authorization', `Bearer ${token}`);
      const enable = await request(app)
        .post('/api/auth/mfa/enable')
        .set('Authorization', `Bearer ${token}`)
        .send({ code: totp.codeAt(setup.body.secret, currentStep()) });
      const code = enable.body.recoveryCodes[1];

      await request(app)
        .post('/api/auth/login')
        .send({ email: ACCOUNTS.recovery.email, password: PASSWORD, code })
        .expect(200);

      await request(app)
        .post('/api/auth/login')
        .send({ email: ACCOUNTS.recovery.email, password: PASSWORD, code })
        .expect(401);
    });
  });
});
