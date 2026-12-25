/**
 * End-to-end smoke test
 * Starts the real server (server.js) as a separate process and drives it over HTTP.
 * Requires the test database in .env.test. Run with: npm run test:e2e
 */

const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const { db, createTables } = require('../../config/database');

// Uses node:http rather than global fetch: tests/setup.js replaces global.fetch with a mock.

const ROOT = path.join(__dirname, '..', '..');
const PORT = process.env.E2E_PORT || '3103';
const BASE_URL = `http://127.0.0.1:${PORT}`;

const STAMP = Date.now();
const EMAIL = `e2e-${STAMP}@example.com`;
const USERNAME = `e2e_${STAMP}`.slice(0, 30);
const PASSWORD = 'E2ePassword123!';

let server;
let serverOutput = '';

/** Resolve once the child process prints the given pattern, or reject on exit/timeout. */
function waitForServer(child, pattern, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Server did not start:\n${serverOutput}`)), timeoutMs);
    const onData = chunk => {
      serverOutput += chunk.toString();
      if (pattern.test(serverOutput)) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', code => {
      clearTimeout(timer);
      reject(new Error(`Server exited early with code ${code}:\n${serverOutput}`));
    });
  });
}

/** Send a request to the running server; resolves with status, headers and parsed JSON (or null). */
function request(method, route, { token, body } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (payload !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(`${BASE_URL}${route}`, { method, headers }, res => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (_) { /* not JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, body: json, text: data });
      });
    });
    req.on('error', reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}


describe('End-to-end smoke test', () => {
  let userId;

  beforeAll(async () => {
    await db.connect();
    await createTables();

    server = spawn(process.execPath, ['server.js'], {
      cwd: ROOT,
      env: { ...process.env, PORT },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    await waitForServer(server, /Server running/, 20000);
  }, 30000);

  afterAll(async () => {
    if (userId) {
      await db.query('DELETE FROM posts WHERE user_id = $1', [userId]);
      await db.query('DELETE FROM users WHERE id = $1', [userId]);
    }
    if (server && server.exitCode === null) {
      server.kill('SIGTERM');
    }
    await db.end();
  });

  test('serves the homepage', async () => {
    const res = await request('GET', '/');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
  });

  test('register, login, create a post and read it back', async () => {
    const registered = await request('POST', '/api/auth/register', {
      body: { email: EMAIL, password: PASSWORD, username: USERNAME }
    });
    expect(registered.status).toBe(201);
    userId = registered.body.userId;

    // Login is refused until the email address is verified
    const blocked = await request('POST', '/api/auth/login', {
      body: { email: EMAIL, password: PASSWORD }
    });
    expect(blocked.status).toBe(403);

    // The real link is only emailed, so the test marks the account verified directly
    await db.query('UPDATE users SET email_verified = TRUE WHERE id = $1', [userId]);

    const loggedIn = await request('POST', '/api/auth/login', {
      body: { email: EMAIL, password: PASSWORD }
    });
    expect(loggedIn.status).toBe(200);
    expect(loggedIn.body.userId).toBe(userId);

    const token = loggedIn.body.token;

    const created = await request('POST', '/api/posts', {
      token,
      body: { content: `Hello from e2e ${STAMP}`, isPublic: true }
    });
    expect(created.status).toBe(201);

    const listed = await request('GET', '/api/posts', { token });
    expect(listed.status).toBe(200);
    expect(listed.body.map(p => p.content)).toContain(`Hello from e2e ${STAMP}`);
  });

  test('rejects unauthenticated post creation', async () => {
    const res = await request('POST', '/api/posts', { body: { content: 'nope' } });
    expect(res.status).toBe(401);
  });
});
