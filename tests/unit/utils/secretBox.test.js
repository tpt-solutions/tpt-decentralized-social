/**
 * Secret Box Unit Tests (encryption at rest for private keys)
 */

const { encrypt, decrypt, isEncrypted } = require('../../../utils/secretBox');

const KEY = 'a'.repeat(64);
const OTHER_KEY = 'b'.repeat(64);

describe('secretBox', () => {
  const originalKey = process.env.ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.ENCRYPTION_KEY = KEY;
  });

  afterAll(() => {
    if (originalKey === undefined) delete process.env.ENCRYPTION_KEY;
    else process.env.ENCRYPTION_KEY = originalKey;
  });

  test('round-trips a value', () => {
    const secret = '-----BEGIN PRIVATE KEY-----\nexample\n-----END PRIVATE KEY-----\n';
    expect(decrypt(encrypt(secret))).toBe(secret);
  });

  test('produces a versioned value that does not contain the plaintext', () => {
    const encrypted = encrypt('secret-value');
    expect(isEncrypted(encrypted)).toBe(true);
    expect(encrypted.startsWith('v1:')).toBe(true);
    expect(encrypted).not.toContain('secret-value');
  });

  test('uses a fresh IV, so the same input encrypts differently each time', () => {
    expect(encrypt('same')).not.toBe(encrypt('same'));
  });

  test('rejects a value that was altered', () => {
    const parts = encrypt('secret').split(':');
    const tampered = parts[3].slice(0, -1) + (parts[3].endsWith('0') ? '1' : '0');
    expect(() => decrypt([parts[0], parts[1], parts[2], tampered].join(':'))).toThrow();
  });

  test('rejects decryption with a different key', () => {
    const encrypted = encrypt('secret');
    process.env.ENCRYPTION_KEY = OTHER_KEY;
    expect(() => decrypt(encrypted)).toThrow();
  });

  test('refuses to run without a key', () => {
    delete process.env.ENCRYPTION_KEY;
    expect(() => encrypt('secret')).toThrow(/ENCRYPTION_KEY is not set/);
  });

  test('refuses a key that is not 32 bytes of hex', () => {
    process.env.ENCRYPTION_KEY = 'too-short';
    expect(() => encrypt('secret')).toThrow(/64 hex characters/);
  });

  test('decrypt rejects values that are not in encrypted format', () => {
    expect(() => decrypt('plain-text-key')).toThrow(/not in encrypted format/);
  });

  test('encrypt rejects non-string input', () => {
    expect(() => encrypt(123)).toThrow(TypeError);
  });
});
