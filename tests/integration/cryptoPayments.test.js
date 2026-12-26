/**
 * Crypto payments integration tests.
 * The chain is a fake JSON-RPC node that answers from an in-memory list of USDC
 * transfers, so the watcher and the API run against the real test database.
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
  scanOnce
} = require('../../utils/chainWatcher');

const MERCHANT = '0x1111111111111111111111111111111111111111';
const TOKEN = '0x2222222222222222222222222222222222222222';
const CHAIN_ID = 8453;
const HEAD = 1000;          // latest block on the fake chain
const CONFIRMATIONS = 12;   // safe head is HEAD - 12 = 988
const START_BLOCK = 500;

const EMAIL_LIKE = 'crypto-%@example.com';
const USERNAME_LIKE = 'cryptou%';

const CHAIN_ENV = {
  CRYPTO_MERCHANT_ADDRESS: MERCHANT,
  CRYPTO_USDC_ADDRESS: TOKEN,
  CRYPTO_CHAIN_ID: String(CHAIN_ID),
  CRYPTO_CONFIRMATIONS: String(CONFIRMATIONS)
};

function randomAddress() {
  return '0x' + crypto.randomBytes(20).toString('hex');
}

function randomTxHash() {
  return '0x' + crypto.randomBytes(32).toString('hex');
}

/** A fake chain. Only logs inside the requested block range are returned, as a real node does. */
function fakeChain({ head = HEAD, chainId = CHAIN_ID, logs = [] } = {}) {
  return {
    setHead(value) { head = value; },
    setLogs(value) { logs = value; },
    call: jest.fn(async (method, params) => {
      switch (method) {
        case 'eth_chainId':
          return '0x' + chainId.toString(16);
        case 'eth_blockNumber':
          return '0x' + head.toString(16);
        case 'eth_getLogs': {
          const from = parseInt(params[0].fromBlock, 16);
          const to = parseInt(params[0].toBlock, 16);
          return logs.filter(l => {
            const block = parseInt(l.blockNumber, 16);
            return block >= from && block <= to;
          });
        }
        default:
          throw new Error(`unexpected method ${method}`);
      }
    })
  };
}

function transferLog({ payer, amount, block, txHash = randomTxHash(), logIndex = 0 }) {
  return {
    address: TOKEN,
    topics: [TRANSFER_TOPIC, addressToTopic(payer), addressToTopic(MERCHANT)],
    data: '0x' + BigInt(amount).toString(16).padStart(64, '0'),
    transactionHash: txHash,
    blockNumber: '0x' + block.toString(16),
    logIndex: '0x' + logIndex.toString(16)
  };
}

async function cleanup() {
  await db.query(
    `DELETE FROM crypto_transfers WHERE payer_address IN (
       SELECT payer_address FROM crypto_intents WHERE user_id IN
         (SELECT id FROM users WHERE email LIKE $1 OR username LIKE $2))`,
    [EMAIL_LIKE, USERNAME_LIKE]
  );
  await db.query(
    `DELETE FROM subscriptions WHERE user_id IN
       (SELECT id FROM users WHERE email LIKE $1 OR username LIKE $2)`,
    [EMAIL_LIKE, USERNAME_LIKE]
  );
  await db.query(
    `DELETE FROM crypto_intents WHERE user_id IN
       (SELECT id FROM users WHERE email LIKE $1 OR username LIKE $2)`,
    [EMAIL_LIKE, USERNAME_LIKE]
  );
  await db.query(
    `DELETE FROM posts WHERE user_id IN
       (SELECT id FROM users WHERE email LIKE $1 OR username LIKE $2)`,
    [EMAIL_LIKE, USERNAME_LIKE]
  );
  await db.query('DELETE FROM users WHERE email LIKE $1 OR username LIKE $2', [EMAIL_LIKE, USERNAME_LIKE]);
}

async function makeUser(name) {
  const user = await createTestUser({
    email: `crypto-${name}@example.com`,
    password: 'TestPassword123!',
    username: `cryptou${name}`
  });
  const token = await issueSession({ userId: user.id, email: user.email });
  return { ...user, token };
}

async function startPurchase(user, plan, payer) {
  return request(app)
    .post('/api/payments/crypto/intents')
    .set('Authorization', `Bearer ${user.token}`)
    .send({ plan, payerAddress: payer });
}

// Own scan cursor: cryptoOps.test.js runs in parallel and would move a shared one
const SCAN_KEY = 'usdc-cryptopayments';

async function resetScanState() {
  await db.query('DELETE FROM crypto_scan_state WHERE key = $1', [SCAN_KEY]);
}

describe('Crypto payments', () => {
  const savedEnv = {};
  let config;

  beforeAll(async () => {
    await db.connect();
    await createTables();
    await cleanup();
    for (const [k, v] of Object.entries(CHAIN_ENV)) {
      savedEnv[k] = process.env[k];
      process.env[k] = v;
    }
    config = { ...readCryptoConfig(), startBlock: START_BLOCK, scanKey: SCAN_KEY };
  });

  afterAll(async () => {
    await cleanup();
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await db.end();
  });

  beforeEach(async () => {
    await resetScanState();
  });

  describe('POST /api/payments/crypto/intents', () => {
    test('requires authentication', async () => {
      await request(app).post('/api/payments/crypto/intents').send({ plan: 'pro' }).expect(401);
    });

    test('rejects unknown plans and malformed addresses', async () => {
      const user = await makeUser('validate');
      expect((await startPurchase(user, 'enterprise', randomAddress())).status).toBe(400);
      expect((await startPurchase(user, 'gold', randomAddress())).status).toBe(400);
      expect((await startPurchase(user, 'pro', '0x1234')).status).toBe(400);
      expect((await startPurchase(user, 'pro', 'not-an-address')).status).toBe(400);
    });

    test('returns 503 when crypto payments are not configured', async () => {
      const user = await makeUser('unconfigured');
      const saved = process.env.CRYPTO_MERCHANT_ADDRESS;
      delete process.env.CRYPTO_MERCHANT_ADDRESS;
      try {
        expect((await startPurchase(user, 'pro', randomAddress())).status).toBe(503);
      } finally {
        process.env.CRYPTO_MERCHANT_ADDRESS = saved;
      }
    });

    test('returns the exact USDC amount and where to send it', async () => {
      const user = await makeUser('quote');
      const payer = randomAddress();
      const res = await startPurchase(user, 'basic', payer);

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        plan: 'basic',
        amount: '9.990000',
        amountUnits: '9990000',
        token: TOKEN,
        chainId: CHAIN_ID,
        payTo: MERCHANT,
        payerAddress: payer.toLowerCase()
      });
      expect(new Date(res.body.expiresAt).getTime()).toBeGreaterThan(Date.now());
    });

    test('limits the number of unpaid purchases open at once', async () => {
      const user = await makeUser('limit');
      const payer = randomAddress();
      for (let i = 0; i < 3; i++) {
        expect((await startPurchase(user, 'pro', payer)).status).toBe(201);
      }
      expect((await startPurchase(user, 'pro', payer)).status).toBe(429);
    });

    test('a purchase can be read by its owner only', async () => {
      const owner = await makeUser('owner');
      const other = await makeUser('other');
      const created = await startPurchase(owner, 'pro', randomAddress());

      const own = await request(app)
        .get(`/api/payments/crypto/intents/${created.body.id}`)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(own.status).toBe(200);
      expect(own.body.status).toBe('pending');

      const foreign = await request(app)
        .get(`/api/payments/crypto/intents/${created.body.id}`)
        .set('Authorization', `Bearer ${other.token}`);
      expect(foreign.status).toBe(404);
    });
  });

  describe('scanning the chain', () => {
    test('an exact payment marks the purchase paid and grants a 30-day period', async () => {
      const user = await makeUser('pay-basic');
      const payer = randomAddress();
      const created = await startPurchase(user, 'basic', payer);

      const chain = fakeChain({ logs: [transferLog({ payer, amount: 9990000n, block: 600 })] });
      const result = await scanOnce({ rpc: chain, db, config });
      expect(result).toMatchObject({ transfers: 1, matched: 1 });

      const intent = await db.query('SELECT status, tx_hash FROM crypto_intents WHERE id = $1', [created.body.id]);
      expect(intent.rows[0].status).toBe('paid');
      expect(intent.rows[0].tx_hash).toMatch(/^0x[0-9a-f]{64}$/);

      const sub = await db.query(
        `SELECT plan, status, stripe_subscription_id,
                EXTRACT(EPOCH FROM (period_end - NOW())) / 86400 AS days_left
         FROM subscriptions WHERE user_id = $1`,
        [user.id]
      );
      expect(sub.rows).toHaveLength(1);
      expect(sub.rows[0]).toMatchObject({ plan: 'basic', status: 'active', stripe_subscription_id: null });
      expect(Number(sub.rows[0].days_left)).toBeGreaterThan(29.9);
      expect(Number(sub.rows[0].days_left)).toBeLessThanOrEqual(30);
    });

    test('a paid Pro purchase lifts the post limit through the entitlement check', async () => {
      const user = await makeUser('pay-pro');
      const payer = randomAddress();
      await startPurchase(user, 'pro', payer);
      await scanOnce({
        rpc: fakeChain({ logs: [transferLog({ payer, amount: 19990000n, block: 610 })] }),
        db,
        config
      });

      expect(await currentPlan(user.id)).toEqual({ plan: 'pro', status: 'active' });
      const res = await request(app)
        .get('/api/payments/subscription')
        .set('Authorization', `Bearer ${user.token}`);
      expect(res.body).toMatchObject({ plan: 'pro', postLimit: null });
    });

    test('an underpayment is recorded for review but grants nothing', async () => {
      const user = await makeUser('underpay');
      const payer = randomAddress();
      const created = await startPurchase(user, 'basic', payer);

      await scanOnce({
        rpc: fakeChain({ logs: [transferLog({ payer, amount: 9000000n, block: 600 })] }),
        db,
        config
      });

      const intent = await db.query('SELECT status FROM crypto_intents WHERE id = $1', [created.body.id]);
      expect(intent.rows[0].status).toBe('pending');
      const transfer = await db.query('SELECT intent_id FROM crypto_transfers WHERE payer_address = $1', [payer]);
      expect(transfer.rows).toHaveLength(1);
      expect(transfer.rows[0].intent_id).toBeNull();
      expect(await currentPlan(user.id)).toEqual({ plan: 'free', status: null });
    });

    test('transfers from other wallets never match', async () => {
      const user = await makeUser('wrongpayer');
      const created = await startPurchase(user, 'pro', randomAddress());

      await scanOnce({
        rpc: fakeChain({ logs: [transferLog({ payer: randomAddress(), amount: 19990000n, block: 600 })] }),
        db,
        config
      });

      const intent = await db.query('SELECT status FROM crypto_intents WHERE id = $1', [created.body.id]);
      expect(intent.rows[0].status).toBe('pending');
    });

    test('rescanning the same blocks never grants a payment twice', async () => {
      const user = await makeUser('replay');
      const payer = randomAddress();
      await startPurchase(user, 'basic', payer);
      const logs = [transferLog({ payer, amount: 9990000n, block: 600 })];

      const first = await scanOnce({ rpc: fakeChain({ logs }), db, config });
      await resetScanState();
      const second = await scanOnce({ rpc: fakeChain({ logs }), db, config });

      expect(first.matched).toBe(1);
      expect(second.transfers).toBe(0);
      const subs = await db.query('SELECT COUNT(*)::int AS n FROM subscriptions WHERE user_id = $1', [user.id]);
      expect(subs.rows[0].n).toBe(1);
    });

    test('a payment after the purchase expires is not matched', async () => {
      const user = await makeUser('late');
      const payer = randomAddress();
      const created = await startPurchase(user, 'basic', payer);
      await db.query(`UPDATE crypto_intents SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = $1`, [created.body.id]);

      await scanOnce({
        rpc: fakeChain({ logs: [transferLog({ payer, amount: 9990000n, block: 600 })] }),
        db,
        config
      });

      const intent = await db.query('SELECT status FROM crypto_intents WHERE id = $1', [created.body.id]);
      expect(intent.rows[0].status).toBe('expired');
      expect(await currentPlan(user.id)).toEqual({ plan: 'free', status: null });
    });

    test('only blocks with enough confirmations are read', async () => {
      const user = await makeUser('confirm');
      const payer = randomAddress();
      await startPurchase(user, 'basic', payer);
      const chain = fakeChain({ head: HEAD, logs: [transferLog({ payer, amount: 9990000n, block: 990 })] });

      // Block 990 is deeper than the safe head (988), so it must wait
      const early = await scanOnce({ rpc: chain, db, config });
      expect(early.transfers).toBe(0);

      chain.setHead(HEAD + 20);
      const later = await scanOnce({ rpc: chain, db, config });
      expect(later.matched).toBe(1);
    });

    test('refuses to scan a node on a different chain', async () => {
      await expect(scanOnce({ rpc: fakeChain({ chainId: 1 }), db, config }))
        .rejects.toThrow('expected 8453');
    });

    test('a second purchase extends the existing period', async () => {
      const user = await makeUser('stack');
      const payer = randomAddress();
      const first = transferLog({ payer, amount: 9990000n, block: 600 });
      const chain = fakeChain({ logs: [first] });

      await startPurchase(user, 'basic', payer);
      await scanOnce({ rpc: chain, db, config });

      // The second payment lands after the first scan, once the chain has moved on
      await startPurchase(user, 'basic', payer);
      chain.setLogs([first, transferLog({ payer, amount: 9990000n, block: 1050 })]);
      chain.setHead(HEAD + 100);
      const second = await scanOnce({ rpc: chain, db, config });
      expect(second.matched).toBe(1);

      const rows = await db.query(
        `SELECT EXTRACT(EPOCH FROM (MAX(period_end) - MIN(period_end))) / 86400 AS spread
         FROM subscriptions WHERE user_id = $1`,
        [user.id]
      );
      expect(Number(rows.rows[0].spread)).toBeGreaterThan(29);
    });

    test('a lapsed crypto period falls back to Free', async () => {
      const user = await makeUser('lapsed');
      await db.query(
        `INSERT INTO subscriptions (user_id, plan, status, stripe_subscription_id, period_end, created_at, updated_at)
         VALUES ($1, 'pro', 'active', NULL, NOW() - INTERVAL '1 day', NOW(), NOW())`,
        [user.id]
      );
      expect(await currentPlan(user.id)).toEqual({ plan: 'free', status: null });
    });
  });

  test('deleting an account is not blocked by a crypto period', async () => {
    const user = await makeUser('delete');
    const payer = randomAddress();
    await startPurchase(user, 'pro', payer);
    await scanOnce({
      rpc: fakeChain({ logs: [transferLog({ payer, amount: 19990000n, block: 600 })] }),
      db,
      config
    });

    const res = await request(app)
      .delete('/api/account')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ password: 'TestPassword123!' });
    expect(res.status).toBe(200);
    const left = await db.query('SELECT 1 FROM crypto_intents WHERE user_id = $1', [user.id]);
    expect(left.rows).toHaveLength(0);
  });
  test('a crash during settlement rolls back and the next scan grants the payment once', async () => {
    const user = await makeUser('crash');
    const payer = randomAddress();
    const created = await startPurchase(user, 'basic', payer);
    const logs = [transferLog({ payer, amount: 9990000n, block: 600 })];

    const original = db.query.bind(db);
    let armed = true;
    const spy = jest.spyOn(db, 'query').mockImplementation((text, params) => {
      if (armed && typeof text === 'string' && text.includes('INSERT INTO subscriptions')) {
        armed = false;
        return Promise.reject(new Error('simulated crash'));
      }
      return original(text, params);
    });
    try {
      await expect(scanOnce({ rpc: fakeChain({ logs }), db, config })).rejects.toThrow('simulated crash');
    } finally {
      spy.mockRestore();
    }

    // Nothing half-written: no transfer record, no paid purchase, no period
    expect((await db.query('SELECT 1 FROM crypto_transfers WHERE payer_address = $1', [payer])).rows).toHaveLength(0);
    expect((await db.query('SELECT status FROM crypto_intents WHERE id = $1', [created.body.id])).rows[0].status).toBe('pending');
    expect((await db.query('SELECT 1 FROM subscriptions WHERE user_id = $1', [user.id])).rows).toHaveLength(0);

    // The scan position did not advance, so the retry picks the transfer up
    const retry = await scanOnce({ rpc: fakeChain({ logs }), db, config });
    expect(retry.matched).toBe(1);
    expect((await db.query('SELECT status FROM crypto_intents WHERE id = $1', [created.body.id])).rows[0].status).toBe('paid');
  });

  describe('unmatched transfers (admin)', () => {
    test('are listed for payments:read and hidden from everyone else', async () => {
      const admin = await createTestUser({
        email: 'crypto-admin@example.com', password: 'AdminPass123!', username: 'cryptouadmin', role: 'admin'
      });
      const adminToken = await issueSession({ userId: admin.id, email: admin.email });
      const user = await makeUser('listed');
      const payer = randomAddress();
      await startPurchase(user, 'pro', payer);
      await scanOnce({
        rpc: fakeChain({ logs: [transferLog({ payer, amount: 1n, block: 700 })] }),
        db,
        config
      });

      const plain = await request(app)
        .get('/api/admin/crypto/unmatched')
        .set('Authorization', `Bearer ${user.token}`);
      expect(plain.status).toBe(403);

      const res = await request(app)
        .get('/api/admin/crypto/unmatched')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.transfers.some(t => t.payer_address === payer && t.amount_units === '1')).toBe(true);

      await db.query('DELETE FROM users WHERE id = $1', [admin.id]);
    });
  });
});
