/**
 * Encryption Utilities
 * Provides cryptographic functions for data protection
 */

const crypto = require('crypto');

/**
 * Encryption algorithms
 */
const ALGORITHMS = {
  AES_256_GCM: 'aes-256-gcm',
  AES_256_CBC: 'aes-256-cbc',
  CHACHA20_POLY1305: 'chacha20-poly1305'
};

/**
 * Hash algorithms
 */
const HASH_ALGORITHMS = {
  SHA256: 'sha256',
  SHA512: 'sha512',
  SHA3_256: 'sha3-256',
  SHA3_512: 'sha3-512'
};

/**
 * Key derivation function
 */
const PBKDF2_ITERATIONS = 100000;
const PBKDF2_KEY_LENGTH = 32;
const PBKDF2_DIGEST = 'sha256';

/**
 * Generate a random encryption key
 * @param {number} length - Key length in bytes (default: 32)
 * @returns {Buffer} Random key
 */
function generateKey(length = 32) {
  return crypto.randomBytes(length);
}

/**
 * Generate a random initialization vector
 * @param {number} length - IV length in bytes (default: 16)
 * @returns {Buffer} Random IV
 */
function generateIV(length = 16) {
  return crypto.randomBytes(length);
}

/**
 * Generate a random salt
 * @param {number} length - Salt length in bytes (default: 32)
 * @returns {Buffer} Random salt
 */
function generateSalt(length = 32) {
  return crypto.randomBytes(length);
}

/**
 * Derive a key from password using PBKDF2
 * @param {string} password - Password to derive key from
 * @param {Buffer|string} salt - Salt for key derivation
 * @param {number} iterations - Number of iterations (default: 100000)
 * @param {number} keyLength - Key length in bytes (default: 32)
 * @returns {Buffer} Derived key
 */
function deriveKey(password, salt, iterations = PBKDF2_ITERATIONS, keyLength = PBKDF2_KEY_LENGTH) {
  if (typeof salt === 'string') {
    salt = Buffer.from(salt, 'hex');
  }

  return crypto.pbkdf2Sync(password, salt, iterations, keyLength, PBKDF2_DIGEST);
}

/**
 * Encrypt data using AES-256-GCM
 * @param {Buffer|string} data - Data to encrypt
 * @param {Buffer|string} key - Encryption key
 * @param {Buffer|string} iv - Initialization vector
 * @returns {Object} Encrypted data with auth tag
 */
function encryptAES(data, key, iv = null) {
  if (typeof data === 'string') {
    data = Buffer.from(data, 'utf8');
  }

  if (typeof key === 'string') {
    key = Buffer.from(key, 'hex');
  }

  if (!iv) {
    iv = generateIV(16);
  } else if (typeof iv === 'string') {
    iv = Buffer.from(iv, 'hex');
  }

  const cipher = crypto.createCipher(ALGORITHMS.AES_256_GCM, key);
  cipher.setAAD(Buffer.from('')); // Additional authenticated data

  let encrypted = cipher.update(data);
  encrypted = Buffer.concat([encrypted, cipher.final()]);

  const authTag = cipher.getAuthTag();

  return {
    encrypted: encrypted.toString('hex'),
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex'),
    algorithm: ALGORITHMS.AES_256_GCM
  };
}

/**
 * Decrypt data using AES-256-GCM
 * @param {string} encryptedData - Encrypted data (hex string)
 * @param {Buffer|string} key - Decryption key
 * @param {string} iv - Initialization vector (hex string)
 * @param {string} authTag - Authentication tag (hex string)
 * @returns {Buffer} Decrypted data
 */
function decryptAES(encryptedData, key, iv, authTag) {
  if (typeof key === 'string') {
    key = Buffer.from(key, 'hex');
  }

  const decipher = crypto.createDecipher(ALGORITHMS.AES_256_GCM, key);
  decipher.setAuthTag(Buffer.from(authTag, 'hex'));
  decipher.setAAD(Buffer.from(''));

  let decrypted = decipher.update(Buffer.from(encryptedData, 'hex'));
  decrypted = Buffer.concat([decrypted, decipher.final()]);

  return decrypted;
}

/**
 * Encrypt data with password-derived key
 * @param {Buffer|string} data - Data to encrypt
 * @param {string} password - Password for key derivation
 * @returns {Object} Encrypted data with salt and parameters
 */
function encryptWithPassword(data, password) {
  const salt = generateSalt();
  const key = deriveKey(password, salt);
  const iv = generateIV(16);

  const result = encryptAES(data, key, iv);

  return {
    ...result,
    salt: salt.toString('hex'),
    iterations: PBKDF2_ITERATIONS,
    keyLength: PBKDF2_KEY_LENGTH
  };
}

/**
 * Decrypt data with password-derived key
 * @param {string} encryptedData - Encrypted data (hex string)
 * @param {string} password - Password for key derivation
 * @param {string} salt - Salt (hex string)
 * @param {string} iv - Initialization vector (hex string)
 * @param {string} authTag - Authentication tag (hex string)
 * @param {number} iterations - PBKDF2 iterations
 * @param {number} keyLength - Key length
 * @returns {Buffer} Decrypted data
 */
function decryptWithPassword(encryptedData, password, salt, iv, authTag, iterations = PBKDF2_ITERATIONS, keyLength = PBKDF2_KEY_LENGTH) {
  const key = deriveKey(password, salt, iterations, keyLength);
  return decryptAES(encryptedData, key, iv, authTag);
}

/**
 * Generate hash of data
 * @param {Buffer|string} data - Data to hash
 * @param {string} algorithm - Hash algorithm (default: sha256)
 * @returns {string} Hex-encoded hash
 */
function hash(data, algorithm = HASH_ALGORITHMS.SHA256) {
  if (typeof data === 'string') {
    data = Buffer.from(data, 'utf8');
  }

  return crypto.createHash(algorithm).update(data).digest('hex');
}

/**
 * Generate HMAC of data
 * @param {Buffer|string} data - Data to hash
 * @param {Buffer|string} key - HMAC key
 * @param {string} algorithm - Hash algorithm (default: sha256)
 * @returns {string} Hex-encoded HMAC
 */
function hmac(data, key, algorithm = HASH_ALGORITHMS.SHA256) {
  if (typeof data === 'string') {
    data = Buffer.from(data, 'utf8');
  }

  if (typeof key === 'string') {
    key = Buffer.from(key, 'hex');
  }

  return crypto.createHmac(algorithm, key).update(data).digest('hex');
}

/**
 * Generate a secure random token
 * @param {number} length - Token length in bytes (default: 32)
 * @returns {string} Hex-encoded token
 */
function generateToken(length = 32) {
  return crypto.randomBytes(length).toString('hex');
}

/**
 * Generate a secure random string (URL-safe)
 * @param {number} length - String length (default: 32)
 * @returns {string} URL-safe random string
 */
function generateSecureString(length = 32) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let result = '';

  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }

  return result;
}

/**
 * Generate RSA key pair
 * @param {number} modulusLength - Key size in bits (default: 2048)
 * @returns {Object} Public and private keys
 */
function generateRSAKeyPair(modulusLength = 2048) {
  return crypto.generateKeyPairSync('rsa', {
    modulusLength,
    publicKeyEncoding: {
      type: 'spki',
      format: 'pem'
    },
    privateKeyEncoding: {
      type: 'pkcs8',
      format: 'pem'
    }
  });
}

/**
 * Generate ECDSA key pair
 * @param {string} curve - Elliptic curve (default: 'secp256k1')
 * @returns {Object} Public and private keys
 */
function generateECDSAKeyPair(curve = 'secp256k1') {
  return crypto.generateKeyPairSync('ec', {
    namedCurve: curve,
    publicKeyEncoding: {
      type: 'spki',
      format: 'pem'
    },
    privateKeyEncoding: {
      type: 'sec1',
      format: 'pem'
    }
  });
}

/**
 * Sign data with private key
 * @param {Buffer|string} data - Data to sign
 * @param {string} privateKey - Private key (PEM format)
 * @param {string} algorithm - Signing algorithm (default: 'RSA-SHA256')
 * @returns {string} Base64-encoded signature
 */
function sign(data, privateKey, algorithm = 'RSA-SHA256') {
  if (typeof data === 'string') {
    data = Buffer.from(data, 'utf8');
  }

  const sign = crypto.createSign(algorithm);
  sign.update(data);
  return sign.sign(privateKey, 'base64');
}

/**
 * Verify signature with public key
 * @param {Buffer|string} data - Original data
 * @param {string} signature - Base64-encoded signature
 * @param {string} publicKey - Public key (PEM format)
 * @param {string} algorithm - Signing algorithm (default: 'RSA-SHA256')
 * @returns {boolean} True if signature is valid
 */
function verify(data, signature, publicKey, algorithm = 'RSA-SHA256') {
  if (typeof data === 'string') {
    data = Buffer.from(data, 'utf8');
  }

  const verify = crypto.createVerify(algorithm);
  verify.update(data);
  return verify.verify(publicKey, signature, 'base64');
}

/**
 * Encrypt data with RSA public key
 * @param {Buffer|string} data - Data to encrypt
 * @param {string} publicKey - RSA public key (PEM format)
 * @returns {string} Base64-encoded encrypted data
 */
function encryptRSA(data, publicKey) {
  if (typeof data === 'string') {
    data = Buffer.from(data, 'utf8');
  }

  return crypto.publicEncrypt(publicKey, data).toString('base64');
}

/**
 * Decrypt data with RSA private key
 * @param {string} encryptedData - Base64-encoded encrypted data
 * @param {string} privateKey - RSA private key (PEM format)
 * @returns {Buffer} Decrypted data
 */
function decryptRSA(encryptedData, privateKey) {
  const buffer = Buffer.from(encryptedData, 'base64');
  return crypto.privateDecrypt(privateKey, buffer);
}

/**
 * Create a digital certificate
 * @param {Object} certData - Certificate data
 * @param {string} privateKey - Private key for signing
 * @returns {string} PEM-encoded certificate
 */
function createCertificate(certData, privateKey) {
  // This is a simplified implementation
  // In production, use a proper certificate authority
  const cert = {
    ...certData,
    issuedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
  };

  const certString = JSON.stringify(cert);
  const signature = sign(certString, privateKey);

  return `-----BEGIN CERTIFICATE-----\n${Buffer.from(certString).toString('base64')}\n${signature}\n-----END CERTIFICATE-----`;
}

/**
 * Verify a digital certificate
 * @param {string} certificate - PEM-encoded certificate
 * @param {string} publicKey - Public key for verification
 * @returns {boolean} True if certificate is valid
 */
function verifyCertificate(certificate, publicKey) {
  try {
    const lines = certificate.split('\n');
    const certData = lines.slice(1, -2).join('');
    const signature = lines[lines.length - 2];

    const certString = Buffer.from(certData, 'base64').toString('utf8');
    const cert = JSON.parse(certString);

    // Check expiration
    if (new Date(cert.expiresAt) < new Date()) {
      return false;
    }

    return verify(certString, signature, publicKey);
  } catch {
    return false;
  }
}

/**
 * Generate a cryptographically secure random number
 * @param {number} min - Minimum value (inclusive)
 * @param {number} max - Maximum value (exclusive)
 * @returns {number} Random number
 */
function secureRandom(min = 0, max = 1) {
  const range = max - min;
  const bytes = crypto.randomBytes(4);
  const random = bytes.readUInt32BE(0) / 0xFFFFFFFF;

  return min + (random * range);
}

/**
 * Generate a cryptographically secure random integer
 * @param {number} min - Minimum value (inclusive)
 * @param {number} max - Maximum value (exclusive)
 * @returns {number} Random integer
 */
function secureRandomInt(min = 0, max = Number.MAX_SAFE_INTEGER) {
  const range = max - min;
  const bytes = crypto.randomBytes(4);
  const random = bytes.readUInt32BE(0) / 0xFFFFFFFF;

  return Math.floor(min + (random * range));
}

/**
 * Constant-time comparison for cryptographic operations
 * @param {Buffer|string} a - First value
 * @param {Buffer|string} b - Second value
 * @returns {boolean} True if values are equal
 */
function secureCompare(a, b) {
  if (typeof a === 'string') {
    a = Buffer.from(a, 'utf8');
  }

  if (typeof b === 'string') {
    b = Buffer.from(b, 'utf8');
  }

  if (a.length !== b.length) {
    return false;
  }

  return crypto.timingSafeEqual(a, b);
}

/**
 * Generate a unique identifier with timestamp
 * @returns {string} Unique identifier
 */
function generateUniqueId() {
  const timestamp = Date.now().toString(36);
  const random = crypto.randomBytes(4).toString('hex');
  return `${timestamp}-${random}`;
}

/**
 * Hash password with salt
 * @param {string} password - Password to hash
 * @param {Buffer|string} salt - Salt (optional, will be generated if not provided)
 * @returns {Object} Hash result with salt
 */
function hashPassword(password, salt = null) {
  if (!salt) {
    salt = generateSalt();
  } else if (typeof salt === 'string') {
    salt = Buffer.from(salt, 'hex');
  }

  const hash = crypto.pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, PBKDF2_KEY_LENGTH, PBKDF2_DIGEST);

  return {
    hash: hash.toString('hex'),
    salt: salt.toString('hex'),
    iterations: PBKDF2_ITERATIONS,
    algorithm: PBKDF2_DIGEST
  };
}

/**
 * Verify password against hash
 * @param {string} password - Password to verify
 * @param {string} hash - Stored hash (hex string)
 * @param {string} salt - Salt (hex string)
 * @param {number} iterations - PBKDF2 iterations
 * @param {string} algorithm - Hash algorithm
 * @returns {boolean} True if password matches
 */
function verifyPassword(password, hash, salt, iterations = PBKDF2_ITERATIONS, algorithm = PBKDF2_DIGEST) {
  const computedHash = crypto.pbkdf2Sync(password, Buffer.from(salt, 'hex'), iterations, PBKDF2_KEY_LENGTH, algorithm);
  return secureCompare(computedHash, Buffer.from(hash, 'hex'));
}

module.exports = {
  ALGORITHMS,
  HASH_ALGORITHMS,
  generateKey,
  generateIV,
  generateSalt,
  deriveKey,
  encryptAES,
  decryptAES,
  encryptWithPassword,
  decryptWithPassword,
  hash,
  hmac,
  generateToken,
  generateSecureString,
  generateRSAKeyPair,
  generateECDSAKeyPair,
  sign,
  verify,
  encryptRSA,
  decryptRSA,
  createCertificate,
  verifyCertificate,
  secureRandom,
  secureRandomInt,
  secureCompare,
  generateUniqueId,
  hashPassword,
  verifyPassword
};
