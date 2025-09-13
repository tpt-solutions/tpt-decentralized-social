const { db } = require('../config/database');
const { verifyJWT } = require('../utils/auth');

const postsRoutes = {};

// GET /api/posts
postsRoutes['GET /api/posts'] = async (req, res) => {
  // Check authentication
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'No token provided' }));
    return;
  }

  try {
    const token = authHeader.substring(7);
    const decoded = verifyJWT(token);

    const query = `
      SELECT p.*, u.username as author_name
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.user_id = $1 OR p.is_public = true
      ORDER BY p.created_at DESC
      LIMIT 50
    `;
    const result = await db.query(query, [decoded.userId]);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(result.rows));
  } catch (err) {
    console.error(err);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Failed to load posts' }));
  }
};

// POST /api/posts
postsRoutes['POST /api/posts'] = async (req, res) => {
  // Check authentication
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'No token provided' }));
    return;
  }

  // Parse JSON body
  if (req.headers['content-type'] === 'application/json') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });
    req.on('end', async () => {
      try {
        req.body = JSON.parse(body);
        const token = authHeader.substring(7);
        const decoded = verifyJWT(token);

        const { content, isPublic } = req.body;

        const query = `
          INSERT INTO posts (user_id, content, is_public, created_at)
          VALUES ($1, $2, $3, NOW())
          RETURNING *
        `;
        const values = [decoded.userId, content, isPublic || false];
        const result = await db.query(query, values);

        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result.rows[0]));
      } catch (err) {
        console.error(err);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Failed to create post' }));
      }
    });
  } else {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Content-Type must be application/json' }));
  }
};

module.exports = postsRoutes;
