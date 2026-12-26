const express = require('express');
const { db } = require('../config/database');
const { authenticate, verifyPassword } = require('../utils/auth');
const { ENTITLED_STATUSES } = require('../utils/plans');
const { encrypt } = require('../utils/secretBox');
const { generateDidKeyPair, didDocument } = require('../utils/did');

const router = express.Router();

// Every account route requires a live session
router.use(authenticate);

// GET /api/account/export - everything the service holds about the caller.
// Secrets (password hash, private key, MFA secret, recovery codes, sessions)
// are deliberately left out.
router.get('/export', async (req, res) => {
  const userId = req.user.userId;
  try {
    const profile = await db.query(
      `SELECT id, email, username, role, public_key, email_verified, mfa_enabled, created_at
       FROM users WHERE id = $1`,
      [userId]
    );
    if (profile.rows.length === 0) {
      return res.status(401).json({ error: 'User not found' });
    }

    const [posts, subscriptions, payments, cryptoPurchases] = await Promise.all([
      db.query(
        `SELECT content, content_hash, is_public, tags, created_at
         FROM posts WHERE user_id = $1 ORDER BY created_at`,
        [userId]
      ),
      db.query(
        `SELECT plan, status, stripe_subscription_id, created_at, updated_at
         FROM subscriptions WHERE user_id = $1 ORDER BY created_at`,
        [userId]
      ),
      db.query(
        `SELECT amount, currency, status, created_at
         FROM payments WHERE user_id = $1 ORDER BY created_at`,
        [userId]
      ),
      db.query(
        `SELECT plan, status, amount_units, tx_hash, created_at, paid_at
         FROM crypto_intents WHERE user_id = $1 ORDER BY created_at`,
        [userId]
      )
    ]);

    res.set('Content-Disposition', 'attachment; filename="account-export.json"');
    return res.status(200).json({
      exportedAt: new Date().toISOString(),
      account: profile.rows[0],
      posts: posts.rows,
      subscriptions: subscriptions.rows,
      payments: payments.rows,
      cryptoPurchases: cryptoPurchases.rows
    });
  } catch (err) {
    console.error('Failed to export account:', err);
    return res.status(500).json({ error: 'Failed to export account' });
  }
});

// DELETE /api/account  body: { password }
// Permanently deletes the account. Posts and subscriptions are removed; sessions,
// tokens and recovery codes go by cascade. Payment records are kept for accounting
// with the user link cleared.
router.delete('/', async (req, res) => {
  const { password } = req.body || {};
  if (typeof password !== 'string' || password.length === 0) {
    return res.status(400).json({ error: 'Password is required to delete the account' });
  }

  const userId = req.user.userId;
  try {
    const user = await db.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
    if (user.rows.length === 0) {
      return res.status(401).json({ error: 'User not found' });
    }
    if (!(await verifyPassword(password, user.rows[0].password_hash))) {
      return res.status(403).json({ error: 'Password is incorrect' });
    }

    // Stripe subscriptions are cancelled at Stripe, which this route does not call, so
    // they must be cancelled first. Crypto periods need no external action and end with
    // the account.
    const paid = await db.query(
      `SELECT 1 FROM subscriptions
       WHERE user_id = $1 AND status = ANY($2) AND stripe_subscription_id IS NOT NULL LIMIT 1`,
      [userId, ENTITLED_STATUSES]
    );
    if (paid.rows.length > 0) {
      return res.status(409).json({ error: 'Cancel your paid subscription before deleting your account' });
    }

    // One statement, so either every change applies or none does
    await db.query(
      `WITH removed_posts AS (
         DELETE FROM posts WHERE user_id = $1 RETURNING id, cid
       ), queued_unpins AS (
         INSERT INTO ipfs_jobs (kind, cid)
         SELECT 'unpin', cid FROM removed_posts WHERE cid IS NOT NULL
         RETURNING id
       ), removed_subscriptions AS (
         DELETE FROM subscriptions WHERE user_id = $1 RETURNING id
       ), removed_purchases AS (
         DELETE FROM crypto_intents WHERE user_id = $1 RETURNING id
       ), detached_payments AS (
         UPDATE payments SET user_id = NULL WHERE user_id = $1 RETURNING id
       )
       DELETE FROM users WHERE id = $1 RETURNING id`,
      [userId]
    );
    return res.status(200).json({ deleted: true });
  } catch (err) {
    console.error('Failed to delete account:', err);
    return res.status(500).json({ error: 'Failed to delete account' });
  }
});

// GET /api/account/did - the caller's decentralized identifier (did:key, Ed25519).
// The key pair is created on first request. Only the public DID document is returned;
// the private key is stored encrypted and never leaves the server through this API.
router.get('/did', async (req, res) => {
  const userId = req.user.userId;
  try {
    let row = await db.query('SELECT did FROM users WHERE id = $1', [userId]);
    if (row.rows.length === 0) {
      return res.status(401).json({ error: 'User not found' });
    }

    if (!row.rows[0].did) {
      const { did, privateKeyDer } = generateDidKeyPair();
      // Only set the DID if none exists yet, so two concurrent requests agree on one
      await db.query(
        `UPDATE users SET did = $2, did_private_key_encrypted = $3
         WHERE id = $1 AND did IS NULL`,
        [userId, did, encrypt(privateKeyDer)]
      );
      row = await db.query('SELECT did FROM users WHERE id = $1', [userId]);
    }

    const did = row.rows[0].did;
    return res.status(200).json({ did, didDocument: didDocument(did) });
  } catch (err) {
    console.error('Failed to load DID:', err);
    return res.status(500).json({ error: 'Failed to load DID' });
  }
});

module.exports = router;
