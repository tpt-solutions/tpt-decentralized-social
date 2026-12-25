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

// Mock external dependencies.
// NOTE: config/database is intentionally NOT mocked; integration tests use the real test database.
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
