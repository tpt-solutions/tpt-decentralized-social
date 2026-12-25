const crypto = require('crypto');
const { db } = require('../config/database');
const totp = require('./totp');
const { decrypt } = require('./secretBox');
const { hashToken } = require('./auth');

const RECOVERY_CODE_COUNT = 8;

function formatRecoveryCode() {
  const raw = crypto.randomBytes(5).toString('hex'); // 10 hex characters
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

function normalizeRecoveryCode(code) {
  return code.trim().toLowerCase();
}

/**
 * Replace the user's recovery codes. Only hashes are stored.
 * @returns {Promise<string[]>} The codes, shown to the user once
 */
async function issueRecoveryCodes(userId) {
  await db.query('DELETE FROM mfa_recovery_codes WHERE user_id = $1', [userId]);
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, formatRecoveryCode);
  for (const code of codes) {
    await db.query(
      'INSERT INTO mfa_recovery_codes (user_id, code_hash) VALUES ($1, $2)',
      [userId, hashToken(normalizeRecoveryCode(code))]
    );
  }
  return codes;
}

/** Use a recovery code once. @returns {Promise<boolean>} */
async function consumeRecoveryCode(userId, code) {
  const result = await db.query(
    `UPDATE mfa_recovery_codes SET used_at = NOW()
     WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL
     RETURNING id`,
    [userId, hashToken(normalizeRecoveryCode(code))]
  );
  return result.rows.length > 0;
}

/**
 * Check a TOTP code and refuse one whose time step was already used, so a
 * captured code cannot be replayed within its 30-second window.
 * @returns {Promise<boolean>}
 */
async function consumeTotp(user, code) {
  const secret = decrypt(user.mfa_secret_encrypted);
  const step = totp.verifyCode(secret, code);
  if (step === null) return false;

  const result = await db.query(
    `UPDATE users SET mfa_last_step = $2
     WHERE id = $1 AND (mfa_last_step IS NULL OR mfa_last_step < $2)
     RETURNING id`,
    [user.id, step]
  );
  return result.rows.length > 0;
}

/**
 * Check a second factor: a 6-digit authenticator code, or a recovery code.
 * @returns {Promise<boolean>}
 */
async function verifySecondFactor(user, code) {
  if (typeof code !== 'string' || code.length === 0) return false;
  if (/^\d{6}$/.test(code)) {
    return consumeTotp(user, code);
  }
  return consumeRecoveryCode(user.id, code);
}

module.exports = { issueRecoveryCodes, verifySecondFactor, RECOVERY_CODE_COUNT };
