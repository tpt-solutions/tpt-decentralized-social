const express = require('express');
const { db } = require('../config/database');
const { hashPassword, verifyPassword, generateJWT, generateCryptoKeys } = require('../utils/auth');

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[A-Za-z0-9_]{3,30}$/;
const MIN_PASSWORD_LENGTH = 8;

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
      `INSERT INTO users (email, password_hash, username, public_key, private_key_encrypted, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
       RETURNING id`,
      [normalizedEmail, passwordHash, username, publicKey, privateKey]
    );

    const userId = result.rows[0].id;
    const token = generateJWT({ userId, email: normalizedEmail });

    return res.status(201).json({ token, userId, publicKey });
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

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};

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

    const token = generateJWT({ userId: user.id, email: user.email });
    return res.status(200).json({ token, userId: user.id, publicKey: user.public_key });
  } catch (err) {
    console.error('Login failed:', err);
    return res.status(500).json({ error: 'Login failed' });
  }
});

module.exports = router;
