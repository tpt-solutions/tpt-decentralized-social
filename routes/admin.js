const express = require('express');
const { db } = require('../config/database');
const { authenticate } = require('../utils/auth');
const { requirePermission } = require('../middleware/permissions');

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

module.exports = router;
