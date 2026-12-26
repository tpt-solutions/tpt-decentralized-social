const express = require('express');
const { db } = require('../config/database');
const { authenticate } = require('../utils/auth');
const { requirePermission } = require('../middleware/permissions');
const { ENTITLED_STATUSES, ENTITLED_PERIOD_SQL } = require('../utils/plans');

// Refund decisions are due this many days after a transfer is seen
const REFUND_DAYS = 14;

const router = express.Router();

const MAX_PAGE_SIZE = 100;

// Every admin route requires a live session and the matching permission
router.use(authenticate);

// GET /api/admin/users?limit=50&offset=0
router.get('/users', requirePermission('users:read'), async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), MAX_PAGE_SIZE);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);

  try {
    const result = await db.query(
      `SELECT id, username, email, role, email_verified, created_at
       FROM users ORDER BY id LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    return res.status(200).json({ users: result.rows, limit, offset });
  } catch (err) {
    console.error('Failed to list users:', err);
    return res.status(500).json({ error: 'Failed to list users' });
  }
});

// GET /api/admin/crypto/unmatched?limit=50&offset=0
// Open transfers to the merchant address that did not match a purchase. Each needs a
// decision (refund or dismiss) within REFUND_DAYS of being seen.
router.get('/crypto/unmatched', requirePermission('payments:read'), async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), MAX_PAGE_SIZE);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
  try {
    const result = await db.query(
      `SELECT id, block_number, payer_address, amount_units, seen_at,
              seen_at + ($3 || ' days')::interval AS due_by
       FROM crypto_transfers
       WHERE intent_id IS NULL AND resolution IS NULL
       ORDER BY seen_at, block_number LIMIT $1 OFFSET $2`,
      [limit, offset, String(REFUND_DAYS)]
    );
    return res.status(200).json({ transfers: result.rows, limit, offset });
  } catch (err) {
    console.error('Failed to list unmatched transfers:', err);
    return res.status(500).json({ error: 'Failed to list unmatched transfers' });
  }
});

const TX_HASH_RE = /^0x[0-9a-fA-F]{64}$/;

// POST /api/admin/crypto/transfers/:id/resolve  body: { action: 'refunded' | 'dismissed', refundTxHash? }
// Records the decision. The refund itself is sent from the merchant wallet by hand;
// this endpoint records the transaction hash of that refund.
router.post('/crypto/transfers/:id/resolve', requirePermission('payments:manage'), async (req, res) => {
  const id = String(req.params.id);
  const { action, refundTxHash } = req.body || {};
  if (action !== 'refunded' && action !== 'dismissed') {
    return res.status(400).json({ error: "action must be 'refunded' or 'dismissed'" });
  }
  if (action === 'refunded' && (typeof refundTxHash !== 'string' || !TX_HASH_RE.test(refundTxHash))) {
    return res.status(400).json({ error: 'refundTxHash is required for a refund' });
  }
  try {
    const result = await db.query(
      `UPDATE crypto_transfers
       SET resolution = $2, refund_tx_hash = $3, resolved_at = NOW(), resolved_by = $4
       WHERE id = $1 AND intent_id IS NULL AND resolution IS NULL
       RETURNING id, resolution, refund_tx_hash, resolved_at`,
      [id, action, action === 'refunded' ? refundTxHash : null, req.user.userId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No open unmatched transfer with that id' });
    }
    return res.status(200).json(result.rows[0]);
  } catch (err) {
    console.error('Failed to resolve transfer:', err);
    return res.status(500).json({ error: 'Failed to resolve transfer' });
  }
});

// GET /api/admin/analytics - aggregate counts only; no per-user data is returned
router.get('/analytics', requirePermission('users:read'), async (req, res) => {
  try {
    const [users, posts, plans] = await Promise.all([
      db.query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE email_verified)::int AS verified,
                COUNT(*) FILTER (WHERE mfa_enabled)::int AS mfa_enabled,
                COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::int AS new_last_30_days
         FROM users`
      ),
      db.query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE is_public)::int AS public
         FROM posts`
      ),
      // Latest entitled subscription per user, the same rule as utils/plans.js currentPlan()
      db.query(
        `SELECT plan, COUNT(*)::int AS users FROM (
           SELECT DISTINCT ON (user_id) user_id, plan
           FROM subscriptions WHERE status = ANY($1) AND ${ENTITLED_PERIOD_SQL}
           ORDER BY user_id, updated_at DESC
         ) latest
         GROUP BY plan`,
        [ENTITLED_STATUSES]
      )
    ]);

    const u = users.rows[0];
    const planCounts = { free: 0, basic: 0, pro: 0, enterprise: 0 };
    for (const row of plans.rows) planCounts[row.plan] = row.users;
    // Accounts with no entitled subscription are on Free
    const entitledUsers = Object.values(planCounts).reduce((sum, n) => sum + n, 0);
    planCounts.free += u.total - entitledUsers;

    return res.status(200).json({
      users: { total: u.total, verified: u.verified, mfaEnabled: u.mfa_enabled, newLast30Days: u.new_last_30_days },
      posts: posts.rows[0],
      plans: planCounts
    });
  } catch (err) {
    console.error('Failed to load analytics:', err);
    return res.status(500).json({ error: 'Failed to load analytics' });
  }
});

module.exports = router;
