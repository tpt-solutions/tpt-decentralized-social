const { Client } = require('pg');

// Database configuration
const dbConfig = {
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'tpt_social',
  password: process.env.DB_PASSWORD || 'password',
  port: process.env.DB_PORT || 5432,
};

// Create database client
const db = new Client(dbConfig);

// Create database tables
async function createTables() {
  const tables = [
    `
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      email VARCHAR(255) UNIQUE NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      username VARCHAR(255) UNIQUE NOT NULL,
      public_key TEXT,
      private_key_encrypted TEXT,
      role VARCHAR(50) DEFAULT 'user',
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    )
    `,
    `
    CREATE TABLE IF NOT EXISTS subscriptions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id),
      plan VARCHAR(50) NOT NULL,
      status VARCHAR(50) DEFAULT 'active',
      stripe_subscription_id VARCHAR(255),
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    )
    `,
    `
    CREATE TABLE IF NOT EXISTS posts (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id),
      content TEXT,
      ipfs_hash VARCHAR(255),
      encrypted_content TEXT,
      is_public BOOLEAN DEFAULT FALSE,
      tags JSONB DEFAULT '[]',
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    )
    `,
    // Databases created before these columns existed
    `ALTER TABLE posts ADD COLUMN IF NOT EXISTS is_public BOOLEAN DEFAULT FALSE`,
    `ALTER TABLE posts ADD COLUMN IF NOT EXISTS tags JSONB DEFAULT '[]'`,
    // Content addressing: SHA-256 of the post text, filled in for rows created before this column
    `ALTER TABLE posts ADD COLUMN IF NOT EXISTS content_hash VARCHAR(64)`,
    `UPDATE posts SET content_hash = encode(sha256(convert_to(content, 'UTF8')), 'hex')
     WHERE content_hash IS NULL AND content IS NOT NULL`,
    // Immutable content: once written, a post's text and hash cannot change.
    // The hash may be filled in once (from NULL), which is how old rows were backfilled.
    `
    CREATE OR REPLACE FUNCTION posts_content_immutable() RETURNS trigger AS $$
    BEGIN
      IF NEW.content IS DISTINCT FROM OLD.content THEN
        RAISE EXCEPTION 'post content is immutable';
      END IF;
      IF OLD.content_hash IS NOT NULL AND NEW.content_hash IS DISTINCT FROM OLD.content_hash THEN
        RAISE EXCEPTION 'post content hash is immutable';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
    `,
    `DROP TRIGGER IF EXISTS posts_content_immutable_trg ON posts`,
    `
    CREATE TRIGGER posts_content_immutable_trg
      BEFORE UPDATE ON posts
      FOR EACH ROW EXECUTE FUNCTION posts_content_immutable()
    `,
    // Replaced the token revocation list with server-side sessions
    `DROP TABLE IF EXISTS revoked_tokens`,
    // Existing accounts default to verified; new registrations set FALSE explicitly
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT TRUE`,
    // Multi-factor authentication (TOTP). The secret is encrypted with ENCRYPTION_KEY.
    // Payments (Stripe). Webhook upserts key on the Stripe subscription id.
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_customer_id VARCHAR(255)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_stripe_subscription_id_key ON subscriptions (stripe_subscription_id)`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN DEFAULT FALSE`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_secret_encrypted TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_last_step BIGINT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS did TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS did_private_key_encrypted TEXT`,
    `CREATE UNIQUE INDEX IF NOT EXISTS users_did_key ON users (did)`,
    `
    CREATE TABLE IF NOT EXISTS mfa_recovery_codes (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash VARCHAR(64) NOT NULL,
      used_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW()
    )
    `,
    `
    CREATE TABLE IF NOT EXISTS sessions (
      jti VARCHAR(64) PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMP NOT NULL,
      last_seen_at TIMESTAMP NOT NULL DEFAULT NOW(),
      created_at TIMESTAMP DEFAULT NOW()
    )
    `,
    `
    CREATE TABLE IF NOT EXISTS email_verification_tokens (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      token_hash VARCHAR(64) UNIQUE NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      used_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW()
    )
    `,
    `
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      token_hash VARCHAR(64) UNIQUE NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      used_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW()
    )
    `,
    `
    CREATE TABLE IF NOT EXISTS payments (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id),
      amount DECIMAL(10,2),
      currency VARCHAR(3) DEFAULT 'USD',
      stripe_payment_id VARCHAR(255),
      status VARCHAR(50),
      created_at TIMESTAMP DEFAULT NOW()
    )
    `
  ];

  // Several processes (e.g. parallel test workers) may start at once. Concurrent
  // CREATE TABLE IF NOT EXISTS statements can fail on pg_type, so serialize them
  // with a session-level advisory lock.
  const LOCK_KEY = 728341;
  await db.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
  try {
    for (const table of tables) {
      await db.query(table);
    }
  } finally {
    await db.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
  }
  console.log('Database tables created or verified');
}

module.exports = {
  db,
  createTables
};
