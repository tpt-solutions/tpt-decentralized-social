/**
 * Main Routes Aggregator
 * Combines all route modules into a single Express application
 */

const express = require('express');
const router = express.Router();

// Import route modules
const authRoutes = require('./auth');
const postsRoutes = require('./posts');
const healthRoutes = require('./health');

// Mount route modules
router.use('/auth', authRoutes);
router.use('/posts', postsRoutes);
router.use('/health', healthRoutes);

// Legacy health check (for backward compatibility)
router.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    message: 'Use /health/detailed for comprehensive health check'
  });
});

// Dashboard route (serve HTML file)
router.get('/dashboard', (req, res) => {
  const path = require('path');
  const fs = require('fs').promises;

  const dashboardPath = path.join(__dirname, '..', 'views', 'dashboard.html');

  fs.readFile(dashboardPath, 'utf8')
    .then(data => {
      res.setHeader('Content-Type', 'text/html');
      res.send(data);
    })
    .catch(err => {
      console.error('Error reading dashboard file:', err);
      res.status(404).json({ error: 'Dashboard not found' });
    });
});

// User profile route
router.get('/user/profile', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'No token provided' });
    }

    const { verifyJWT } = require('../utils/auth');
    const { db } = require('../config/database');
    const token = authHeader.substring(7);
    const decoded = verifyJWT(token);

    const query = 'SELECT id, username, email, created_at FROM users WHERE id = $1';
    const result = await db.query(query, [decoded.userId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error loading user profile:', err);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

// API documentation endpoint
router.get('/docs', (req, res) => {
  const apiDocs = {
    title: 'TPT Decentralized Social Network API',
    version: '1.0.0',
    endpoints: {
      auth: {
        register: 'POST /api/auth/register',
        login: 'POST /api/auth/login',
        logout: 'POST /api/auth/logout',
        profile: 'GET /api/auth/me'
      },
      posts: {
        create: 'POST /api/posts',
        list: 'GET /api/posts',
        get: 'GET /api/posts/:id',
        update: 'PUT /api/posts/:id',
        delete: 'DELETE /api/posts/:id'
      },
      health: {
        basic: 'GET /api/health',
        detailed: 'GET /api/health/detailed',
        database: 'GET /api/health/database',
        cache: 'GET /api/health/cache',
        metrics: 'GET /api/health/metrics'
      }
    },
    timestamp: new Date().toISOString()
  };

  res.json(apiDocs);
});

module.exports = router;
