const crypto = require('crypto');
const express = require('express');
const { db } = require('../config/database');
const {
  hashPassword,
  verifyPassword,
  generateCryptoKeys,
  authenticate,
  issueSession,
  revokeSession,
  endAllSessions,
  hashToken
} = require('../utils/auth');
const { authLimiter, createRateLimiter } = require('../middleware/rateLimit');
const mailer = require('../utils/mailer');
const { encrypt } = require('../utils/secretBox');
const { verifySecondFactor } = require('../utils/mfa');
const mfaRoutes = require('./mfa');

const router = express.Router();

// /api/auth/mfa/setup, /enable, /disable
router.use('/mfa', mfaRoutes);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[A-Za-z0-9_]{3,30}$/;
const MIN_PASSWORD_LENGTH = 8;

const RESET_TOKEN_TTL_SECONDS = 60 * 60;        // 1 hour
const VERIFY_TOKEN_TTL_SECONDS = 24 * 60 * 60;  // 24 hours

// One-time tokens live in these tables only (never interpolate other names)
const TOKEN_TABLES = {
  RESET: 'password_reset_tokens',
  VERIFY: 'email_verification_tokens'
};

// Per IP and address, so email cannot be flooded
const forgotPasswordLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
  keyGenerator: req => `forgot:${req.ip}:${req.body && req.body.email}`,
  message: 'Too many password reset requests, please try again later'
});

const resendVerificationLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
  keyGenerator: req => `resend:${req.ip}:${req.body && req.body.email}`,
  message: 'Too many verification emails requested, please try again later'
});

/**
 * Create a one-time token, replacing any unused one of the same kind for this user.
 * Expiry is set by the database clock, so it matches the NOW() checks in consumeOneTimeToken.
 * @returns {Promise<string>} The raw token to email (only its hash is stored)
 */
async function issueOneTimeToken(table, userId, ttlSeconds) {
  const tableName = Object.values(TOKEN_TABLES).find(t => t === table);
  if (!tableName) throw new Error(`Unknown token table: ${table}`);

  const token = crypto.randomBytes(32).toString('hex');
  await db.query(`DELETE FROM ${tableName} WHERE user_id = $1 AND used_at IS NULL`, [userId]);
  await db.query(
    `INSERT INTO ${tableName} (user_id, token_hash, expires_at)
     VALUES ($1, $2, NOW() + ($3 * INTERVAL '1 second'))`,
    [userId, hashToken(token), ttlSeconds]
  );
  return token;
}

/**
 * Claim a token so it can only be used once, even under concurrent requests.
 * @returns {Promise<number|null>} The user id the token belongs to, or null if invalid/used/expired
 */
async function consumeOneTimeToken(table, token) {
  const tableName = Object.values(TOKEN_TABLES).find(t => t === table);
  if (!tableName) throw new Error(`Unknown token table: ${table}`);

  const claimed = await db.query(
    `UPDATE ${tableName} SET used_at = NOW()
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
     RETURNING user_id`,
    [hashToken(token)]
  );
  return claimed.rows.length > 0 ? claimed.rows[0].user_id : null;
}

/**
 * Validate registration input.
 * @returns {string|null} Error message, or null if valid
 */
function validateRegistration({ email, password, username }) {
  if (typeof email !== 'string' || !EMAIL_RE.test(email)) {
    return 'Invalid email address';
  }
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Invalid password: must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  if (typeof username !== 'string' || !USERNAME_RE.test(username)) {
    return 'Invalid username: use 3-30 letters, numbers or underscores';
  }
  return null;
}

// POST /api/auth/register
// No token is issued until the email address is verified.
router.post('/register', async (req, res) => {
  const { email, password, username } = req.body || {};

  const problem = validateRegistration({ email, password, username });
  if (problem) {
    return res.status(400).json({ error: problem });
  }

  const normalizedEmail = email.trim().toLowerCase();

  try {
    const passwordHash = await hashPassword(password);
    const { publicKey, privateKey } = generateCryptoKeys();

    const result = await db.query(
      `INSERT INTO users (email, password_hash, username, public_key, private_key_encrypted, email_verified, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, FALSE, NOW(), NOW())
       RETURNING id`,
      [normalizedEmail, passwordHash, username, publicKey, encrypt(privateKey)]
    );
    const userId = result.rows[0].id;

    try {
      const verifyToken = await issueOneTimeToken(TOKEN_TABLES.VERIFY, userId, VERIFY_TOKEN_TTL_SECONDS);
      await mailer.sendEmailVerificationEmail(normalizedEmail, verifyToken);
    } catch (mailErr) {
      // The account exists; the user can request another link
      console.error('Sending verification email failed:', mailErr);
    }

    return res.status(201).json({
      userId,
      publicKey,
      emailVerificationRequired: true,
      message: 'Check your email to verify your address before logging in'
    });
  } catch (err) {
    // 23505 = unique_violation
    if (err && err.code === '23505') {
      const conflictOnUsername = typeof err.constraint === 'string' && err.constraint.includes('username');
      return res.status(409).json({
        error: conflictOnUsername
          ? 'Username already taken'
          : 'An account with this email already exists'
      });
    }
    console.error('Registration failed:', err);
    return res.status(500).json({ error: 'Registration failed' });
  }
});

// POST /api/auth/login (rate limited per IP and email)
router.post('/login', authLimiter, async (req, res) => {
  const { email, password, code } = req.body || {};

  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  try {
    const result = await db.query('SELECT * FROM users WHERE email = $1', [email.trim().toLowerCase()]);

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = result.rows[0];
    const isValidPassword = await verifyPassword(password, user.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Only reached with the correct password, so this does not reveal accounts to strangers
    if (!user.email_verified) {
      return res.status(403).json({
        error: 'Email not verified. Check your inbox for the verification link, or request a new one.'
      });
    }

    // Second factor, when the account has MFA on
    if (user.mfa_enabled) {
      if (typeof code !== 'string' || code.length === 0) {
        return res.status(401).json({ error: 'Multi-factor code required', mfaRequired: true });
      }
      if (!(await verifySecondFactor(user, code))) {
        return res.status(401).json({ error: 'Invalid multi-factor code', mfaRequired: true });
      }
    }

    const token = await issueSession({ userId: user.id, email: user.email });
    return res.status(200).json({ token, userId: user.id, publicKey: user.public_key });
  } catch (err) {
    console.error('Login failed:', err);
    return res.status(500).json({ error: 'Login failed' });
  }
});

// POST /api/auth/verify-email
router.post('/verify-email', async (req, res) => {
  const { token } = req.body || {};
  if (typeof token !== 'string' || token.length === 0) {
    return res.status(400).json({ error: 'Verification token is required' });
  }

  try {
    const userId = await consumeOneTimeToken(TOKEN_TABLES.VERIFY, token);
    if (userId === null) {
      return res.status(400).json({ error: 'Invalid or expired verification link' });
    }

    await db.query('UPDATE users SET email_verified = TRUE, updated_at = NOW() WHERE id = $1', [userId]);
    return res.status(200).json({ message: 'Email verified. You can now log in.' });
  } catch (err) {
    console.error('Email verification failed:', err);
    return res.status(500).json({ error: 'Email verification failed' });
  }
});

// POST /api/auth/resend-verification
// Same answer whether or not an unverified account exists for the address.
router.post('/resend-verification', resendVerificationLimiter, async (req, res) => {
  const { email } = req.body || {};
  const generic = { message: 'If an unverified account exists for that email, a new link has been sent' };

  if (typeof email !== 'string' || !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Invalid email address' });
  }

  try {
    const user = await db.query(
      'SELECT id, email FROM users WHERE email = $1 AND email_verified = FALSE',
      [email.trim().toLowerCase()]
    );
    if (user.rows.length > 0) {
      const { id, email: userEmail } = user.rows[0];
      const token = await issueOneTimeToken(TOKEN_TABLES.VERIFY, id, VERIFY_TOKEN_TTL_SECONDS);
      await mailer.sendEmailVerificationEmail(userEmail, token);
    }
  } catch (err) {
    console.error('Resend verification failed:', err);
  }

  return res.status(200).json(generic);
});

// GET /api/auth/me
router.get('/me', authenticate, async (req, res) => {
  try {
    const result = await db.query(
      'SELECT id, email, username, role, email_verified, public_key, created_at FROM users WHERE id = $1',
      [req.user.userId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.status(200).json(result.rows[0]);
  } catch (err) {
    console.error('Failed to load profile:', err);
    return res.status(500).json({ error: 'Failed to load profile' });
  }
});

// POST /api/auth/logout - ends this session
router.post('/logout', authenticate, async (req, res) => {
  try {
    await revokeSession(req.user.jti);
    return res.status(200).json({ message: 'Logged out' });
  } catch (err) {
    console.error('Logout failed:', err);
    return res.status(500).json({ error: 'Logout failed' });
  }
});

// POST /api/auth/forgot-password
// Always answers the same way, so the response does not reveal which emails are registered.
router.post('/forgot-password', forgotPasswordLimiter, async (req, res) => {
  const { email } = req.body || {};
  const generic = { message: 'If an account exists for that email, a reset link has been sent' };

  if (typeof email !== 'string' || !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Invalid email address' });
  }

  try {
    const user = await db.query('SELECT id, email FROM users WHERE email = $1', [email.trim().toLowerCase()]);
    if (user.rows.length > 0) {
      const { id, email: userEmail } = user.rows[0];
      const token = await issueOneTimeToken(TOKEN_TABLES.RESET, id, RESET_TOKEN_TTL_SECONDS);
      await mailer.sendPasswordResetEmail(userEmail, token);
    }
  } catch (err) {
    // Logged, but the caller still gets the generic answer
    console.error('Forgot-password failed:', err);
  }

  return res.status(200).json(generic);
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req, res) => {
  const { token, password } = req.body || {};

  if (typeof token !== 'string' || token.length === 0) {
    return res.status(400).json({ error: 'Reset token is required' });
  }
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ error: `Invalid password: must be at least ${MIN_PASSWORD_LENGTH} characters` });
  }

  try {
    const userId = await consumeOneTimeToken(TOKEN_TABLES.RESET, token);
    if (userId === null) {
      return res.status(400).json({ error: 'Invalid or expired reset token' });
    }

    const passwordHash = await hashPassword(password);
    await db.query(
      'UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2',
      [passwordHash, userId]
    );
    // Anyone signed in with the old password loses access
    await endAllSessions(userId);

    return res.status(200).json({ message: 'Password has been reset' });
  } catch (err) {
    console.error('Reset-password failed:', err);
    return res.status(500).json({ error: 'Password reset failed' });
  }
});

module.exports = router;
