const { db } = require('../config/database');
const { hashPassword, verifyPassword, generateJWT, generateCryptoKeys } = require('../utils/auth');

const authRoutes = {};

// POST /api/auth/register
authRoutes['POST /api/auth/register'] = async (req, res) => {
  // Parse JSON body
  if (req.headers['content-type'] === 'application/json') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });
    req.on('end', async () => {
      try {
        req.body = JSON.parse(body);

        const { email, password, username } = req.body;

        // Hash password
        const hashedPassword = await hashPassword(password);

        // Generate cryptographic keys for user
        const { publicKey, privateKey } = generateCryptoKeys();

        // Insert user into database
        const query = `
          INSERT INTO users (email, password_hash, username, public_key, private_key_encrypted, created_at)
          VALUES ($1, $2, $3, $4, $5, NOW())
          RETURNING id
        `;
        const values = [email, hashedPassword, username, publicKey, privateKey];
        const result = await db.query(query, values);

        // Generate JWT
        const token = generateJWT({ userId: result.rows[0].id, email });

        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ token, userId: result.rows[0].id, publicKey }));
      } catch (err) {
        console.error(err);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Registration failed' }));
      }
    });
  } else {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Content-Type must be application/json' }));
  }
};

// POST /api/auth/login
authRoutes['POST /api/auth/login'] = async (req, res) => {
  // Parse JSON body
  if (req.headers['content-type'] === 'application/json') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });
    req.on('end', async () => {
      try {
        req.body = JSON.parse(body);

        const { email, password } = req.body;

        // Get user from database
        const query = 'SELECT * FROM users WHERE email = $1';
        const result = await db.query(query, [email]);

        if (result.rows.length === 0) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid credentials' }));
          return;
        }

        const user = result.rows[0];

        // Verify password
        const isValidPassword = await verifyPassword(password, user.password_hash);
        if (!isValidPassword) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid credentials' }));
          return;
        }

        // Generate JWT
        const token = generateJWT({ userId: user.id, email: user.email });

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ token, userId: user.id, publicKey: user.public_key }));
      } catch (err) {
        console.error(err);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Login failed' }));
      }
    });
  } else {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Content-Type must be application/json' }));
  }
};

module.exports = authRoutes;
