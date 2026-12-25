/**
 * Jest Global Setup
 * Runs once before all test suites
 */

// Load test env before config/database reads DB_* variables
require('dotenv').config({ path: '.env.test' });

const { db } = require('../config/database');

module.exports = async () => {
  console.log('🚀 Setting up test environment...');

  // Date tests assume UTC; pin the timezone so results don't depend on the machine.
  // Set before workers spawn so they inherit it.
  process.env.TZ = 'UTC';

  try {
    // Verify the test database is reachable, then release the connection
    if (db && typeof db.connect === 'function') {
      await db.connect();
      console.log('✅ Test database connected');
      await db.end();
    }

    // Set up test environment variables
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret';
    // Test-only key for encrypting private keys at rest (never used outside tests)
    process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || '0'.repeat(63) + '1';
    process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://test:test@localhost:5432/test_db';
    // Placeholder Stripe settings; tests stub the Stripe API and sign webhooks locally
    process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || 'sk_test_placeholder';
    process.env.STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || 'whsec_test_secret';
    process.env.STRIPE_PRICE_BASIC = process.env.STRIPE_PRICE_BASIC || 'price_basic_test';
    process.env.STRIPE_PRICE_PRO = process.env.STRIPE_PRICE_PRO || 'price_pro_test';

    // Create test directories if needed
    const fs = require('fs');
    const path = require('path');

    const testDirs = [
      'tests/unit',
      'tests/integration',
      'tests/e2e',
      'coverage'
    ];

    testDirs.forEach(dir => {
      const fullPath = path.join(process.cwd(), dir);
      if (!fs.existsSync(fullPath)) {
        fs.mkdirSync(fullPath, { recursive: true });
        console.log(`📁 Created test directory: ${dir}`);
      }
    });

    console.log('✅ Global test setup complete');

  } catch (error) {
    console.error('❌ Global test setup failed:', error);
    throw error;
  }
};
