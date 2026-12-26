/**
 * Crypto payments: watches an EVM chain for USDC transfers to the merchant address
 * and turns matching transfers into paid subscription periods.
 *
 * No funds are held by the service. Customers pay the merchant address directly from
 * their own wallet; this module only reads the public chain.
 *
 * Matching rule: a transfer matches the oldest pending purchase intent with the same
 * payer address and the exact same amount, if that intent has not expired. Anything
 * else is still recorded in crypto_transfers (intent_id NULL) for manual review.
 *
 * Safety:
 *   - Only blocks at least `confirmations` deep are read, which limits reorg risk.
 *   - Each log is recorded once (crypto_transfers primary key), so a rescan cannot
 *     grant the same payment twice.
 *   - The configured chain id is checked against the RPC node before any scan.
 */

const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'; // keccak256("Transfer(address,address,uint256)")
const SCAN_KEY = 'usdc';
const USDC_DECIMALS = 6n;

function addressToTopic(address) {
  return '0x' + '0'.repeat(24) + address.slice(2).toLowerCase();
}

function topicToAddress(topic) {
  return '0x' + topic.slice(-40).toLowerCase();
}

function formatUsdc(units) {
  const value = BigInt(units);
  const scale = 10n ** USDC_DECIMALS;
  return `${value / scale}.${(value % scale).toString().padStart(Number(USDC_DECIMALS), '0')}`;
}

/** Settings from the environment. Returns null when crypto payments are not configured. */
function readCryptoConfig(env = process.env) {
  const merchant = env.CRYPTO_MERCHANT_ADDRESS;
  const token = env.CRYPTO_USDC_ADDRESS;
  const chainId = parseInt(env.CRYPTO_CHAIN_ID, 10);
  if (!merchant || !token || !Number.isInteger(chainId)) return null;
  return {
    merchant: merchant.toLowerCase(),
    token: token.toLowerCase(),
    chainId,
    rpcUrl: env.CRYPTO_RPC_URL || null,
    confirmations: parseInt(env.CRYPTO_CONFIRMATIONS, 10) || 12,
    startBlock: env.CRYPTO_START_BLOCK ? parseInt(env.CRYPTO_START_BLOCK, 10) : null
  };
}

/** Minimal JSON-RPC client. `fetchImpl` is injectable so tests can use a fake chain. */
function createRpcClient({ url, fetchImpl = globalThis.fetch }) {
  let nextId = 1;
  return {
    async call(method, params = []) {
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, params })
      });
      if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
      const body = await res.json();
      if (body.error) throw new Error(`RPC error: ${body.error.message}`);
      return body.result;
    }
  };
}

/** Marks expired pending intents so they can no longer be matched. */
async function expireIntents(db) {
  await db.query(`UPDATE crypto_intents SET status = 'expired' WHERE status = 'pending' AND expires_at <= NOW()`);
}

// Unmatched transfers keep the payer address for REDACTION_DAYS, for review. After that the
// address is removed and the amount and block are kept as an aggregate record.
const REDACTION_DAYS = 90;

async function redactOldTransfers(db) {
  await db.query(
    `UPDATE crypto_transfers
     SET payer_address = NULL, redacted_at = NOW()
     WHERE intent_id IS NULL AND redacted_at IS NULL
       AND seen_at < NOW() - ($1 || ' days')::interval`,
    [String(REDACTION_DAYS)]
  );
}

/** Tries to pay one recorded transfer. Returns the paid intent, or null. */
async function matchTransfer(db, { id, payer, amount, txHash }) {
  const claimed = await db.query(
    `UPDATE crypto_intents
     SET status = 'paid', tx_hash = $3, paid_at = NOW()
     WHERE id = (
       SELECT id FROM crypto_intents
       WHERE status = 'pending' AND expires_at > NOW()
         AND payer_address = $1 AND amount_units = $2
       ORDER BY created_at
       LIMIT 1
       FOR UPDATE SKIP LOCKED
     )
     RETURNING id, user_id, plan, period_days`,
    [payer, amount.toString(), txHash]
  );
  if (claimed.rows.length === 0) return null;

  const intent = claimed.rows[0];
  // Stack onto any remaining crypto period, so buying again extends the subscription
  await db.query(
    `INSERT INTO subscriptions (user_id, plan, status, stripe_subscription_id, period_end, created_at, updated_at)
     VALUES (
       $1, $2, 'active', NULL,
       GREATEST(
         COALESCE((SELECT MAX(period_end) FROM subscriptions
                   WHERE user_id = $1 AND stripe_subscription_id IS NULL), NOW()),
         NOW()
       ) + ($3 || ' days')::interval,
       NOW(), NOW()
     )`,
    [intent.user_id, intent.plan, String(intent.period_days)]
  );
  await db.query('UPDATE crypto_transfers SET intent_id = $2 WHERE id = $1', [id, intent.id]);
  return intent;
}

/**
 * Reads new blocks once and records or matches every merchant transfer found.
 * @returns {Promise<{from: number|null, to: number|null, transfers: number, matched: number}>}
 */
async function scanOnce({ rpc, db, config, maxBlocks = 500 }) {
  await redactOldTransfers(db);
  const chainId = parseInt(await rpc.call('eth_chainId'), 16);
  if (chainId !== config.chainId) {
    throw new Error(`RPC is on chain ${chainId}, expected ${config.chainId}`);
  }

  await expireIntents(db);

  const head = parseInt(await rpc.call('eth_blockNumber'), 16);
  const safeHead = head - config.confirmations;

  const scanKey = config.scanKey || SCAN_KEY;
  const state = await db.query('SELECT last_block FROM crypto_scan_state WHERE key = $1', [scanKey]);
  const from = state.rows.length > 0
    ? Number(state.rows[0].last_block) + 1
    : (config.startBlock ?? safeHead);
  if (from > safeHead) {
    return { from: null, to: null, transfers: 0, matched: 0 };
  }
  const to = Math.min(safeHead, from + maxBlocks - 1);

  const logs = await rpc.call('eth_getLogs', [{
    address: config.token,
    topics: [TRANSFER_TOPIC, null, addressToTopic(config.merchant)],
    fromBlock: '0x' + from.toString(16),
    toBlock: '0x' + to.toString(16)
  }]);

  let transfers = 0;
  let matched = 0;
  for (const log of logs) {
    const id = `${log.transactionHash}:${parseInt(log.logIndex, 16)}`;
    const payer = topicToAddress(log.topics[1]);
    const amount = BigInt(log.data);

    // Record and match in one transaction: if anything fails, neither happens, and the
    // transfer is picked up again on the next scan.
    await db.query('BEGIN');
    try {
      const recorded = await db.query(
        `INSERT INTO crypto_transfers (id, block_number, payer_address, amount_units)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO NOTHING
         RETURNING id`,
        [id, parseInt(log.blockNumber, 16), payer, amount.toString()]
      );
      if (recorded.rows.length === 0) {
        await db.query('COMMIT'); // already seen on an earlier scan
        continue;
      }
      transfers++;
      if (await matchTransfer(db, { id, payer, amount, txHash: log.transactionHash })) matched++;
      await db.query('COMMIT');
    } catch (err) {
      await db.query('ROLLBACK');
      throw err;
    }
  }

  await db.query(
    `INSERT INTO crypto_scan_state (key, last_block) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET last_block = EXCLUDED.last_block`,
    [scanKey, to]
  );
  return { from, to, transfers, matched };
}

/** Runs scanOnce on an interval inside the server process. Scans never overlap. */
function startWatcher({ rpc, db, config, intervalMs = 30000, logger = console }) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const result = await scanOnce({ rpc, db, config });
      if (result.transfers > 0) {
        logger.log(`Crypto payments: blocks ${result.from}-${result.to}, ${result.transfers} transfer(s), ${result.matched} matched`);
      }
    } catch (err) {
      logger.error('Crypto payment scan failed:', err.message);
    } finally {
      running = false;
    }
  }, intervalMs);
  return { stop: () => clearInterval(timer) };
}

module.exports = {
  TRANSFER_TOPIC,
  addressToTopic,
  topicToAddress,
  formatUsdc,
  readCryptoConfig,
  createRpcClient,
  redactOldTransfers,
  REDACTION_DAYS,
  scanOnce,
  startWatcher
};
