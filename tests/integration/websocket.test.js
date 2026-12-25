/**
 * WebSocket authentication integration tests
 * A socket is accepted only while the token's session is live, the same rule as the HTTP API.
 */

const http = require('http');
const WebSocket = require('ws');
const jwt = require('jsonwebtoken');
const { db, createTables } = require('../../config/database');
const app = require('../../app');
const WebSocketServer = require('../../websocket');
const { issueSession, revokeSession } = require('../../utils/auth');
const { createTestUser } = require('../helpers/testHelpers');

const EMAIL = 'ws-user@example.com';
const USERNAME = 'wsuser';

describe('WebSocket authentication', () => {
  let server;
  let port;
  let user;

  /**
   * Connect with a token. The handshake completes before the server checks the
   * session, so "accepted" means the server's welcome message arrived. A refused
   * connection is closed by the server after the handshake.
   */
  function connect(token) {
    return new Promise(resolve => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/?token=${encodeURIComponent(token)}`);
      ws.on('message', () => resolve({ opened: true, ws }));
      ws.on('close', (code, reason) => resolve({ opened: false, code, reason: reason.toString() }));
      ws.on('error', () => { /* close event follows */ });
    });
  }

  beforeAll(async () => {
    await db.connect();
    await createTables();
    await db.query('DELETE FROM users WHERE email = $1 OR username = $2', [EMAIL, USERNAME]);
    user = await createTestUser({ email: EMAIL, password: 'WsPassword123!', username: USERNAME });

    server = http.createServer(app);
    new WebSocketServer(server);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    port = server.address().port;
  });

  afterAll(async () => {
    await new Promise(resolve => server.close(resolve));
    await db.query('DELETE FROM users WHERE id = $1', [user.id]);
    await db.end();
  });

  test('accepts a token with a live session', async () => {
    const token = await issueSession({ userId: user.id, email: user.email });
    const result = await connect(token);
    expect(result.opened).toBe(true);
    result.ws.close();
  });

  test('rejects a logged-out session', async () => {
    const token = await issueSession({ userId: user.id, email: user.email });
    const { jti } = jwt.decode(token);
    await revokeSession(jti);

    const result = await connect(token);
    expect(result.opened).toBe(false);
    expect(result.code).toBe(1008);
    expect(result.reason).toBe('Session has ended');
  });

  test('rejects a signed token that has no session', async () => {
    const orphan = jwt.sign({ userId: user.id, email: user.email, jti: 'no-such-session' }, process.env.JWT_SECRET);
    const result = await connect(orphan);
    expect(result.opened).toBe(false);
    expect(result.code).toBe(1008);
  });

  test('rejects a token signed with the wrong secret', async () => {
    const forged = jwt.sign({ userId: user.id, email: user.email, jti: 'x' }, 'not-the-secret');
    const result = await connect(forged);
    expect(result.opened).toBe(false);
    expect(result.code).toBe(1008);
  });
});
