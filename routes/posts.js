const crypto = require('crypto');
const express = require('express');
const { db } = require('../config/database');
const { authenticate } = require('../utils/auth');
const { PLANS, currentPlan } = require('../utils/plans');
const { readIpfsConfig, pinContent } = require('../utils/ipfs');
const { enqueuePin } = require('../utils/ipfsJobs');

const router = express.Router();

const MAX_CONTENT_LENGTH = 5000;
const MAX_TAGS = 10;

/**
 * Validate post input.
 * @returns {string|null} Error message, or null if valid
 */
function validatePost({ content, isPublic, tags }) {
  if (typeof content !== 'string' || content.trim().length === 0) {
    return 'Content is required';
  }
  if (content.length > MAX_CONTENT_LENGTH) {
    return `Content must be at most ${MAX_CONTENT_LENGTH} characters`;
  }
  if (isPublic !== undefined && typeof isPublic !== 'boolean') {
    return 'isPublic must be a boolean';
  }
  if (tags !== undefined) {
    if (!Array.isArray(tags) || tags.length > MAX_TAGS || !tags.every(t => typeof t === 'string')) {
      return `tags must be an array of up to ${MAX_TAGS} strings`;
    }
  }
  return null;
}

// Every post route requires a valid Bearer token
router.use(authenticate);

// GET /api/posts - the caller's own posts plus public posts from everyone
router.get('/', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT p.*, u.username AS author_name
       FROM posts p
       JOIN users u ON p.user_id = u.id
       WHERE p.user_id = $1 OR p.is_public = true
       ORDER BY p.created_at DESC
       LIMIT 50`,
      [req.user.userId]
    );
    return res.status(200).json(result.rows);
  } catch (err) {
    console.error('Failed to load posts:', err);
    return res.status(500).json({ error: 'Failed to load posts' });
  }
});

// POST /api/posts
router.post('/', async (req, res) => {
  const { content, isPublic = false, tags = [] } = req.body || {};

  const problem = validatePost({ content, isPublic, tags });
  if (problem) {
    return res.status(400).json({ error: problem });
  }

  try {
    const { plan } = await currentPlan(req.user.userId);
    const postLimit = PLANS[plan].postLimit;

    const contentHash = crypto.createHash('sha256').update(content, 'utf8').digest('hex');
    // The limit check and the insert are one statement, so the count cannot be
    // stale when it is read. Unlimited plans pass a NULL limit.
    const result = await db.query(
      `INSERT INTO posts (user_id, content, content_hash, is_public, tags, created_at, updated_at)
       SELECT $1, $2, $3, $4, $5, NOW(), NOW()
       WHERE $6::int IS NULL
          OR (SELECT COUNT(*) FROM posts WHERE user_id = $1) < $6::int
       RETURNING *`,
      [req.user.userId, content, contentHash, isPublic, JSON.stringify(tags), postLimit]
    );
    if (result.rows.length === 0) {
      return res.status(402).json({
        error: `The ${PLANS[plan].name} plan allows ${postLimit} posts. Upgrade to Pro for unlimited posts.`,
        plan,
        postLimit
      });
    }
    let post = result.rows[0];

    // Pin after the insert, so a post rejected by the plan limit is never pinned.
    // Best effort: if IPFS is down, the post is saved without a CID.
    const ipfs = readIpfsConfig();
    if (ipfs) {
      try {
        const cid = await pinContent(content, { apiUrl: ipfs.apiUrl });
        const updated = await db.query(
          'UPDATE posts SET cid = $2 WHERE id = $1 RETURNING *',
          [post.id, cid]
        );
        post = updated.rows[0];
      } catch (err) {
        console.error('IPFS pinning failed; queued for retry:', err.message);
        await enqueuePin(db, post.id);
      }
    }
    return res.status(201).json(post);
  } catch (err) {
    console.error('Failed to create post:', err);
    return res.status(500).json({ error: 'Failed to create post' });
  }
});

module.exports = router;
