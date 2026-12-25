/**
 * Post pinning integration tests. The IPFS node is the global fetch mock (tests/setup.js).
 */

const request = require('supertest');
const { db, createTables } = require('../../config/database');
const app = require('../../app');
const { issueSession } = require('../../utils/auth');
const { rawCid } = require('../../utils/ipfs');
const { createTestUser } = require('../helpers/testHelpers');

const EMAIL = 'ipfs-author@example.com';
const USERNAME = 'ipfsauthor';

describe('Posts pinned to IPFS', () => {
  let user;
  let token;
  const saved = {};

  beforeAll(async () => {
    await db.connect();
    await createTables();
    await db.query(
      'DELETE FROM posts WHERE user_id IN (SELECT id FROM users WHERE email = $1 OR username = $2)',
      [EMAIL, USERNAME]
    );
    await db.query('DELETE FROM users WHERE email = $1 OR username = $2', [EMAIL, USERNAME]);
    user = await createTestUser({ email: EMAIL, password: 'TestPassword123!', username: USERNAME });
    token = await issueSession({ userId: user.id, email: user.email });

    for (const key of ['IPFS_ENABLED', 'IPFS_HOST', 'IPFS_PORT']) saved[key] = process.env[key];
  });

  afterAll(async () => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await db.query('DELETE FROM posts WHERE user_id = $1', [user.id]);
    await db.query('DELETE FROM users WHERE id = $1', [user.id]);
    await db.end();
  });

  beforeEach(() => {
    process.env.IPFS_ENABLED = 'true';
    process.env.IPFS_HOST = 'ipfs.example.invalid';
    process.env.IPFS_PORT = '5001';
  });

  const post = (content) => request(app)
    .post('/api/posts')
    .set('Authorization', `Bearer ${token}`)
    .send({ content });

  test('a post is stored with the CID of its content, and the content hash is kept', async () => {
    const content = 'stored on ipfs ' + Date.now();
    global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ Hash: rawCid(content) }) });

    const res = await post(content);
    expect(res.status).toBe(201);
    expect(res.body.cid).toBe(rawCid(content));
    expect(res.body.content_hash).toMatch(/^[0-9a-f]{64}$/);

    const pinCall = global.fetch.mock.calls[0][0];
    expect(pinCall).toContain('ipfs.example.invalid:5001/api/v0/add');
  });

  test('when the node is down, the post is still saved, without a CID', async () => {
    global.fetch.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const res = await post('saved without ipfs ' + Date.now());
    expect(res.status).toBe(201);
    expect(res.body.cid).toBeNull();
  });

  test('a node that returns a different CID is not trusted', async () => {
    global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ Hash: 'bafkwrongcid' }) });
    const res = await post('mismatched cid ' + Date.now());
    expect(res.status).toBe(201);
    expect(res.body.cid).toBeNull();
  });

  test('nothing is pinned when IPFS is not enabled', async () => {
    process.env.IPFS_ENABLED = 'false';
    const res = await post('no ipfs configured ' + Date.now());
    expect(res.status).toBe(201);
    expect(res.body.cid).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('a post rejected by the plan limit is never pinned', async () => {
    const limited = await createTestUser({
      email: 'ipfs-limited@example.com', password: 'TestPassword123!', username: 'ipfslimited'
    });
    const limitedToken = await issueSession({ userId: limited.id, email: limited.email });
    await db.query(
      `INSERT INTO posts (user_id, content, content_hash, is_public, tags, created_at, updated_at)
       SELECT $1, 'seed ' || g, NULL, false, '[]'::jsonb, NOW(), NOW() FROM generate_series(1, 100) AS g`,
      [limited.id]
    );

    const res = await request(app)
      .post('/api/posts')
      .set('Authorization', `Bearer ${limitedToken}`)
      .send({ content: 'over the limit' });
    expect(res.status).toBe(402);
    expect(global.fetch).not.toHaveBeenCalled();

    await db.query('DELETE FROM posts WHERE user_id = $1', [limited.id]);
    await db.query('DELETE FROM users WHERE id = $1', [limited.id]);
  });
});
