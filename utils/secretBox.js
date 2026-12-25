const crypto = require('crypto');

/**
 * Encryption at rest for sensitive values (e.g. user private keys).
 *
 * AES-256-GCM with a random 96-bit IV per value. The key comes from
 * ENCRYPTION_KEY, which must be 32 bytes in hex (64 hex characters):
 *   openssl rand -hex 32
 *
 * Stored format: "v1:<iv hex>:<auth tag hex>:<ciphertext hex>"
 */

const PREFIX = 'v1:';
const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;

function getKey() {
  const hex = process.env.ENCRYPTION_KEY;
  if (!hex) {
    throw new Error('ENCRYPTION_KEY is not set; refusing to encrypt or decrypt secrets');
  }
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error('ENCRYPTION_KEY must be 64 hex characters (32 bytes)');
  }
  return Buffer.from(hex, 'hex');
}

/** @returns {boolean} true if the value was produced by encrypt() */
function isEncrypted(value) {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

/**
 * @param {string} plaintext
 * @returns {string} Encrypted, self-describing value safe to store
 */
function encrypt(plaintext) {
  if (typeof plaintext !== 'string') {
    throw new TypeError('encrypt() expects a string');
  }
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${ciphertext.toString('hex')}`;
}

/**
 * @param {string} value - Output of encrypt()
 * @returns {string} The original plaintext
 * @throws if the value was tampered with or the key is wrong
 */
function decrypt(value) {
  if (!isEncrypted(value)) {
    throw new Error('Value is not in encrypted format');
  }
  const [ivHex, tagHex, dataHex] = value.slice(PREFIX.length).split(':');
  if (!ivHex || !tagHex || dataHex === undefined) {
    throw new Error('Malformed encrypted value');
  }
  const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final()
  ]).toString('utf8');
}

module.exports = { encrypt, decrypt, isEncrypted };
