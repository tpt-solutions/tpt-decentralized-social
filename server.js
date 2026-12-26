require('dotenv').config();

const http = require('http');

const { db, createClient, createTables } = require('./config/database');
const app = require('./app');

// Server configuration
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';

const server = http.createServer(app);

// Connect to database, create tables and start listening.
async function startServer() {
  // Loaded here so importing this module (e.g. from tests) has no side effects.
  const WebSocketServer = require('./websocket');

  try {
    await db.connect();
    console.log('Connected to PostgreSQL database');

    await createTables();

    new WebSocketServer(server);

    // Crypto payments: read the chain for USDC transfers, only if an RPC URL is set
    const { readCryptoConfig, createRpcClient, startWatcher } = require('./utils/chainWatcher');
    const chain = readCryptoConfig();
    if (chain && chain.rpcUrl) {
      // The watcher gets its own connection so its transactions stay separate from requests
      const watcherDb = createClient();
      await watcherDb.connect();
      startWatcher({
        rpc: createRpcClient({ url: chain.rpcUrl }),
        db: watcherDb,
        config: chain,
        intervalMs: parseInt(process.env.CRYPTO_SCAN_INTERVAL_MS, 10) || 30000
      });
      console.log(`Crypto payment watcher running on chain ${chain.chainId}`);
    }

    // IPFS: retry failed pins and unpin deleted posts, if a node is configured
    const { readIpfsConfig } = require('./utils/ipfs');
    const { startIpfsWorker } = require('./utils/ipfsJobs');
    const ipfs = readIpfsConfig();
    if (ipfs) {
      startIpfsWorker({ db, apiUrl: ipfs.apiUrl });
      console.log('IPFS job worker running');
    }

    // Renewal reminders for crypto subscriptions (emails only if mail is configured)
    const { startRenewalWorker } = require('./utils/renewals');
    startRenewalWorker({ db });

    server.listen(PORT, HOST, () => {
      console.log(`Server running at http://${HOST}:${PORT}`);
      console.log('WebSocket server ready for real-time connections');
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();

  process.on('SIGINT', async () => {
    console.log('Shutting down server...');
    await db.end();
    server.close(() => {
      console.log('Server shut down');
      process.exit(0);
    });
  });
}

module.exports = { app, server, startServer };
