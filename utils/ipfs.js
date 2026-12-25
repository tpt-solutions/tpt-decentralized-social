/**
 * IPFS pinning for post content.
 *
 * Content is added as a single raw block with a CIDv1 (raw codec, sha2-256). That CID is
 * computed here from the bytes, so the node's answer is checked against it: a node cannot
 * store different bytes under the CID we record. The digest inside a raw CID is the post's
 * SHA-256 content_hash, so content can be verified against its CID offline.
 *
 * Pinning is best effort. If the node is down, the post is still saved, with cid NULL.
 */

const crypto = require('crypto');

const BASE32_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
const RAW_CODEC = 0x55;
const SHA256_CODE = 0x12;
const DIGEST_LENGTH = 0x20;
const CID_VERSION = 0x01;
const ADD_TIMEOUT_MS = 5000;

function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

/** CIDv1 (base32, multibase prefix "b") of the raw bytes. */
function rawCid(content) {
  const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
  const digest = crypto.createHash('sha256').update(data).digest();
  return 'b' + base32Encode(Buffer.concat([
    Buffer.from([CID_VERSION, RAW_CODEC, SHA256_CODE, DIGEST_LENGTH]),
    digest
  ]));
}

/** Settings from the environment. Returns null unless IPFS_ENABLED=true. */
function readIpfsConfig(env = process.env) {
  if (env.IPFS_ENABLED !== 'true') return null;
  const protocol = env.IPFS_PROTOCOL || 'http';
  const host = env.IPFS_HOST || 'localhost';
  const port = env.IPFS_PORT || '5001';
  return { apiUrl: `${protocol}://${host}:${port}` };
}

/**
 * Adds and pins content on an IPFS node through its HTTP API.
 * @returns {Promise<string>} the CID, once the node confirms it matches the local computation
 * @throws if the node is unreachable, answers with an error, or returns a different CID
 */
async function pinContent(content, { apiUrl, fetchImpl = globalThis.fetch }) {
  const expected = rawCid(content);
  const form = new FormData();
  form.append('file', new Blob([content]), 'post.txt');

  const params = new URLSearchParams({
    'cid-version': '1',
    'raw-leaves': 'true',
    pin: 'true',
    quiet: 'true'
  });
  const res = await fetchImpl(`${apiUrl}/api/v0/add?${params}`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(ADD_TIMEOUT_MS)
  });
  if (!res.ok) throw new Error(`IPFS HTTP ${res.status}`);

  const body = await res.json();
  if (body.Hash !== expected) {
    throw new Error(`IPFS returned ${body.Hash}, expected ${expected}`);
  }
  return expected;
}

module.exports = { base32Encode, rawCid, readIpfsConfig, pinContent };
