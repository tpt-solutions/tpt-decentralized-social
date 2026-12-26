/**
 * Crypto payment operations: annual periods, Free not being for sale, refund decisions
 * (admin), and redaction of old unmatched transfers.
 */

const crypto = require('crypto');
const request = require('supertest');
const { db, createTables } = require('../../config/database');
const app = require('../../app');
const { issueSession } = require('../../utils/auth');
const { currentPlan } = require('../../utils/plans');
const { createTestUser } = require('../helpers/testHelpers');
const {
  TRANSFER_TOPIC,
  addressToTopic,
  readCryptoConfig,
  redactOldTransfers,
  scanOnce
} = require('../../utils/chainWatcher');

const MERCHANT = '0x3333333333333333333333333333333333333333';
const TOKEN = '0x4444444444444444444444444444444444444444';
const CHAIN_ID = 8453;
const LIKE = 'cryptoops-%@example.com';
const SCAN_KEY = 'usdc-cryptoops';

const rand = (bytes) => '0x' + crypto.randomBytes(bytes).toString('hex');

function fakeChain({ logs = [] } = {}) {
  return {
    call: jest.fn(async (method, params) => {
      if (method === 'eth_chainId') return '0x' + CHAIN_ID.toString(16);
      if (method === 'eth_blockNumber') return '0x' + (1000).toString(16);
      if (method === 'eth_getLogs') {
        const from = parseInt(params[0].fromBlock, 16);
        const to = parseInt(params[0].toBlock, 16);
        return logs.filter(l => parseInt(l.blockNumber, 16) >= from && parseInt(l.blockNumber, 16) <= to);
      }
      throw new Error('unexpected ' + method);
    })
  };
}

function transferLog(payer, amount, block) {
  return {
    address: TOKEN,
    topics: [TRANSFER_TOPIC, addressToTopic(payer), addressToTopic(MERCHANT)],
    data: '0x' + BigInt(amount).toString(16).padStart(64, '0'),
    transactionHash: rand(32),
    blockNumber: '0x' + block.toString(16),
    logIndex: '0x0'
  };
}

async function cleanup() {
  const users = 'SELECT id FROM users WHERE email LIKE $1';
  await db.query(`DELETE FROM crypto_transfers WHERE intent_id IN (SELECT id FROM crypto_intents WHERE user_id IN (${users}))`, [LIKE]);
  await db.query(`DELETE FROM subscriptions WHERE user_id IN (${users})`, [LIKE]);
  await db.query(`DELETE FROM crypto_intents WHERE user_id IN (${users})`, [LIKE]);
  await db.query(`DELETE FROM renewal_reminders WHERE user_id IN (${users})`, [LIKE]);
  await db.query(`DELETE FROM posts WHERE user_id IN (${users})`, [LIKE]);
  await db.query('DELETE FROM users WHERE email LIKE $1', [LIKE]);
  // Unmatched transfers created by these tests (no user link, so mark them by payer prefix)
  await db.query(`DELETE FROM crypto_transfers WHERE payer_address LIKE '0xcafe%'`);
}

async function makeUser(name, role = 'user') {
  const user = await createTestUser({
    email: `cryptoops-${name}@example.com`,
    password: 'TestPassword123!',
    username: `cryptoops${name}`,
    role
  });
  const token = await issueSession({ userId: user.id, email: user.email });
  return { ...user, token };
}

const payer = () => '0xcafe' + crypto.randomBytes(18).toString('hex');

describe('Crypto payment operations', () => {
  const saved = {};
  let config;

  beforeAll(async () => {
    await db.connect();
    await createTables();
    await cleanup();
    const env = {
      CRYPTO_MERCHANT_ADDRESS: MERCHANT,
      CRYPTO_USDC_ADDRESS: TOKEN,
      CRYPTO_CHAIN_ID: String(CHAIN_ID),
      CRYPTO_CONFIRMATIONS: '12'
    };
    for (const [k, v] of Object.entries(env)) { saved[k] = process.env[k]; process.env[k] = v; }
    // Own scan cursor: cryptoPayments.test.js runs in parallel and would move a shared one
    config = { ...readCryptoConfig(), startBlock: 500, scanKey: SCAN_KEY };
  });

  afterAll(async () => {
    await cleanup();
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
    await db.end();
  });

  beforeEach(async () => {
    await db.query('DELETE FROM crypto_scan_state WHERE key = $1', [SCAN_KEY]);
  });

  describe('plans', () => {
    test('Free cannot be bought, by card or crypto', async () => {
      const user = await makeUser('free-buy');
      const crypto = await request(app)
        .post('/api/payments/crypto/intents')
        .set('Authorization', `Bearer ${user.token}`)
        .send({ plan: 'free', payerAddress: payer() });
      expect(crypto.status).toBe(400);

      const card = await request(app)
        .post('/api/payments/checkout')
        .set('Authorization', `Bearer ${user.token}`)
        .send({ plan: 'free' });
      expect(card.status).toBe(400);
    });

    test('a new account is on Free', async () => {
      const user = await makeUser('fresh');
      expect(await currentPlan(user.id)).toEqual({ plan: 'free', status: null });
    });
  });

  describe('annual periods', () => {
    test('quote is ten months of price and a 365-day period', async () => {
      const user = await makeUser('annual-quote');
      const res = await request(app)
        .post('/api/payments/crypto/intents')
        .set('Authorization', `Bearer ${user.token}`)
        .send({ plan: 'pro', payerAddress: payer(), period: 'annual' });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ amount: '199.900000', periodDays: 365, period: 'annual' });
      expect(res.body.refundPolicy).toMatch(/14 days/);
    });

    test('rejects an unknown period', async () => {
      const user = await makeUser('bad-period');
      const res = await request(app)
        .post('/api/payments/crypto/intents')
        .set('Authorization', `Bearer ${user.token}`)
        .send({ plan: 'basic', payerAddress: payer(), period: 'weekly' });
      expect(res.status).toBe(400);
    });

    test('an annual payment grants 365 days', async () => {
      const user = await makeUser('annual-pay');
      const from = payer();
      await request(app)
        .post('/api/payments/crypto/intents')
        .set('Authorization', `Bearer ${user.token}`)
        .send({ plan: 'basic', payerAddress: from, period: 'annual' });
      await scanOnce({ rpc: fakeChain({ logs: [transferLog(from, 99900000n, 600)] }), db, config });

      const row = await db.query(
        `SELECT EXTRACT(EPOCH FROM (period_end - NOW())) / 86400 AS days FROM subscriptions WHERE user_id = $1`,
        [user.id]
      );
      expect(Number(row.rows[0].days)).toBeGreaterThan(364.9);
      expect(Number(row.rows[0].days)).toBeLessThanOrEqual(365);
    });
  });

  describe('refund decisions', () => {
    async function unmatchedTransfer(seenDaysAgo = 1) {
      const id = rand(32) + ':0';
      await db.query(
        `INSERT INTO crypto_transfers (id, block_number, payer_address, amount_units, seen_at)
         VALUES ($1, 600, $2, 5000000, NOW() - ($3 || ' days')::interval)`,
        [id, payer(), String(seenDaysAgo)]
      );
      return id;
    }

    test('the list shows open transfers with a 14-day due date, to admins only', async () => {
      const id = await unmatchedTransfer(1);
      const plain = await makeUser('refund-plain');
      const admin = await makeUser('refund-admin', 'admin');

      expect((await request(app).get('/api/admin/crypto/unmatched')
        .set('Authorization', `Bearer ${plain.token}`)).status).toBe(403);

      const res = await request(app).get('/api/admin/crypto/unmatched')
        .set('Authorization', `Bearer ${admin.token}`);
      expect(res.status).toBe(200);
      const row = res.body.transfers.find(t => t.id === id);
      expect(row).toBeDefined();
      const daysToDue = (new Date(row.due_by) - Date.now()) / 86400000;
      expect(daysToDue).toBeGreaterThan(12.9);
      expect(daysToDue).toBeLessThanOrEqual(13.01);
    });

    test('a refund needs a transaction hash; a dismissal does not', async () => {
      const id = await unmatchedTransfer();
      const admin = await makeUser('refund-decide', 'admin');
      const url = `/api/admin/crypto/transfers/${encodeURIComponent(id)}/resolve`;

      expect((await request(app).post(url).set('Authorization', `Bearer ${admin.token}`)
        .send({ action: 'refunded' })).status).toBe(400);
      expect((await request(app).post(url).set('Authorization', `Bearer ${admin.token}`)
        .send({ action: 'paid' })).status).toBe(400);

      const refund = await request(app).post(url).set('Authorization', `Bearer ${admin.token}`)
        .send({ action: 'refunded', refundTxHash: rand(32) });
      expect(refund.status).toBe(200);
      expect(refund.body.resolution).toBe('refunded');

      // Resolved once: a second decision is refused, and it leaves the open list
      expect((await request(app).post(url).set('Authorization', `Bearer ${admin.token}`)
        .send({ action: 'dismissed' })).status).toBe(404);
      const open = await request(app).get('/api/admin/crypto/unmatched?limit=100')
        .set('Authorization', `Bearer ${admin.token}`);
      expect(open.body.transfers.some(t => t.id === id)).toBe(false);
    });

    test('a dismissal is recorded', async () => {
      const id = await unmatchedTransfer();
      const admin = await makeUser('dismiss-admin', 'admin');
      const res = await request(app)
        .post(`/api/admin/crypto/transfers/${encodeURIComponent(id)}/resolve`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ action: 'dismissed' });
      expect(res.status).toBe(200);
      expect(res.body.resolution).toBe('dismissed');
    });

    test('a non-admin cannot resolve transfers', async () => {
      const id = await unmatchedTransfer();
      const plain = await makeUser('resolve-plain');
      const res = await request(app)
        .post(`/api/admin/crypto/transfers/${encodeURIComponent(id)}/resolve`)
        .set('Authorization', `Bearer ${plain.token}`)
        .send({ action: 'dismissed' });
      expect(res.status).toBe(403);
    });
  });

  describe('redaction after 90 days', () => {
    test('old unmatched transfers lose the payer address; recent ones keep it', async () => {
      const oldId = rand(32) + ':0';
      const newId = rand(32) + ':0';
      const oldPayer = payer();
      const newPayer = payer();
      await db.query(
        `INSERT INTO crypto_transfers (id, block_number, payer_address, amount_units, seen_at)
         VALUES ($1, 1, $2, 1, NOW() - INTERVAL '100 days'), ($3, 2, $4, 1, NOW() - INTERVAL '10 days')`,
        [oldId, oldPayer, newId, newPayer]
      );

      await redactOldTransfers(db);

      const old = await db.query('SELECT payer_address, redacted_at, amount_units FROM crypto_transfers WHERE id = $1', [oldId]);
      expect(old.rows[0].payer_address).toBeNull();
      expect(old.rows[0].redacted_at).not.toBeNull();
      expect(old.rows[0].amount_units).toBe('1');

      const recent = await db.query('SELECT payer_address, redacted_at FROM crypto_transfers WHERE id = $1', [newId]);
      expect(recent.rows[0].payer_address).toBe(newPayer);
      expect(recent.rows[0].redacted_at).toBeNull();
    });
  });
});
