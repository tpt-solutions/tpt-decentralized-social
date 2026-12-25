const crypto = require('crypto');

/**
 * Time-based one-time passwords (RFC 6238) for multi-factor authentication.
 * Compatible with common authenticator apps: SHA-1, 6 digits, 30-second steps.
 */

const STEP_SECONDS = 30;
const DIGITS = 6;
const WINDOW = 1; // accept one step either side to allow for clock drift

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(text) {
  const clean = text.toUpperCase().replace(/=+$/, '').replace(/\s/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = BASE32.indexOf(ch);
    if (idx === -1) throw new Error('Invalid base32 character');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** New random secret, base32 encoded (160 bits, as recommended for SHA-1). */
function generateSecret() {
  return base32Encode(crypto.randomBytes(20));
}

/** The code for a given counter (time step). */
function codeAt(secretBase32, counter) {
  const key = base32Decode(secretBase32);
  const message = Buffer.alloc(8);
  // 64-bit big-endian counter; JavaScript numbers are exact well beyond any real time step
  message.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  message.writeUInt32BE(counter >>> 0, 4);

  const hmac = crypto.createHmac('sha1', key).update(message).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary = ((hmac[offset] & 0x7f) << 24) |
    (hmac[offset + 1] << 16) |
    (hmac[offset + 2] << 8) |
    hmac[offset + 3];
  return String(binary % 10 ** DIGITS).padStart(DIGITS, '0');
}

function currentCounter(nowMs = Date.now()) {
  return Math.floor(nowMs / 1000 / STEP_SECONDS);
}

/**
 * Check a code against the current time, allowing for clock drift.
 * @returns {number|null} The time step the code matched, or null if it did not match.
 *   Callers store this to reject the same code being used twice.
 */
function verifyCode(secretBase32, code, nowMs = Date.now()) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;

  const counter = currentCounter(nowMs);
  let matched = null;
  for (let delta = -WINDOW; delta <= WINDOW; delta++) {
    const candidate = codeAt(secretBase32, counter + delta);
    // Constant-time comparison; check every candidate so timing does not reveal which matched
    const equal = crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(code));
    if (equal && matched === null) matched = counter + delta;
  }
  return matched;
}

/** otpauth:// URI for QR-code enrolment in an authenticator app. */
function provisioningUri({ secret, accountName, issuer }) {
  const label = encodeURIComponent(`${issuer}:${accountName}`);
  const params = new URLSearchParams({ secret, issuer, algorithm: 'SHA1', digits: String(DIGITS), period: String(STEP_SECONDS) });
  return `otpauth://totp/${label}?${params.toString()}`;
}

module.exports = {
  generateSecret,
  codeAt,
  verifyCode,
  provisioningUri,
  base32Encode,
  base32Decode,
  STEP_SECONDS,
  DIGITS
};
