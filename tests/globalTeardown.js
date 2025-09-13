/**
 * Jest Global Teardown
 * Runs once after all test suites
 */

const { db } = require('../config/database');

module.exports = async () => {
  console.log('🧹 Cleaning up test environment...');

  try {
    // Close database connections
    if (db && typeof db.end === 'function') {
      await db.end();
      console.log('✅ Test database connection closed');
    }

    // Clean up test files and directories
    const fs = require('fs');
    const path = require('path');

    const cleanupDirs = [
      'tests/temp',
      'tests/uploads'
    ];

    cleanupDirs.forEach(dir => {
      const fullPath = path.join(process.cwd(), dir);
      if (fs.existsSync(fullPath)) {
        fs.rmSync(fullPath, { recursive: true, force: true });
        console.log(`🗑️ Cleaned up test directory: ${dir}`);
      }
    });

    // Reset environment variables
    delete process.env.NODE_ENV;
    delete process.env.JWT_SECRET;
    delete process.env.DATABASE_URL;

    console.log('✅ Global test teardown complete');

  } catch (error) {
    console.error('❌ Global test teardown failed:', error);
    throw error;
  }
};
