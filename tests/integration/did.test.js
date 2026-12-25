/**
 * Decentralized identifier endpoint tests (GET /api/account/did)
 */

const request = require('supertest');
const { db, createTables } = require('../../config/database');
const app = require('../../app');
const { issueSession } = require('../../utils/auth');
const { createTestUser } = require('../helpers/testHelpers');
const { publicKeyFromDid } = require('../../utils/did');

const LIKE = 'did-%@example.com';

async function cleanup() {
  await db.query('DELETE FROM users WHERE email LIKE $1', [LIKE]);
}

async function makeUser(name) {
  const user = await createTestUser({
    email: `did-${name}@example.com`,
    password: 'TestPassword123!',
    username: `didu${name}`
  });
  const token = await issueSession({ userId: user.id, email: user.email });
  return { ...user, token };
}

describe('GET /api/account/did', () => {
  beforeAll(async () => {
    await db.connect();
    await createTables();
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    await db.end();
  });

  test('requires authentication', async () => {
    await request(app).get('/api/account/did').expect(401);
  });

  test('creates a did:key on first request and returns its DID document', async () => {
    const user = await makeUser('first');
    const res = await request(app)
      .get('/api/account/did')
      .set('Authorization', `Bearer ${user.token}`);

    expect(res.status).toBe(200);
    expect(res.body.did).toMatch(/^did:key:z6Mk/);
    expect(res.body.didDocument).toMatchObject({
      id: res.body.did,
      verificationMethod: [expect.objectContaining({ type: 'Ed25519VerificationKey2020', controller: res.body.did })]
    });
    expect(publicKeyFromDid(res.body.did)).toHaveLength(32);
  });

  test('returns the same DID on later requests', async () => {
    const user = await makeUser('stable');
    const first = await request(app).get('/api/account/did').set('Authorization', `Bearer ${user.token}`);
    const second = await request(app).get('/api/account/did').set('Authorization', `Bearer ${user.token}`);
    expect(second.body.did).toBe(first.body.did);
  });

  test('concurrent first requests agree on one DID', async () => {
    const user = await makeUser('race');
    const results = await Promise.all([1, 2, 3].map(() =>
      request(app).get('/api/account/did').set('Authorization', `Bearer ${user.token}`)
    ));
    const dids = new Set(results.map(r => r.body.did));
    expect(dids.size).toBe(1);
  });

  test('stores the private key encrypted and never returns it', async () => {
    const user = await makeUser('secret');
    const res = await request(app).get('/api/account/did').set('Authorization', `Bearer ${user.token}`);

    expect(JSON.stringify(res.body)).not.toMatch(/PRIVATE|pkcs8|privateKey/i);

    const row = await db.query('SELECT did_private_key_encrypted FROM users WHERE id = $1', [user.id]);
    expect(row.rows[0].did_private_key_encrypted).toMatch(/^v1:/);
  });
});
