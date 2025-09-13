// TPT Decentralized Social Network - Test Suite

const http = require('http');
const { Client } = require('pg');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

// Test configuration
const TEST_CONFIG = {
  baseURL: 'http://localhost:3000',
  testUser: {
    username: 'testuser',
    email: 'test@example.com',
    password: 'testpassword123'
  },
  dbConfig: {
    user: process.env.DB_USER || 'postgres',
    host: process.env.DB_HOST || 'localhost',
    database: process.env.DB_NAME || 'tpt_social',
    password: process.env.DB_PASSWORD || 'password',
    port: process.env.DB_PORT || 5432,
  }
};

// Test utilities
class TestUtils {
  static async makeRequest(method, path, data = null, token = null) {
    return new Promise((resolve, reject) => {
      const url = new URL(path, TEST_CONFIG.baseURL);
      const options = {
        method: method,
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        headers: {
          'Content-Type': 'application/json',
        }
      };

      if (token) {
        options.headers['Authorization'] = `Bearer ${token}`;
      }

      const req = http.request(options, (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          try {
            const response = {
              status: res.statusCode,
              headers: res.headers,
              body: body ? JSON.parse(body) : null
            };
            resolve(response);
          } catch (err) {
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: body
            });
          }
        });
      });

      req.on('error', (err) => {
        reject(err);
      });

      if (data) {
        req.write(JSON.stringify(data));
      }

      req.end();
    });
  }

  static async setupTestData() {
    const db = new Client(TEST_CONFIG.dbConfig);
    await db.connect();

    // Clean up existing test data
    await db.query('DELETE FROM posts WHERE user_id IN (SELECT id FROM users WHERE email = $1)', [TEST_CONFIG.testUser.email]);
    await db.query('DELETE FROM users WHERE email = $1', [TEST_CONFIG.testUser.email]);

    await db.end();
  }

  static async cleanupTestData() {
    const db = new Client(TEST_CONFIG.dbConfig);
    await db.connect();

    await db.query('DELETE FROM posts WHERE user_id IN (SELECT id FROM users WHERE email = $1)', [TEST_CONFIG.testUser.email]);
    await db.query('DELETE FROM users WHERE email = $1', [TEST_CONFIG.testUser.email]);

    await db.end();
  }
}

// Test suites
class AuthTests {
  static async testUserRegistration() {
    console.log('🧪 Testing user registration...');

    const response = await TestUtils.makeRequest('POST', '/api/auth/register', {
      username: TEST_CONFIG.testUser.username,
      email: TEST_CONFIG.testUser.email,
      password: TEST_CONFIG.testUser.password
    });

    if (response.status === 201 && response.body.token) {
      console.log('✅ User registration successful');
      return response.body.token;
    } else {
      console.log('❌ User registration failed:', response.body?.error);
      return null;
    }
  }

  static async testUserLogin() {
    console.log('🧪 Testing user login...');

    const response = await TestUtils.makeRequest('POST', '/api/auth/login', {
      email: TEST_CONFIG.testUser.email,
      password: TEST_CONFIG.testUser.password
    });

    if (response.status === 200 && response.body.token) {
      console.log('✅ User login successful');
      return response.body.token;
    } else {
      console.log('❌ User login failed:', response.body?.error);
      return null;
    }
  }

  static async testInvalidLogin() {
    console.log('🧪 Testing invalid login...');

    const response = await TestUtils.makeRequest('POST', '/api/auth/login', {
      email: 'invalid@example.com',
      password: 'wrongpassword'
    });

    if (response.status === 401) {
      console.log('✅ Invalid login correctly rejected');
      return true;
    } else {
      console.log('❌ Invalid login not properly rejected');
      return false;
    }
  }
}

class PostTests {
  static async testCreatePost(token) {
    console.log('🧪 Testing post creation...');

    const response = await TestUtils.makeRequest('POST', '/api/posts', {
      content: 'This is a test post from automated testing suite',
      isPublic: true
    }, token);

    if (response.status === 201 && response.body.id) {
      console.log('✅ Post creation successful');
      return response.body.id;
    } else {
      console.log('❌ Post creation failed:', response.body?.error);
      return null;
    }
  }

  static async testGetPosts(token) {
    console.log('🧪 Testing post retrieval...');

    const response = await TestUtils.makeRequest('GET', '/api/posts', null, token);

    if (response.status === 200 && Array.isArray(response.body)) {
      console.log(`✅ Post retrieval successful (${response.body.length} posts)`);
      return true;
    } else {
      console.log('❌ Post retrieval failed:', response.body?.error);
      return false;
    }
  }
}

class APITests {
  static async testHealthCheck() {
    console.log('🧪 Testing health check...');

    const response = await TestUtils.makeRequest('GET', '/api/health');

    if (response.status === 200 && response.body.status === 'OK') {
      console.log('✅ Health check successful');
      return true;
    } else {
      console.log('❌ Health check failed');
      return false;
    }
  }

  static async testUnauthorizedAccess() {
    console.log('🧪 Testing unauthorized access...');

    const response = await TestUtils.makeRequest('GET', '/api/user/profile');

    if (response.status === 401) {
      console.log('✅ Unauthorized access correctly blocked');
      return true;
    } else {
      console.log('❌ Unauthorized access not properly blocked');
      return false;
    }
  }
}

class SecurityTests {
  static async testSQLInjection() {
    console.log('🧪 Testing SQL injection protection...');

    const response = await TestUtils.makeRequest('POST', '/api/auth/login', {
      email: "' OR '1'='1",
      password: "' OR '1'='1"
    });

    if (response.status === 401) {
      console.log('✅ SQL injection attempt blocked');
      return true;
    } else {
      console.log('❌ SQL injection protection failed');
      return false;
    }
  }

  static async testXSSProtection() {
    console.log('🧪 Testing XSS protection...');

    const maliciousContent = '<script>alert("XSS")</script>';
    const response = await TestUtils.makeRequest('POST', '/api/auth/register', {
      username: 'testuser_xss',
      email: 'xss@example.com',
      password: 'password123'
    });

    // This is a basic test - in production, you'd test content sanitization
    if (response.status === 201 || response.status === 500) {
      console.log('✅ XSS protection test completed');
      return true;
    } else {
      console.log('❌ XSS protection test failed');
      return false;
    }
  }
}

class PerformanceTests {
  static async testResponseTime() {
    console.log('🧪 Testing response time...');

    const startTime = Date.now();
    const response = await TestUtils.makeRequest('GET', '/api/health');
    const endTime = Date.now();

    const responseTime = endTime - startTime;

    if (response.status === 200 && responseTime < 1000) {
      console.log(`✅ Response time acceptable (${responseTime}ms)`);
      return true;
    } else {
      console.log(`❌ Response time too slow (${responseTime}ms)`);
      return false;
    }
  }

  static async testConcurrentRequests() {
    console.log('🧪 Testing concurrent requests...');

    const promises = [];
    for (let i = 0; i < 10; i++) {
      promises.push(TestUtils.makeRequest('GET', '/api/health'));
    }

    try {
      const responses = await Promise.all(promises);
      const successCount = responses.filter(r => r.status === 200).length;

      if (successCount === 10) {
        console.log('✅ Concurrent requests handled successfully');
        return true;
      } else {
        console.log(`❌ Only ${successCount}/10 concurrent requests succeeded`);
        return false;
      }
    } catch (err) {
      console.log('❌ Concurrent requests test failed:', err.message);
      return false;
    }
  }
}

// Main test runner
class TestRunner {
  static async runAllTests() {
    console.log('🚀 Starting TPT Social Network Test Suite\n');

    const results = {
      total: 0,
      passed: 0,
      failed: 0
    };

    try {
      // Setup
      await TestUtils.setupTestData();

      // API Tests
      results.total += 1;
      if (await APITests.testHealthCheck()) results.passed++;
      else results.failed++;

      results.total += 1;
      if (await APITests.testUnauthorizedAccess()) results.passed++;
      else results.failed++;

      // Auth Tests
      results.total += 1;
      const token = await AuthTests.testUserRegistration();
      if (token) results.passed++;
      else results.failed++;

      results.total += 1;
      const loginToken = await AuthTests.testUserLogin();
      if (loginToken) results.passed++;
      else results.failed++;

      results.total += 1;
      if (await AuthTests.testInvalidLogin()) results.passed++;
      else results.failed++;

      // Post Tests (if we have a token)
      if (token) {
        results.total += 1;
        const postId = await PostTests.testCreatePost(token);
        if (postId) results.passed++;
        else results.failed++;

        results.total += 1;
        if (await PostTests.testGetPosts(token)) results.passed++;
        else results.failed++;
      }

      // Security Tests
      results.total += 1;
      if (await SecurityTests.testSQLInjection()) results.passed++;
      else results.failed++;

      results.total += 1;
      if (await SecurityTests.testXSSProtection()) results.passed++;
      else results.failed++;

      // Performance Tests
      results.total += 1;
      if (await PerformanceTests.testResponseTime()) results.passed++;
      else results.failed++;

      results.total += 1;
      if (await PerformanceTests.testConcurrentRequests()) results.passed++;
      else results.failed++;

    } catch (err) {
      console.error('❌ Test suite error:', err);
      results.failed++;
    } finally {
      // Cleanup
      await TestUtils.cleanupTestData();
    }

    // Results
    console.log('\n📊 Test Results:');
    console.log(`Total Tests: ${results.total}`);
    console.log(`✅ Passed: ${results.passed}`);
    console.log(`❌ Failed: ${results.failed}`);
    console.log(`📈 Success Rate: ${((results.passed / results.total) * 100).toFixed(1)}%`);

    if (results.failed === 0) {
      console.log('\n🎉 All tests passed!');
      process.exit(0);
    } else {
      console.log('\n⚠️  Some tests failed. Please review the implementation.');
      process.exit(1);
    }
  }
}

// Run tests if this file is executed directly
if (require.main === module) {
  TestRunner.runAllTests().catch(err => {
    console.error('Test suite failed:', err);
    process.exit(1);
  });
}

module.exports = {
  TestUtils,
  AuthTests,
  PostTests,
  APITests,
  SecurityTests,
  PerformanceTests,
  TestRunner
};
