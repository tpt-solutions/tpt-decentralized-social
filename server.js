require('dotenv').config();

const http = require('http');

const { db, createTables } = require('./config/database');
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
