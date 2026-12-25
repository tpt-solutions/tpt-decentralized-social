const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { db } = require('../config/database');

// JWT secret: required in production; a public development fallback otherwise
if (!process.env.JWT_SECRET) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set when NODE_ENV=production');
  }
  console.warn('JWT_SECRET is not set; using an insecure development secret');
}
const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-insecure-secret';

// Sessions with no activity for this long are logged out
const IDLE_TIMEOUT_MINUTES = Number(process.env.SESSION_IDLE_MINUTES) || 30;

// Middleware functions
function parseJSON(req, res, next) {
  if (req.headers['content-type'] === 'application/json') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });
    req.on('end', () => {
      try {
        req.body = JSON.parse(body);
        next();
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
      }
    });
  } else {
    next();
  }
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Start a session: issue a JWT and record it server-side.
 * A token is only accepted while its session row exists, so logout and
 * idle timeout both take effect immediately.
 * @param {{userId: number, email: string}} payload
 * @returns {Promise<string>} The signed token
 */
async function issueSession(payload) {
  const token = generateJWT(payload);
  const { jti, exp } = jwt.decode(token);

  // Housekeeping: drop sessions that can no longer be used
  await db.query(
    `DELETE FROM sessions
     WHERE expires_at < NOW() OR last_seen_at < NOW() - ($1 * INTERVAL '1 minute')`,
    [IDLE_TIMEOUT_MINUTES]
  );
  await db.query(
    `INSERT INTO sessions (jti, user_id, expires_at, last_seen_at)
     VALUES ($1, $2, to_timestamp($3), NOW())`,
    [jti, payload.userId, exp]
  );
  return token;
}

/**
 * Check a verified token's session is still live, and record the activity.
 * One statement, so the check and the refresh cannot drift apart.
 * @param {{jti: string, userId: number}} decoded - Payload of a verified token
 * @returns {Promise<boolean>}
 */
async function checkSession(decoded) {
  if (!decoded || !decoded.jti) return false;
  const live = await db.query(
    `UPDATE sessions SET last_seen_at = NOW()
     WHERE jti = $1 AND user_id = $2
       AND expires_at > NOW()
       AND last_seen_at > NOW() - ($3 * INTERVAL '1 minute')
     RETURNING jti`,
    [decoded.jti, decoded.userId, IDLE_TIMEOUT_MINUTES]
  );
  return live.rows.length > 0;
}

/** End one session (logout). */
async function revokeSession(jti) {
  await db.query('DELETE FROM sessions WHERE jti = $1', [jti]);
}

/** End every session for a user (e.g. after a password reset). */
async function endAllSessions(userId) {
  await db.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
}

function sendAuthError(res, message) {
  res.writeHead(401, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: message }));
}

async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!(authHeader && authHeader.startsWith('Bearer '))) {
    return sendAuthError(res, 'No token provided');
  }

  const token = authHeader.substring(7);
  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return sendAuthError(res, 'Invalid token');
  }

  try {
    if (!(await checkSession(decoded))) {
      return sendAuthError(res, 'Session has ended; please log in again');
    }
  } catch (err) {
    return next(err);
  }

  req.user = decoded;
  req.token = token;
  next();
}

function corsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

// Authentication utilities
async function hashPassword(password) {
  return await bcrypt.hash(password, 10);
}

async function verifyPassword(password, hash) {
  return await bcrypt.compare(password, hash);
}

function generateJWT(payload) {
  // jti makes every token unique, so logging one token out does not affect another
  // issued to the same user in the same second.
  return jwt.sign({ ...payload, jti: crypto.randomUUID() }, JWT_SECRET, { expiresIn: '24h' });
}

function verifyJWT(token) {
  return jwt.verify(token, JWT_SECRET);
}

function generateCryptoKeys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
  return { publicKey, privateKey };
}

module.exports = {
  parseJSON,
  authenticate,
  issueSession,
  checkSession,
  revokeSession,
  endAllSessions,
  hashToken,
  corsHeaders,
  hashPassword,
  verifyPassword,
  generateJWT,
  verifyJWT,
  generateCryptoKeys,
  JWT_SECRET
};
