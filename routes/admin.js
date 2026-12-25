const express = require('express');
const { db } = require('../config/database');
const { authenticate } = require('../utils/auth');
const { requirePermission } = require('../middleware/permissions');
const { ENTITLED_STATUSES, ENTITLED_PERIOD_SQL } = require('../utils/plans');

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
// Transfers to the merchant address that did not match a purchase (wrong amount, wrong
// payer, expired quote). Each needs a manual look before anything is refunded.
router.get('/crypto/unmatched', requirePermission('payments:read'), async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), MAX_PAGE_SIZE);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
  try {
    const result = await db.query(
      `SELECT id, block_number, payer_address, amount_units, seen_at
       FROM crypto_transfers WHERE intent_id IS NULL
       ORDER BY block_number DESC LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    return res.status(200).json({ transfers: result.rows, limit, offset });
  } catch (err) {
    console.error('Failed to list unmatched transfers:', err);
    return res.status(500).json({ error: 'Failed to list unmatched transfers' });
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
    const planCounts = { basic: 0, pro: 0, enterprise: 0 };
    for (const row of plans.rows) planCounts[row.plan] = row.users;
    // Accounts with no entitled subscription are on Basic
    const entitledUsers = Object.values(planCounts).reduce((sum, n) => sum + n, 0);
    planCounts.basic += u.total - entitledUsers;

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
