/**
 * One-off migration: encrypt private keys that were stored in plaintext.
 *
 * Registrations made before encryption at rest was added stored the raw PEM in
 * users.private_key_encrypted. This re-encrypts those rows with ENCRYPTION_KEY.
 * Rows that are already encrypted are left alone, so it is safe to run again.
 *
 * Usage: ENCRYPTION_KEY=<64 hex chars> node scripts/encrypt-private-keys.js
 */

require('dotenv').config();

const { db } = require('../config/database');
const { encrypt, isEncrypted } = require('../utils/secretBox');

async function main() {
  await db.connect();
  try {
    const { rows } = await db.query(
      `SELECT id, private_key_encrypted FROM users
       WHERE private_key_encrypted IS NOT NULL AND private_key_encrypted NOT LIKE 'v1:%'`
    );

    let migrated = 0;
    for (const row of rows) {
      if (isEncrypted(row.private_key_encrypted)) continue;
      await db.query(
        'UPDATE users SET private_key_encrypted = $1 WHERE id = $2',
        [encrypt(row.private_key_encrypted), row.id]
      );
      migrated++;
    }

    console.log(`Encrypted ${migrated} plaintext private key(s)`);
  } finally {
    await db.end();
  }
}

main().catch(err => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
