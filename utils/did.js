/**
 * Decentralized identifiers using the did:key method (Ed25519).
 *
 * did:key needs no registry, network or chain: the identifier is the public key
 * itself, so it can be verified offline. Spec: https://w3c-ccg.github.io/did-method-key/
 */

const crypto = require('crypto');

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
// Multicodec varint prefix for an Ed25519 public key
const ED25519_PUB_PREFIX = Buffer.from([0xed, 0x01]);
// DER prefix of an Ed25519 SubjectPublicKeyInfo; the 32 raw key bytes follow it
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

function base58btcEncode(buffer) {
  let zeros = 0;
  while (zeros < buffer.length && buffer[zeros] === 0) zeros++;

  let num = BigInt('0x' + (buffer.toString('hex') || '0'));
  let out = '';
  while (num > 0n) {
    out = ALPHABET[Number(num % 58n)] + out;
    num /= 58n;
  }
  return '1'.repeat(zeros) + out;
}

function base58btcDecode(text) {
  let zeros = 0;
  while (zeros < text.length && text[zeros] === '1') zeros++;

  let num = 0n;
  for (const ch of text.slice(zeros)) {
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) throw new Error('Invalid base58 character');
    num = num * 58n + BigInt(idx);
  }
  let hex = num.toString(16);
  if (hex.length % 2) hex = '0' + hex;
  const body = num === 0n ? Buffer.alloc(0) : Buffer.from(hex, 'hex');
  return Buffer.concat([Buffer.alloc(zeros), body]);
}

/** did:key identifier for a raw 32-byte Ed25519 public key. */
function didFromPublicKey(rawPublicKey) {
  if (!Buffer.isBuffer(rawPublicKey) || rawPublicKey.length !== 32) {
    throw new Error('Ed25519 public key must be 32 bytes');
  }
  return 'did:key:z' + base58btcEncode(Buffer.concat([ED25519_PUB_PREFIX, rawPublicKey]));
}

/** Raw 32-byte public key from a did:key identifier. */
function publicKeyFromDid(did) {
  if (typeof did !== 'string' || !did.startsWith('did:key:z')) {
    throw new Error('Not an Ed25519 did:key identifier');
  }
  const bytes = base58btcDecode(did.slice('did:key:z'.length));
  if (bytes.length !== 34 || !bytes.subarray(0, 2).equals(ED25519_PUB_PREFIX)) {
    throw new Error('Not an Ed25519 did:key identifier');
  }
  return bytes.subarray(2);
}

/** Generate a new Ed25519 identity key pair. The private key is PKCS#8 DER, base64. */
function generateDidKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(ED25519_SPKI_PREFIX.length);
  const did = didFromPublicKey(raw);
  return {
    did,
    privateKeyDer: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64')
  };
}

/** W3C DID document for a did:key identifier. */
function didDocument(did) {
  const multibase = did.slice('did:key:'.length);
  const keyId = `${did}#${multibase}`;
  return {
    '@context': [
      'https://www.w3.org/ns/did/v1',
      'https://w3id.org/security/suites/ed25519-2020/v1'
    ],
    id: did,
    verificationMethod: [{
      id: keyId,
      type: 'Ed25519VerificationKey2020',
      controller: did,
      publicKeyMultibase: multibase
    }],
    authentication: [keyId],
    assertionMethod: [keyId]
  };
}

module.exports = {
  base58btcEncode,
  base58btcDecode,
  didFromPublicKey,
  publicKeyFromDid,
  generateDidKeyPair,
  didDocument
};
