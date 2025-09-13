/**
 * Secret Management System
 * Secure handling of sensitive configuration data
 */

const crypto = require('crypto');
const fs = require('fs').promises;
const path = require('path');

/**
 * Secret storage types
 */
const SECRET_TYPES = {
  ENVIRONMENT: 'environment',
  FILE: 'file',
  VAULT: 'vault',
  DATABASE: 'database'
};

/**
 * Encryption algorithm for secrets
 */
const ENCRYPTION_ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32;
const IV_LENGTH = 16;
const TAG_LENGTH = 16;

/**
 * Secret Manager Class
 */
class SecretManager {
  constructor(options = {}) {
    this.encryptionKey = options.encryptionKey || this.generateEncryptionKey();
    this.storageType = options.storageType || SECRET_TYPES.ENVIRONMENT;
    this.storagePath = options.storagePath || path.join(__dirname, '..', '.secrets');
    this.vaultUrl = options.vaultUrl;
    this.vaultToken = options.vaultToken;
    this.cache = new Map();
    this.cacheTTL = options.cacheTTL || 300000; // 5 minutes
  }

  /**
   * Generate a random encryption key
   * @returns {Buffer} Encryption key
   */
  generateEncryptionKey() {
    return crypto.randomBytes(KEY_LENGTH);
  }

  /**
   * Encrypt a secret value
   * @param {string} value - Value to encrypt
   * @returns {Object} Encrypted data with IV and auth tag
   */
  encrypt(value) {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipher(ENCRYPTION_ALGORITHM, this.encryptionKey);

    cipher.setAAD(Buffer.from('TPT_SECRET'));

    let encrypted = cipher.update(value, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    const authTag = cipher.getAuthTag();

    return {
      encrypted,
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex'),
      algorithm: ENCRYPTION_ALGORITHM
    };
  }

  /**
   * Decrypt a secret value
   * @param {Object} encryptedData - Encrypted data object
   * @returns {string} Decrypted value
   */
  decrypt(encryptedData) {
    const { encrypted, iv, authTag, algorithm } = encryptedData;

    const decipher = crypto.createDecipher(algorithm, this.encryptionKey);
    decipher.setAAD(Buffer.from('TPT_SECRET'));
    decipher.setAuthTag(Buffer.from(authTag, 'hex'));

    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  }

  /**
   * Store a secret
   * @param {string} key - Secret key
   * @param {string} value - Secret value
   * @param {Object} metadata - Additional metadata
   * @returns {Promise<void>}
   */
  async storeSecret(key, value, metadata = {}) {
    const encryptedData = this.encrypt(value);
    const secretData = {
      ...encryptedData,
      key,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      metadata
    };

    switch (this.storageType) {
      case SECRET_TYPES.ENVIRONMENT:
        await this.storeInEnvironment(key, secretData);
        break;
      case SECRET_TYPES.FILE:
        await this.storeInFile(key, secretData);
        break;
      case SECRET_TYPES.VAULT:
        await this.storeInVault(key, secretData);
        break;
      case SECRET_TYPES.DATABASE:
        await this.storeInDatabase(key, secretData);
        break;
      default:
        throw new Error(`Unsupported storage type: ${this.storageType}`);
    }

    // Update cache
    this.cache.set(key, {
      value,
      metadata,
      expires: Date.now() + this.cacheTTL
    });
  }

  /**
   * Retrieve a secret
   * @param {string} key - Secret key
   * @returns {Promise<string>} Secret value
   */
  async retrieveSecret(key) {
    // Check cache first
    const cached = this.cache.get(key);
    if (cached && cached.expires > Date.now()) {
      return cached.value;
    }

    let secretData;

    switch (this.storageType) {
      case SECRET_TYPES.ENVIRONMENT:
        secretData = await this.retrieveFromEnvironment(key);
        break;
      case SECRET_TYPES.FILE:
        secretData = await this.retrieveFromFile(key);
        break;
      case SECRET_TYPES.VAULT:
        secretData = await this.retrieveFromVault(key);
        break;
      case SECRET_TYPES.DATABASE:
        secretData = await this.retrieveFromDatabase(key);
        break;
      default:
        throw new Error(`Unsupported storage type: ${this.storageType}`);
    }

    if (!secretData) {
      throw new Error(`Secret not found: ${key}`);
    }

    const value = this.decrypt(secretData);

    // Update cache
    this.cache.set(key, {
      value,
      metadata: secretData.metadata || {},
      expires: Date.now() + this.cacheTTL
    });

    return value;
  }

  /**
   * Delete a secret
   * @param {string} key - Secret key
   * @returns {Promise<void>}
   */
  async deleteSecret(key) {
    switch (this.storageType) {
      case SECRET_TYPES.ENVIRONMENT:
        await this.deleteFromEnvironment(key);
        break;
      case SECRET_TYPES.FILE:
        await this.deleteFromFile(key);
        break;
      case SECRET_TYPES.VAULT:
        await this.deleteFromVault(key);
        break;
      case SECRET_TYPES.DATABASE:
        await this.deleteFromDatabase(key);
        break;
      default:
        throw new Error(`Unsupported storage type: ${this.storageType}`);
    }

    // Remove from cache
    this.cache.delete(key);
  }

  /**
   * List all secrets
   * @returns {Promise<Array>} List of secret keys
   */
  async listSecrets() {
    switch (this.storageType) {
      case SECRET_TYPES.ENVIRONMENT:
        return this.listEnvironmentSecrets();
      case SECRET_TYPES.FILE:
        return await this.listFileSecrets();
      case SECRET_TYPES.VAULT:
        return await this.listVaultSecrets();
      case SECRET_TYPES.DATABASE:
        return await this.listDatabaseSecrets();
      default:
        throw new Error(`Unsupported storage type: ${this.storageType}`);
    }
  }

  /**
   * Store secret in environment variables
   * @param {string} key - Secret key
   * @param {Object} secretData - Secret data
   */
  async storeInEnvironment(key, secretData) {
    // In production, this would update environment variables
    // For now, we'll use a simple in-memory approach
    process.env[`TPT_SECRET_${key.toUpperCase()}`] = JSON.stringify(secretData);
  }

  /**
   * Retrieve secret from environment variables
   * @param {string} key - Secret key
   * @returns {Object} Secret data
   */
  async retrieveFromEnvironment(key) {
    const envKey = `TPT_SECRET_${key.toUpperCase()}`;
    const secretData = process.env[envKey];

    if (!secretData) {
      return null;
    }

    return JSON.parse(secretData);
  }

  /**
   * Store secret in file system
   * @param {string} key - Secret key
   * @param {Object} secretData - Secret data
   */
  async storeInFile(key, secretData) {
    const filePath = path.join(this.storagePath, `${key}.secret`);

    // Ensure directory exists
    await fs.mkdir(this.storagePath, { recursive: true });

    await fs.writeFile(filePath, JSON.stringify(secretData, null, 2), 'utf8');
  }

  /**
   * Retrieve secret from file system
   * @param {string} key - Secret key
   * @returns {Object} Secret data
   */
  async retrieveFromFile(key) {
    const filePath = path.join(this.storagePath, `${key}.secret`);

    try {
      const data = await fs.readFile(filePath, 'utf8');
      return JSON.parse(data);
    } catch (error) {
      if (error.code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  /**
   * Store secret in HashiCorp Vault
   * @param {string} key - Secret key
   * @param {Object} secretData - Secret data
   */
  async storeInVault(key, secretData) {
    // Implementation for HashiCorp Vault
    // This would make HTTP requests to Vault API
    throw new Error('Vault storage not implemented yet');
  }

  /**
   * Retrieve secret from HashiCorp Vault
   * @param {string} key - Secret key
   * @returns {Object} Secret data
   */
  async retrieveFromVault(key) {
    // Implementation for HashiCorp Vault
    throw new Error('Vault storage not implemented yet');
  }

  /**
   * Store secret in database
   * @param {string} key - Secret key
   * @param {Object} secretData - Secret data
   */
  async storeInDatabase(key, secretData) {
    // Implementation for database storage
    // This would use the database connection
    throw new Error('Database storage not implemented yet');
  }

  /**
   * Retrieve secret from database
   * @param {string} key - Secret key
   * @returns {Object} Secret data
   */
  async retrieveFromDatabase(key) {
    // Implementation for database storage
    throw new Error('Database storage not implemented yet');
  }

  /**
   * Delete secret from environment
   * @param {string} key - Secret key
   */
  async deleteFromEnvironment(key) {
    const envKey = `TPT_SECRET_${key.toUpperCase()}`;
    delete process.env[envKey];
  }

  /**
   * Delete secret from file system
   * @param {string} key - Secret key
   */
  async deleteFromFile(key) {
    const filePath = path.join(this.storagePath, `${key}.secret`);

    try {
      await fs.unlink(filePath);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }
  }

  /**
   * Delete secret from Vault
   * @param {string} key - Secret key
   */
  async deleteFromVault(key) {
    throw new Error('Vault deletion not implemented yet');
  }

  /**
   * Delete secret from database
   * @param {string} key - Secret key
   */
  async deleteFromDatabase(key) {
    throw new Error('Database deletion not implemented yet');
  }

  /**
   * List secrets from environment
   * @returns {Array} List of secret keys
   */
  listEnvironmentSecrets() {
    return Object.keys(process.env)
      .filter(key => key.startsWith('TPT_SECRET_'))
      .map(key => key.replace('TPT_SECRET_', '').toLowerCase());
  }

  /**
   * List secrets from file system
   * @returns {Promise<Array>} List of secret keys
   */
  async listFileSecrets() {
    try {
      const files = await fs.readdir(this.storagePath);
      return files
        .filter(file => file.endsWith('.secret'))
        .map(file => file.replace('.secret', ''));
    } catch (error) {
      return [];
    }
  }

  /**
   * List secrets from Vault
   * @returns {Promise<Array>} List of secret keys
   */
  async listVaultSecrets() {
    throw new Error('Vault listing not implemented yet');
  }

  /**
   * List secrets from database
   * @returns {Promise<Array>} List of secret keys
   */
  async listDatabaseSecrets() {
    throw new Error('Database listing not implemented yet');
  }

  /**
   * Rotate encryption key
   * @param {Buffer} newKey - New encryption key
   * @returns {Promise<void>}
   */
  async rotateEncryptionKey(newKey) {
    const secrets = await this.listSecrets();

    for (const key of secrets) {
      const value = await this.retrieveSecret(key);
      const metadata = this.cache.get(key)?.metadata || {};

      // Re-encrypt with new key
      const oldKey = this.encryptionKey;
      this.encryptionKey = newKey;

      try {
        await this.storeSecret(key, value, metadata);
      } catch (error) {
        // Rollback to old key on error
        this.encryptionKey = oldKey;
        throw error;
      }
    }

    this.encryptionKey = newKey;
  }

  /**
   * Validate secret format
   * @param {string} key - Secret key
   * @param {string} value - Secret value
   * @returns {boolean} True if valid
   */
  validateSecret(key, value) {
    if (!key || typeof key !== 'string' || key.length === 0) {
      throw new Error('Secret key must be a non-empty string');
    }

    if (!value || typeof value !== 'string' || value.length === 0) {
      throw new Error('Secret value must be a non-empty string');
    }

    // Validate key format (alphanumeric, underscore, dash)
    if (!/^[a-zA-Z0-9_-]+$/.test(key)) {
      throw new Error('Secret key must contain only alphanumeric characters, underscores, and dashes');
    }

    return true;
  }

  /**
   * Get secret metadata
   * @param {string} key - Secret key
   * @returns {Object} Secret metadata
   */
  getSecretMetadata(key) {
    const cached = this.cache.get(key);
    return cached ? cached.metadata : {};
  }

  /**
   * Clear cache
   */
  clearCache() {
    this.cache.clear();
  }

  /**
   * Get cache statistics
   * @returns {Object} Cache statistics
   */
  getCacheStats() {
    const now = Date.now();
    const validEntries = Array.from(this.cache.values()).filter(item => item.expires > now);

    return {
      size: this.cache.size,
      validEntries: validEntries.length,
      ttl: this.cacheTTL
    };
  }
}

/**
 * Create a secret manager instance
 * @param {Object} options - Configuration options
 * @returns {SecretManager} Secret manager instance
 */
function createSecretManager(options = {}) {
  return new SecretManager(options);
}

/**
 * Initialize secrets from environment variables
 * @param {SecretManager} secretManager - Secret manager instance
 * @returns {Promise<void>}
 */
async function initializeSecrets(secretManager) {
  const secretMappings = {
    'jwt-secret': process.env.JWT_SECRET,
    'db-password': process.env.DB_PASSWORD,
    'redis-password': process.env.REDIS_PASSWORD,
    'smtp-password': process.env.SMTP_PASSWORD,
    'sendgrid-api-key': process.env.SENDGRID_API_KEY,
    'stripe-secret-key': process.env.STRIPE_SECRET_KEY,
    'web3-private-key': process.env.WEB3_PRIVATE_KEY
  };

  for (const [key, value] of Object.entries(secretMappings)) {
    if (value) {
      try {
        secretManager.validateSecret(key, value);
        await secretManager.storeSecret(key, value, {
          source: 'environment',
          initialized: true
        });
        console.log(`✅ Secret initialized: ${key}`);
      } catch (error) {
        console.error(`❌ Failed to initialize secret ${key}:`, error.message);
      }
    }
  }
}

module.exports = {
  SECRET_TYPES,
  SecretManager,
  createSecretManager,
  initializeSecrets
};
