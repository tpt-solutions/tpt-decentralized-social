/**
 * Jest Global Setup
 * Runs once before all test suites
 */

const { db } = require('../config/database');

module.exports = async () => {
  console.log('🚀 Setting up test environment...');

  try {
    // Ensure test database connection
    if (db && typeof db.connect === 'function') {
      await db.connect();
      console.log('✅ Test database connected');
    }

    // Set up test environment variables
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret';
    process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://test:test@localhost:5432/test_db';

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
