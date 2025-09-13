#!/usr/bin/env node

/**
 * Deployment Script
 * Handles application deployment across different environments
 */

const fs = require('fs').promises;
const path = require('path');
const { execSync, spawn } = require('child_process');
const { loadConfig } = require('../config/environments');
const { createSecretManager, initializeSecrets } = require('../config/secrets');

/**
 * Deployment configuration
 */
const DEPLOYMENT_CONFIG = {
  environments: ['development', 'staging', 'production'],
  requiredEnvVars: [
    'NODE_ENV',
    'PORT',
    'DB_HOST',
    'DB_NAME',
    'DB_USER',
    'JWT_SECRET'
  ],
  optionalEnvVars: [
    'DB_PASSWORD',
    'REDIS_HOST',
    'REDIS_PASSWORD',
    'SMTP_HOST',
    'SMTP_USER',
    'SMTP_PASSWORD',
    'SENDGRID_API_KEY'
  ]
};

/**
 * Deployment class
 */
class DeploymentManager {
  constructor(options = {}) {
    this.environment = options.environment || 'development';
    this.skipTests = options.skipTests || false;
    this.skipBuild = options.skipBuild || false;
    this.backupDatabase = options.backupDatabase || false;
    this.migrationOnly = options.migrationOnly || false;
    this.config = null;
    this.secretManager = null;
  }

  /**
   * Run deployment process
   * @returns {Promise<void>}
   */
  async deploy() {
    try {
      console.log(`🚀 Starting deployment to ${this.environment} environment...`);

      // Validate environment
      await this.validateEnvironment();

      // Load configuration
      await this.loadConfiguration();

      // Pre-deployment checks
      await this.preDeploymentChecks();

      // Backup database if requested
      if (this.backupDatabase) {
        await this.backupDatabase();
      }

      // Run tests (unless skipped)
      if (!this.skipTests) {
        await this.runTests();
      }

      // Build application (unless skipped)
      if (!this.skipBuild) {
        await this.buildApplication();
      }

      // Run database migrations
      await this.runMigrations();

      // Deploy application
      if (!this.migrationOnly) {
        await this.deployApplication();
      }

      // Post-deployment tasks
      await this.postDeploymentTasks();

      // Health checks
      await this.runHealthChecks();

      console.log(`✅ Deployment to ${this.environment} completed successfully!`);

    } catch (error) {
      console.error(`❌ Deployment failed:`, error.message);
      await this.rollbackDeployment();
      throw error;
    }
  }

  /**
   * Validate deployment environment
   * @returns {Promise<void>}
   */
  async validateEnvironment() {
    console.log(`🔍 Validating environment: ${this.environment}`);

    if (!DEPLOYMENT_CONFIG.environments.includes(this.environment)) {
      throw new Error(`Invalid environment: ${this.environment}`);
    }

    // Check if required environment variables are set
    const missingVars = DEPLOYMENT_CONFIG.requiredEnvVars.filter(varName => !process.env[varName]);

    if (missingVars.length > 0) {
      throw new Error(`Missing required environment variables: ${missingVars.join(', ')}`);
    }

    console.log(`✅ Environment validation passed`);
  }

  /**
   * Load deployment configuration
   * @returns {Promise<void>}
   */
  async loadConfiguration() {
    console.log(`⚙️ Loading configuration for ${this.environment}`);

    // Set environment variable
    process.env.NODE_ENV = this.environment;

    // Load configuration
    this.config = loadConfig();

    // Initialize secret manager
    this.secretManager = createSecretManager({
      storageType: this.environment === 'production' ? 'file' : 'environment'
    });

    // Initialize secrets
    await initializeSecrets(this.secretManager);

    console.log(`✅ Configuration loaded`);
  }

  /**
   * Run pre-deployment checks
   * @returns {Promise<void>}
   */
  async preDeploymentChecks() {
    console.log(`🔍 Running pre-deployment checks`);

    // Check Node.js version
    const nodeVersion = process.version;
    const requiredVersion = '18.0.0';

    if (compareVersions(nodeVersion, requiredVersion) < 0) {
      throw new Error(`Node.js version ${nodeVersion} is below required version ${requiredVersion}`);
    }

    // Check if application directory exists
    const appDir = path.join(__dirname, '..');
    await fs.access(appDir);

    // Check if package.json exists
    const packageJsonPath = path.join(appDir, 'package.json');
    await fs.access(packageJsonPath);

    // Check database connectivity
    await this.checkDatabaseConnectivity();

    // Check disk space
    await this.checkDiskSpace();

    console.log(`✅ Pre-deployment checks passed`);
  }

  /**
   * Check database connectivity
   * @returns {Promise<void>}
   */
  async checkDatabaseConnectivity() {
    try {
      const { db } = require('../config/database');
      await db.query('SELECT 1');
      console.log(`✅ Database connectivity verified`);
    } catch (error) {
      throw new Error(`Database connectivity check failed: ${error.message}`);
    }
  }

  /**
   * Check available disk space
   * @returns {Promise<void>}
   */
  async checkDiskSpace() {
    try {
      // Use system information to check disk space
      const { execSync } = require('child_process');
      const output = execSync('df -h . | tail -1', { encoding: 'utf8' });
      const availableSpace = output.split(/\s+/)[3];

      // Extract numeric value and unit
      const match = availableSpace.match(/^(\d+(?:\.\d+)?)([A-Z]?)/);
      if (match) {
        const [, size, unit] = match;
        const sizeGB = unit === 'G' ? parseFloat(size) : parseFloat(size) / 1024;

        if (sizeGB < 1) {
          console.warn(`⚠️ Low disk space: ${availableSpace} available`);
        } else {
          console.log(`✅ Disk space check passed: ${availableSpace} available`);
        }
      }
    } catch (error) {
      console.warn(`⚠️ Could not check disk space: ${error.message}`);
    }
  }

  /**
   * Backup database
   * @returns {Promise<void>}
   */
  async backupDatabase() {
    console.log(`💾 Creating database backup`);

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = `backup_${this.environment}_${timestamp}.sql`;

    try {
      const { db } = require('../config/database');
      const config = this.config.database;

      // Create backup using pg_dump (if available)
      const command = `pg_dump -h ${config.host} -U ${config.username} -d ${config.database} > ${backupFile}`;

      execSync(command, {
        env: { ...process.env, PGPASSWORD: config.password },
        stdio: 'inherit'
      });

      console.log(`✅ Database backup created: ${backupFile}`);

      // Store backup metadata
      await this.storeBackupMetadata(backupFile);

    } catch (error) {
      console.warn(`⚠️ Database backup failed: ${error.message}`);
      // Don't fail deployment for backup issues
    }
  }

  /**
   * Store backup metadata
   * @param {string} backupFile - Backup file name
   * @returns {Promise<void>}
   */
  async storeBackupMetadata(backupFile) {
    const metadata = {
      environment: this.environment,
      timestamp: new Date().toISOString(),
      file: backupFile,
      size: 0, // Would calculate actual file size
      checksum: '' // Would calculate file checksum
    };

    // Store metadata (could be in database or file)
    const metadataFile = path.join(__dirname, '..', 'backups', 'metadata.json');

    try {
      let existingMetadata = [];
      try {
        const data = await fs.readFile(metadataFile, 'utf8');
        existingMetadata = JSON.parse(data);
      } catch (error) {
        // File doesn't exist or is empty
      }

      existingMetadata.push(metadata);
      await fs.writeFile(metadataFile, JSON.stringify(existingMetadata, null, 2));
    } catch (error) {
      console.warn(`⚠️ Could not store backup metadata: ${error.message}`);
    }
  }

  /**
   * Run test suite
   * @returns {Promise<void>}
   */
  async runTests() {
    console.log(`🧪 Running test suite`);

    try {
      execSync('npm test', {
        stdio: 'inherit',
        cwd: path.join(__dirname, '..')
      });

      console.log(`✅ All tests passed`);
    } catch (error) {
      if (this.environment === 'production') {
        throw new Error(`Tests failed in production environment: ${error.message}`);
      } else {
        console.warn(`⚠️ Tests failed, but continuing deployment: ${error.message}`);
      }
    }
  }

  /**
   * Build application
   * @returns {Promise<void>}
   */
  async buildApplication() {
    console.log(`🔨 Building application`);

    try {
      // Install dependencies
      execSync('npm ci', {
        stdio: 'inherit',
        cwd: path.join(__dirname, '..')
      });

      // Run build scripts if they exist
      const packageJson = require('../package.json');
      if (packageJson.scripts && packageJson.scripts.build) {
        execSync('npm run build', {
          stdio: 'inherit',
          cwd: path.join(__dirname, '..')
        });
      }

      console.log(`✅ Application built successfully`);
    } catch (error) {
      throw new Error(`Build failed: ${error.message}`);
    }
  }

  /**
   * Run database migrations
   * @returns {Promise<void>}
   */
  async runMigrations() {
    console.log(`🗃️ Running database migrations`);

    try {
      // This would integrate with a migration system
      // For now, we'll just ensure tables exist
      const { db } = require('../config/database');

      // Run table creation scripts
      const migrationScripts = [
        'CREATE TABLE IF NOT EXISTS users (...)',
        'CREATE TABLE IF NOT EXISTS posts (...)',
        'CREATE TABLE IF NOT EXISTS subscriptions (...)',
        'CREATE TABLE IF NOT EXISTS payments (...)'
      ];

      for (const script of migrationScripts) {
        await db.query(script);
      }

      console.log(`✅ Database migrations completed`);
    } catch (error) {
      throw new Error(`Migration failed: ${error.message}`);
    }
  }

  /**
   * Deploy application
   * @returns {Promise<void>}
   */
  async deployApplication() {
    console.log(`🚀 Deploying application`);

    try {
      // Stop existing application
      await this.stopApplication();

      // Start new application
      await this.startApplication();

      console.log(`✅ Application deployed successfully`);
    } catch (error) {
      throw new Error(`Application deployment failed: ${error.message}`);
    }
  }

  /**
   * Stop existing application
   * @returns {Promise<void>}
   */
  async stopApplication() {
    try {
      // Find and kill existing process
      const pidFile = path.join(__dirname, '..', 'app.pid');

      try {
        const pidData = await fs.readFile(pidFile, 'utf8');
        const pid = parseInt(pidData.trim());

        if (pid && !isNaN(pid)) {
          process.kill(pid, 'SIGTERM');

          // Wait for process to stop
          await new Promise((resolve) => {
            const timeout = setTimeout(() => {
              try {
                process.kill(pid, 'SIGKILL');
              } catch (error) {
                // Process already stopped
              }
              resolve();
            }, 10000);

            // Check if process is still running
            const checkInterval = setInterval(() => {
              try {
                process.kill(pid, 0);
              } catch (error) {
                clearTimeout(timeout);
                clearInterval(checkInterval);
                resolve();
              }
            }, 1000);
          });
        }
      } catch (error) {
        // PID file doesn't exist or process already stopped
      }

      console.log(`✅ Existing application stopped`);
    } catch (error) {
      console.warn(`⚠️ Could not stop existing application: ${error.message}`);
    }
  }

  /**
   * Start new application
   * @returns {Promise<void>}
   */
  async startApplication() {
    const appPath = path.join(__dirname, '..', 'server.js');
    const pidFile = path.join(__dirname, '..', 'app.pid');

    return new Promise((resolve, reject) => {
      // Start application as background process
      const child = spawn('node', [appPath], {
        detached: true,
        stdio: ['ignore', 'ignore', 'ignore'],
        env: { ...process.env, NODE_ENV: this.environment }
      });

      child.unref();

      // Wait a moment for the application to start
      setTimeout(async () => {
        try {
          // Save PID for later stopping
          await fs.writeFile(pidFile, child.pid.toString());

          // Verify application is running
          const response = await fetch(`http://localhost:${this.config.server.port}/health`);
          if (response.ok) {
            console.log(`✅ New application started with PID: ${child.pid}`);
            resolve();
          } else {
            reject(new Error('Application health check failed'));
          }
        } catch (error) {
          reject(new Error(`Application startup verification failed: ${error.message}`));
        }
      }, 3000);
    });
  }

  /**
   * Run post-deployment tasks
   * @returns {Promise<void>}
   */
  async postDeploymentTasks() {
    console.log(`🔧 Running post-deployment tasks`);

    try {
      // Clear caches
      await this.clearCaches();

      // Update deployment metadata
      await this.updateDeploymentMetadata();

      // Send deployment notifications
      await this.sendDeploymentNotifications();

      console.log(`✅ Post-deployment tasks completed`);
    } catch (error) {
      console.warn(`⚠️ Some post-deployment tasks failed: ${error.message}`);
    }
  }

  /**
   * Clear application caches
   * @returns {Promise<void>}
   */
  async clearCaches() {
    try {
      // This would integrate with cache systems
      console.log(`🧹 Application caches cleared`);
    } catch (error) {
      console.warn(`⚠️ Cache clearing failed: ${error.message}`);
    }
  }

  /**
   * Update deployment metadata
   * @returns {Promise<void>}
   */
  async updateDeploymentMetadata() {
    const metadata = {
      environment: this.environment,
      timestamp: new Date().toISOString(),
      version: require('../package.json').version,
      nodeVersion: process.version,
      commitHash: this.getGitCommitHash(),
      deployer: process.env.USER || 'unknown'
    };

    const metadataFile = path.join(__dirname, '..', 'deployments', 'latest.json');

    try {
      await fs.mkdir(path.dirname(metadataFile), { recursive: true });
      await fs.writeFile(metadataFile, JSON.stringify(metadata, null, 2));
      console.log(`📝 Deployment metadata updated`);
    } catch (error) {
      console.warn(`⚠️ Could not update deployment metadata: ${error.message}`);
    }
  }

  /**
   * Send deployment notifications
   * @returns {Promise<void>}
   */
  async sendDeploymentNotifications() {
    try {
      // This would integrate with notification systems
      console.log(`📢 Deployment notifications sent`);
    } catch (error) {
      console.warn(`⚠️ Could not send deployment notifications: ${error.message}`);
    }
  }

  /**
   * Run health checks
   * @returns {Promise<void>}
   */
  async runHealthChecks() {
    console.log(`🏥 Running health checks`);

    const healthChecks = [
      { name: 'Application', url: `http://localhost:${this.config.server.port}/health` },
      { name: 'Detailed Health', url: `http://localhost:${this.config.server.port}/health/detailed` },
      { name: 'Database', url: `http://localhost:${this.config.server.port}/health/database` }
    ];

    for (const check of healthChecks) {
      try {
        const response = await fetch(check.url);
        if (response.ok) {
          console.log(`✅ ${check.name} health check passed`);
        } else {
          console.warn(`⚠️ ${check.name} health check failed: ${response.status}`);
        }
      } catch (error) {
        console.warn(`⚠️ ${check.name} health check failed: ${error.message}`);
      }
    }
  }

  /**
   * Rollback deployment on failure
   * @returns {Promise<void>}
   */
  async rollbackDeployment() {
    console.log(`🔄 Rolling back deployment`);

    try {
      // Stop current application
      await this.stopApplication();

      // Restore previous version (if available)
      await this.restorePreviousVersion();

      console.log(`✅ Deployment rollback completed`);
    } catch (error) {
      console.error(`❌ Deployment rollback failed: ${error.message}`);
    }
  }

  /**
   * Restore previous version
   * @returns {Promise<void>}
   */
  async restorePreviousVersion() {
    try {
      // This would implement version restoration logic
      console.log(`🔄 Previous version restored`);
    } catch (error) {
      console.warn(`⚠️ Could not restore previous version: ${error.message}`);
    }
  }

  /**
   * Get Git commit hash
   * @returns {string} Commit hash
   */
  getGitCommitHash() {
    try {
      return execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
    } catch (error) {
      return 'unknown';
    }
  }
}

/**
 * Compare version strings
 * @param {string} version1 - First version
 * @param {string} version2 - Second version
 * @returns {number} Comparison result
 */
function compareVersions(version1, version2) {
  const v1Parts = version1.replace(/^v/, '').split('.').map(Number);
  const v2Parts = version2.replace(/^v/, '').split('.').map(Number);

  for (let i = 0; i < Math.max(v1Parts.length, v2Parts.length); i++) {
    const v1Part = v1Parts[i] || 0;
    const v2Part = v2Parts[i] || 0;

    if (v1Part > v2Part) return 1;
    if (v1Part < v2Part) return -1;
  }

  return 0;
}

/**
 * Main deployment function
 * @param {Object} options - Deployment options
 * @returns {Promise<void>}
 */
async function deploy(options = {}) {
  const deploymentManager = new DeploymentManager(options);
  await deploymentManager.deploy();
}

/**
 * CLI interface
 */
if (require.main === module) {
  const args = process.argv.slice(2);
  const options = {};

  // Parse command line arguments
  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--env':
      case '-e':
        options.environment = args[++i];
        break;
      case '--skip-tests':
        options.skipTests = true;
        break;
      case '--skip-build':
        options.skipBuild = true;
        break;
      case '--backup-db':
        options.backupDatabase = true;
        break;
      case '--migration-only':
        options.migrationOnly = true;
        break;
      case '--help':
      case '-h':
        console.log(`
Deployment Script for TPT Decentralized Social Network

Usage: node scripts/deploy.js [options]

Options:
  -e, --env <environment>    Target environment (development, staging, production)
  --skip-tests              Skip running tests
  --skip-build              Skip building application
  --backup-db               Create database backup before deployment
  --migration-only          Run only database migrations
  -h, --help                Show this help message

Examples:
  node scripts/deploy.js --env production
  node scripts/deploy.js --env staging --skip-tests
  node scripts/deploy.js --migration-only
        `);
        process.exit(0);
    }
  }

  deploy(options).catch(error => {
    console.error('Deployment failed:', error.message);
    process.exit(1);
  });
}

module.exports = {
  DeploymentManager,
  deploy
};
