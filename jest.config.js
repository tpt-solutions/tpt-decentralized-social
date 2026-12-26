/**
 * Jest Configuration
 * Comprehensive testing setup for the TPT Decentralized Social Network
 */

module.exports = {
  // Test environment
  testEnvironment: 'node',

  // Test file patterns
  testMatch: [
    '<rootDir>/tests/**/*.test.js',
    '<rootDir>/tests/**/*.spec.js',
    '<rootDir>/**/__tests__/**/*.js',
    '<rootDir>/**/?(*.)+(spec|test).js'
  ],

  // Test directory
  testPathIgnorePatterns: [
    '<rootDir>/node_modules/',
    '<rootDir>/tests/e2e/',
    '<rootDir>/coverage/',
    // Legacy standalone runner with no Jest tests; the real suites live in tests/
    '<rootDir>/test.js'
  ],

  // Coverage configuration
  // Modules the running app uses and that have tests. Legacy root-level modules
  // (analytics.js, moderation.js, ...) and the unused services/ and models/ folders
  // are excluded until they are wired in and tested. Add files here as they are covered.
  collectCoverageFrom: [
    'app.js',
    'routes/auth.js',
    'routes/posts.js',
    'routes/admin.js',
    'routes/mfa.js',
    'routes/payments.js',
    'routes/account.js',
    'middleware/permissions.js',
    'middleware/rateLimit.js',
    'utils/auth.js',
    'utils/mailer.js',
    'utils/secretBox.js',
    'utils/totp.js',
    'utils/mfa.js',
    'utils/plans.js',
    'utils/did.js',
    'utils/chainWatcher.js',
    'utils/ipfs.js',
    'utils/ipfsJobs.js',
    'utils/renewals.js',
    'utils/stripe.js',
    'utils/string.js',
    'utils/date.js',
    'config/database.js'
  ],


  coverageDirectory: 'coverage',
  coverageReporters: [
    'text',
    'lcov',
    'html',
    'json'
  ],

  // Coverage thresholds
  // Set just below the measured values for the files listed in collectCoverageFrom.
  // Raise these as coverage improves; do not lower them to make CI pass.
  coverageThreshold: {
    global: {
      branches: 71,
      functions: 82,
      lines: 82,
      statements: 81
    }
  },

  // Test setup
  setupFilesAfterEnv: ['<rootDir>/tests/setup.js'],

  // Module name mapping
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
    '^@utils/(.*)$': '<rootDir>/utils/$1',
    '^@models/(.*)$': '<rootDir>/models/$1',
    '^@services/(.*)$': '<rootDir>/services/$1',
    '^@middleware/(.*)$': '<rootDir>/middleware/$1',
    '^@config/(.*)$': '<rootDir>/config/$1',
    '^@routes/(.*)$': '<rootDir>/routes/$1'
  },

  // Transform configuration
  transform: {
    '^.+\\.js$': 'babel-jest'
  },

  // Test timeout
  testTimeout: 10000,

  // Verbose output
  verbose: true,

  // Clear mocks between tests
  clearMocks: true,

  // Restore mocks between tests
  restoreMocks: true,

  // Maximum number of workers
  maxWorkers: '50%',

  // Error handling
  bail: false,

  // Global setup and teardown
  globalSetup: '<rootDir>/tests/globalSetup.js',
  globalTeardown: '<rootDir>/tests/globalTeardown.js'
};
