/**
 * Test Helpers
 * Utility functions for setting up and cleaning up test data
 */

const { db } = require('../../config/database');
const { hashPassword } = require('../../utils/encryption');

/**
 * Create a test user in the database
 * @param {Object} userData - User data
 * @returns {Promise<Object>} Created user
 */
async function createTestUser(userData) {
  const {
    email,
    password,
    username,
    firstName = 'Test',
    lastName = 'User',
    role = 'user'
  } = userData;

  try {
    // Hash password
    const { hash: passwordHash, salt } = hashPassword(password);

    // Insert user into database
    const query = `
      INSERT INTO users (
        email, password_hash, password_salt, username,
        first_name, last_name, role, created_at, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
      RETURNING id, email, username, first_name, last_name, role, created_at
    `;

    const values = [
      email,
      passwordHash,
      salt,
      username,
      firstName,
      lastName,
      role
    ];

    const result = await db.query(query, values);
    return result.rows[0];

  } catch (error) {
    console.error('Error creating test user:', error);
    throw error;
  }
}

/**
 * Create a test post in the database
 * @param {Object} postData - Post data
 * @returns {Promise<Object>} Created post
 */
async function createTestPost(postData) {
  const {
    userId,
    title,
    content,
    type = 'text',
    status = 'published',
    tags = []
  } = postData;

  try {
    const query = `
      INSERT INTO posts (
        user_id, title, content, type, status, tags, created_at, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
      RETURNING id, user_id, title, content, type, status, tags, created_at
    `;

    const values = [userId, title, content, type, status, JSON.stringify(tags)];
    const result = await db.query(query, values);

    return result.rows[0];

  } catch (error) {
    console.error('Error creating test post:', error);
    throw error;
  }
}

/**
 * Create a test subscription in the database
 * @param {Object} subscriptionData - Subscription data
 * @returns {Promise<Object>} Created subscription
 */
async function createTestSubscription(subscriptionData) {
  const {
    userId,
    tierId = 'free',
    billingCycle = 'monthly',
    status = 'active',
    currentPeriodStart,
    currentPeriodEnd
  } = subscriptionData;

  try {
    const query = `
      INSERT INTO subscriptions (
        user_id, tier_id, billing_cycle, status,
        current_period_start, current_period_end, created_at, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
      RETURNING id, user_id, tier_id, billing_cycle, status,
               current_period_start, current_period_end, created_at
    `;

    const values = [
      userId,
      tierId,
      billingCycle,
      status,
      currentPeriodStart || new Date(),
      currentPeriodEnd || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    ];

    const result = await db.query(query, values);
    return result.rows[0];

  } catch (error) {
    console.error('Error creating test subscription:', error);
    throw error;
  }
}

/**
 * Clean up test data from database
 * @param {string} tableName - Table name
 * @param {string|number} id - Record ID to delete
 * @returns {Promise<void>}
 */
async function cleanupTestData(tableName, id) {
  try {
    const query = `DELETE FROM ${tableName} WHERE id = $1`;
    await db.query(query, [id]);
  } catch (error) {
    console.error(`Error cleaning up test data from ${tableName}:`, error);
  }
}

/**
 * Clean up all test data
 * @returns {Promise<void>}
 */
async function cleanupAllTestData() {
  try {
    // Clean up in reverse order of dependencies
    const tables = [
      'payments',
      'subscriptions',
      'posts',
      'users'
    ];

    for (const table of tables) {
      try {
        // Delete test records (assuming test records have specific patterns)
        const query = `DELETE FROM ${table} WHERE email LIKE '%test%' OR username LIKE '%test%'`;
        await db.query(query);
      } catch (error) {
        console.error(`Error cleaning up ${table}:`, error);
      }
    }

    console.log('✅ All test data cleaned up');
  } catch (error) {
    console.error('Error during test data cleanup:', error);
  }
}

/**
 * Generate random test data
 * @param {string} type - Type of data to generate
 * @param {Object} options - Generation options
 * @returns {any} Generated data
 */
function generateTestData(type, options = {}) {
  switch (type) {
    case 'email':
      return `test${Date.now()}@example.com`;

    case 'username':
      return `testuser${Date.now()}`;

    case 'password':
      return 'TestPassword123!';

    case 'title':
      return `Test Title ${Date.now()}`;

    case 'content':
      return `Test content ${Date.now()}. This is a sample post content for testing purposes.`;

    case 'uuid':
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      });

    case 'date':
      const days = options.days || 0;
      return new Date(Date.now() + days * 24 * 60 * 60 * 1000);

    case 'number':
      const { min = 0, max = 100 } = options;
      return Math.floor(Math.random() * (max - min + 1)) + min;

    case 'string':
      const { length = 10 } = options;
      return Math.random().toString(36).substring(2, length + 2);

    case 'array':
      const { length: arrayLength = 3, itemType = 'string' } = options;
      return Array.from({ length: arrayLength }, () => generateTestData(itemType, options.itemOptions));

    case 'object':
      const { properties = {} } = options;
      const obj = {};
      for (const [key, propOptions] of Object.entries(properties)) {
        obj[key] = generateTestData(propOptions.type, propOptions);
      }
      return obj;

    default:
      return null;
  }
}

/**
 * Mock external API responses
 * @param {string} service - Service name
 * @param {string} endpoint - API endpoint
 * @returns {Object} Mock response
 */
function mockApiResponse(service, endpoint) {
  const mocks = {
    stripe: {
      'payment_intents': {
        id: 'pi_test_123',
        status: 'succeeded',
        amount: 999,
        currency: 'usd'
      },
      'customers': {
        id: 'cus_test_123',
        email: 'test@example.com',
        name: 'Test User'
      }
    },
    sendgrid: {
      'mail/send': {
        messageId: 'msg_test_123',
        status: 'sent'
      }
    },
    database: {
      users: {
        id: 1,
        email: 'test@example.com',
        username: 'testuser',
        created_at: new Date().toISOString()
      },
      posts: {
        id: 1,
        user_id: 1,
        title: 'Test Post',
        content: 'Test content',
        created_at: new Date().toISOString()
      }
    }
  };

  return mocks[service]?.[endpoint] || { success: true };
}

/**
 * Wait for a condition to be true
 * @param {Function} condition - Condition function
 * @param {number} timeout - Timeout in milliseconds
 * @param {number} interval - Check interval in milliseconds
 * @returns {Promise<void>}
 */
function waitFor(condition, timeout = 5000, interval = 100) {
  return new Promise((resolve, reject) => {
    const startTime = Date.now();

    const check = () => {
      if (condition()) {
        resolve();
      } else if (Date.now() - startTime > timeout) {
        reject(new Error('Condition not met within timeout'));
      } else {
        setTimeout(check, interval);
      }
    };

    check();
  });
}

/**
 * Create test database connection
 * @returns {Object} Test database connection
 */
function createTestDbConnection() {
  // Return a mock database connection for testing
  return {
    query: jest.fn(),
    connect: jest.fn(),
    end: jest.fn(),
    // Add more mock methods as needed
  };
}

/**
 * Setup test environment
 * @param {Object} options - Setup options
 * @returns {Promise<Object>} Test environment
 */
async function setupTestEnvironment(options = {}) {
  const {
    createUser = false,
    createPost = false,
    createSubscription = false
  } = options;

  const env = {
    db: createTestDbConnection(),
    users: [],
    posts: [],
    subscriptions: []
  };

  if (createUser) {
    const user = await createTestUser({
      email: generateTestData('email'),
      password: generateTestData('password'),
      username: generateTestData('username')
    });
    env.users.push(user);
  }

  if (createPost && env.users.length > 0) {
    const post = await createTestPost({
      userId: env.users[0].id,
      title: generateTestData('title'),
      content: generateTestData('content')
    });
    env.posts.push(post);
  }

  if (createSubscription && env.users.length > 0) {
    const subscription = await createTestSubscription({
      userId: env.users[0].id,
      tierId: 'basic',
      billingCycle: 'monthly'
    });
    env.subscriptions.push(subscription);
  }

  return env;
}

/**
 * Teardown test environment
 * @param {Object} env - Test environment
 * @returns {Promise<void>}
 */
async function teardownTestEnvironment(env) {
  // Clean up created test data
  for (const user of env.users) {
    await cleanupTestData('users', user.id);
  }

  for (const post of env.posts) {
    await cleanupTestData('posts', post.id);
  }

  for (const subscription of env.subscriptions) {
    await cleanupTestData('subscriptions', subscription.id);
  }

  // Close database connection
  if (env.db && env.db.end) {
    await env.db.end();
  }
}

module.exports = {
  createTestUser,
  createTestPost,
  createTestSubscription,
  cleanupTestData,
  cleanupAllTestData,
  generateTestData,
  mockApiResponse,
  waitFor,
  createTestDbConnection,
  setupTestEnvironment,
  teardownTestEnvironment
};
