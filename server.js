require('dotenv').config();

const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

// Import refactored modules
const { db, createTables } = require('./config/database');
const { parseJSON, authenticate, corsHeaders } = require('./utils/auth');
const routes = require('./routes');

// Import existing modules (to be refactored later)
const WebSocketServer = require('./websocket');

// Server configuration
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';



// Route handler
function handleRequest(req, res) {
  corsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;
  const method = req.method;

  const routeKey = `${method} ${pathname}`;

  if (routes[routeKey]) {
    const routeHandler = routes[routeKey];

    // Handle middleware arrays
    if (Array.isArray(routeHandler)) {
      let index = 0;

      const next = () => {
        if (index < routeHandler.length) {
          const middleware = routeHandler[index++];
          if (typeof middleware === 'function') {
            middleware(req, res, next);
          } else {
            // If it's not a function, assume it's the final handler
            middleware(req, res, parsedUrl);
          }
        }
      };

      next();
    } else {
      // Single handler
      routeHandler(req, res, parsedUrl);
    }
  } else {
    // Serve static files
    if (pathname.startsWith('/static/')) {
      const filePath = path.join(__dirname, pathname);
      fs.readFile(filePath, (err, data) => {
        if (err) {
          res.writeHead(404);
          res.end('File not found');
        } else {
          const ext = path.extname(filePath);
          const contentType = {
            '.html': 'text/html',
            '.css': 'text/css',
            '.js': 'application/javascript',
            '.json': 'application/json'
          }[ext] || 'text/plain';
          res.writeHead(200, { 'Content-Type': contentType });
          res.end(data);
        }
      });
    } else {
      // Try to serve HTML pages
      const htmlPath = path.join(__dirname, 'views', pathname === '/' ? 'index.html' : pathname + '.html');
      fs.readFile(htmlPath, (err, data) => {
        if (err) {
          res.writeHead(404);
          res.end('Page not found');
        } else {
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end(data);
        }
      });
    }
  }
}



// Create server
const server = http.createServer(handleRequest);

// Initialize WebSocket server
const wss = new WebSocketServer(server);

// Connect to database and start server
async function startServer() {
  try {
    await db.connect();
    console.log('Connected to PostgreSQL database');

    // Create tables if they don't exist
    await createTables();

    server.listen(PORT, HOST, () => {
      console.log(`Server running at http://${HOST}:${PORT}`);
      console.log(`WebSocket server ready for real-time connections`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}



// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('Shutting down server...');
  await db.end();
  server.close(() => {
    console.log('Server shut down');
    process.exit(0);
  });
});

// Start the server
startServer();
