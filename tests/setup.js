/**
 * Jest Test Setup
 * Global test configuration and utilities
 */

// Load environment variables for testing
require('dotenv').config({ path: '.env.test' });

// Set test environment
process.env.NODE_ENV = 'test';

// Mock console methods to reduce noise during tests
const originalConsoleError = console.error;
const originalConsoleWarn = console.warn;

beforeAll(() => {
  // Suppress console warnings and errors during tests unless explicitly needed
  console.error = jest.fn();
  console.warn = jest.fn();
});

afterAll(() => {
  // Restore original console methods
  console.error = originalConsoleError;
  console.warn = originalConsoleWarn;
});

// Global test utilities
global.testUtils = {
  // Generate random test data
  generateRandomString: (length = 10) => {
    return Math.random().toString(36).substring(2, length + 2);
  },

  generateRandomEmail: () => {
    return `${Math.random().toString(36).substring(2, 10)}@test.com`;
  },

  generateRandomId: () => {
    return Math.floor(Math.random() * 1000000);
  },

  // Mock request/response objects
  createMockRequest: (overrides = {}) => {
    return {
      body: {},
      query: {},
      params: {},
      headers: {},
      ip: '127.0.0.1',
      method: 'GET',
      url: '/test',
      user: null,
      ...overrides
    };
  },

  createMockResponse: () => {
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
      setHeader: jest.fn().mockReturnThis(),
      getHeader: jest.fn().mockReturnThis(),
      end: jest.fn().mockReturnThis()
    };
    return res;
  },

  createMockNext: () => {
    return jest.fn();
  }
};

// Custom Jest matchers
expect.extend({
  toBeValidUUID(received) {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const pass = uuidRegex.test(received);

    return {
      message: () => `expected ${received} to be a valid UUID`,
      pass
    };
  },

  toBeValidEmail(received) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const pass = emailRegex.test(received);

    return {
      message: () => `expected ${received} to be a valid email`,
      pass
    };
  },

  toBeWithinRange(received, min, max) {
    const pass = received >= min && received <= max;

    return {
      message: () => `expected ${received} to be within range [${min}, ${max}]`,
      pass
    };
  }
});

// Mock external dependencies
jest.mock('../config/database', () => ({
  db: {
    query: jest.fn(),
    connect: jest.fn(),
    end: jest.fn()
  }
}));

jest.mock('../cache', () => ({
  cacheManager: {
    analyticsCache: {
      get: jest.fn(),
      set: jest.fn(),
      delete: jest.fn()
    },
    userCache: {
      get: jest.fn(),
      set: jest.fn(),
      delete: jest.fn()
    }
  }
}));

// Mock file system for tests
jest.mock('fs', () => ({
  promises: {
    readFile: jest.fn(),
    writeFile: jest.fn(),
    unlink: jest.fn(),
    access: jest.fn(),
    stat: jest.fn(),
    mkdir: jest.fn(),
    readdir: jest.fn(),
    copyFile: jest.fn(),
    rename: jest.fn(),
    rm: jest.fn()
  },
  createReadStream: jest.fn(),
  createWriteStream: jest.fn()
}));

jest.mock('fs').promises;

// Mock crypto for consistent testing
jest.mock('crypto', () => ({
  randomBytes: jest.fn((size) => Buffer.from('0'.repeat(size))),
  createHash: jest.fn(() => ({
    update: jest.fn().mockReturnThis(),
    digest: jest.fn().mockReturnValue('mocked_hash')
  })),
  createHmac: jest.fn(() => ({
    update: jest.fn().mockReturnThis(),
    digest: jest.fn().mockReturnValue('mocked_hmac')
  })),
  pbkdf2Sync: jest.fn(() => Buffer.from('mocked_key')),
  timingSafeEqual: jest.fn((a, b) => a.equals(b))
}));

// Mock fetch for HTTP requests
global.fetch = jest.fn(() =>
  Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve({}),
    text: () => Promise.resolve(''),
    headers: new Map()
  })
);

// Set longer timeout for integration tests
jest.setTimeout(30000);
