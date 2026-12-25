/**
 * TOTP Unit Tests (RFC 6238)
 */

const totp = require('../../../utils/totp');

// RFC 6238 Appendix B test secret: ASCII "12345678901234567890"
const RFC_SECRET = totp.base32Encode(Buffer.from('12345678901234567890', 'ascii'));

describe('totp', () => {
  test('base32 round-trips arbitrary bytes', () => {
    const bytes = Buffer.from([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    expect(totp.base32Decode(totp.base32Encode(bytes))).toEqual(bytes);
  });

  test('matches the RFC 6238 SHA-1 test vectors (last 6 digits)', () => {
    // Time in seconds -> counter = floor(time / 30); expected 8-digit value from the RFC ends in these 6 digits
    expect(totp.codeAt(RFC_SECRET, Math.floor(59 / 30))).toBe('287082');
    expect(totp.codeAt(RFC_SECRET, Math.floor(1111111109 / 30))).toBe('081804');
    expect(totp.codeAt(RFC_SECRET, Math.floor(1234567890 / 30))).toBe('005924');
  });

  test('accepts the current code and returns its time step', () => {
    const now = 1111111109 * 1000;
    const code = totp.codeAt(RFC_SECRET, Math.floor(1111111109 / 30));
    expect(totp.verifyCode(RFC_SECRET, code, now)).toBe(Math.floor(1111111109 / 30));
  });

  test('accepts a code from one step earlier or later (clock drift)', () => {
    const now = 1111111109 * 1000;
    const counter = Math.floor(1111111109 / 30);
    expect(totp.verifyCode(RFC_SECRET, totp.codeAt(RFC_SECRET, counter - 1), now)).toBe(counter - 1);
    expect(totp.verifyCode(RFC_SECRET, totp.codeAt(RFC_SECRET, counter + 1), now)).toBe(counter + 1);
  });

  test('rejects a code two steps away', () => {
    const now = 1111111109 * 1000;
    const counter = Math.floor(1111111109 / 30);
    expect(totp.verifyCode(RFC_SECRET, totp.codeAt(RFC_SECRET, counter + 2), now)).toBeNull();
  });

  test('rejects malformed codes without comparing them', () => {
    const now = 1111111109 * 1000;
    expect(totp.verifyCode(RFC_SECRET, '12345', now)).toBeNull();
    expect(totp.verifyCode(RFC_SECRET, '1234567', now)).toBeNull();
    expect(totp.verifyCode(RFC_SECRET, 'abcdef', now)).toBeNull();
    expect(totp.verifyCode(RFC_SECRET, undefined, now)).toBeNull();
  });

  test('generated secrets are 160-bit base32', () => {
    const secret = totp.generateSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(totp.generateSecret()).not.toBe(secret);
  });

  test('provisioning URI carries the secret and standard parameters', () => {
    const uri = totp.provisioningUri({ secret: RFC_SECRET, accountName: 'a@example.com', issuer: 'TPT Social' });
    expect(uri.startsWith('otpauth://totp/TPT%20Social%3Aa%40example.com?')).toBe(true);
    expect(uri).toContain(`secret=${RFC_SECRET}`);
    expect(uri).toContain('digits=6');
    expect(uri).toContain('period=30');
  });
});
