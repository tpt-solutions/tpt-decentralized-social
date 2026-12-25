// TPT Decentralized Social Network - WebSocket Server

const WebSocket = require('ws');
const { cacheManager } = require('./cache');
const { verifyJWT, checkSession } = require('./utils/auth');

class WebSocketServer {
  constructor(server) {
    this.wss = new WebSocket.Server({ server });
    this.clients = new Map(); // userId -> Set of WebSocket connections
    this.userConnections = new Map(); // ws -> userId

    this.wss.on('connection', (ws, req) => {
      this.handleConnection(ws, req);
    });

    console.log('WebSocket server initialized');
  }

  async handleConnection(ws, req) {
    console.log('New WebSocket connection');

    // Authenticate the connection
    const url = new URL(req.url, 'http://localhost');
    const token = url.searchParams.get('token');

    if (!token) {
      ws.close(1008, 'Authentication required');
      return;
    }

    try {
      const decoded = verifyJWT(token);
      // Same rule as the HTTP API: the session must still be live (not logged out or idle)
      if (!(await checkSession(decoded))) {
        ws.close(1008, 'Session has ended');
        return;
      }
      const userId = decoded.userId;

      // Store the connection
      if (!this.clients.has(userId)) {
        this.clients.set(userId, new Set());
      }
      this.clients.get(userId).add(ws);
      this.userConnections.set(ws, userId);

      console.log(`User ${userId} connected via WebSocket`);

      // Send welcome message
      this.sendToUser(userId, {
        type: 'welcome',
        message: 'Connected to TPT Social WebSocket',
        timestamp: new Date().toISOString()
      });

      // Handle incoming messages
      ws.on('message', (message) => {
        this.handleMessage(ws, userId, message);
      });

      // Handle disconnection
      ws.on('close', () => {
        this.handleDisconnection(ws, userId);
      });

      // Handle errors
      ws.on('error', (error) => {
        console.error('WebSocket error:', error);
        this.handleDisconnection(ws, userId);
      });

      // Send online status update
      this.broadcastUserStatus(userId, 'online');

    } catch (err) {
      console.error('WebSocket authentication failed:', err);
      ws.close(1008, 'Invalid token');
    }
  }

  handleMessage(ws, userId, message) {
    try {
      const data = JSON.parse(message.toString());

      switch (data.type) {
        case 'ping':
          this.sendToConnection(ws, { type: 'pong', timestamp: new Date().toISOString() });
          break;

        case 'typing':
          this.handleTypingIndicator(userId, data);
          break;

        case 'message':
          this.handleDirectMessage(userId, data);
          break;

        case 'post_like':
          this.handlePostLike(userId, data);
          break;

        case 'post_comment':
          this.handlePostComment(userId, data);
          break;

        case 'join_community':
          this.handleCommunityJoin(userId, data);
          break;

        case 'leave_community':
          this.handleCommunityLeave(userId, data);
          break;

        default:
          console.log('Unknown message type:', data.type);
      }
    } catch (err) {
      console.error('Error handling WebSocket message:', err);
      this.sendToConnection(ws, {
        type: 'error',
        message: 'Invalid message format',
        timestamp: new Date().toISOString()
      });
    }
  }

  handleDisconnection(ws, userId) {
    console.log(`User ${userId} disconnected from WebSocket`);

    // Remove the connection
    if (this.clients.has(userId)) {
      this.clients.get(userId).delete(ws);
      if (this.clients.get(userId).size === 0) {
        this.clients.delete(userId);
        // Send offline status update
        this.broadcastUserStatus(userId, 'offline');
      }
    }

    this.userConnections.delete(ws);
  }

  // Send message to a specific user
  sendToUser(userId, message) {
    if (this.clients.has(userId)) {
      const connections = this.clients.get(userId);
      connections.forEach(ws => {
        if (ws.readyState === WebSocket.OPEN) {
          this.sendToConnection(ws, message);
        }
      });
    }
  }

  // Send message to a specific WebSocket connection
  sendToConnection(ws, message) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  // Broadcast message to all connected users
  broadcast(message, excludeUserId = null) {
    this.clients.forEach((connections, userId) => {
      if (userId !== excludeUserId) {
        connections.forEach(ws => {
          if (ws.readyState === WebSocket.OPEN) {
            this.sendToConnection(ws, message);
          }
        });
      }
    });
  }

  // Broadcast user status change
  broadcastUserStatus(userId, status) {
    this.broadcast({
      type: 'user_status',
      userId: userId,
      status: status,
      timestamp: new Date().toISOString()
    }, userId); // Don't send to the user themselves
  }

  // Handle typing indicators
  handleTypingIndicator(userId, data) {
    const { recipientId, isTyping } = data;

    this.sendToUser(recipientId, {
      type: 'typing_indicator',
      senderId: userId,
      isTyping: isTyping,
      timestamp: new Date().toISOString()
    });
  }

  // Handle direct messages
  handleDirectMessage(userId, data) {
    const { recipientId, content, encrypted } = data;

    // Store message in cache for real-time delivery
    const messageData = {
      id: Date.now().toString(),
      senderId: userId,
      recipientId: recipientId,
      content: content,
      encrypted: encrypted || false,
      timestamp: new Date().toISOString()
    };

    // Send to recipient
    this.sendToUser(recipientId, {
      type: 'direct_message',
      message: messageData
    });

    // Send confirmation to sender
    this.sendToUser(userId, {
      type: 'message_sent',
      message: messageData
    });
  }

  // Handle post likes
  handlePostLike(userId, data) {
    const { postId, action } = data; // action: 'like' or 'unlike'

    // Broadcast to all users who might be viewing this post
    this.broadcast({
      type: 'post_update',
      postId: postId,
      action: action,
      userId: userId,
      updateType: 'like',
      timestamp: new Date().toISOString()
    });

    // Invalidate cache for this post
    cacheManager.queryCache.invalidatePostData(postId);
  }

  // Handle post comments
  handlePostComment(userId, data) {
    const { postId, content, parentCommentId } = data;

    const commentData = {
      id: Date.now().toString(),
      postId: postId,
      userId: userId,
      content: content,
      parentCommentId: parentCommentId || null,
      timestamp: new Date().toISOString()
    };

    // Broadcast to all users who might be viewing this post
    this.broadcast({
      type: 'post_update',
      postId: postId,
      action: 'comment',
      userId: userId,
      comment: commentData,
      timestamp: new Date().toISOString()
    });

    // Invalidate cache for this post
    cacheManager.queryCache.invalidatePostData(postId);
  }

  // Handle community joins
  handleCommunityJoin(userId, data) {
    const { communityId } = data;

    // Notify community members
    this.broadcast({
      type: 'community_update',
      communityId: communityId,
      action: 'user_joined',
      userId: userId,
      timestamp: new Date().toISOString()
    });
  }

  // Handle community leaves
  handleCommunityLeave(userId, data) {
    const { communityId } = data;

    // Notify community members
    this.broadcast({
      type: 'community_update',
      communityId: communityId,
      action: 'user_left',
      userId: userId,
      timestamp: new Date().toISOString()
    });
  }

  // Send notification to user
  sendNotification(userId, notification) {
    this.sendToUser(userId, {
      type: 'notification',
      notification: {
        id: Date.now().toString(),
        ...notification,
        timestamp: new Date().toISOString()
      }
    });
  }

  // Get connection statistics
  getStats() {
    const totalConnections = Array.from(this.clients.values())
      .reduce((sum, connections) => sum + connections.size, 0);

    return {
      totalUsers: this.clients.size,
      totalConnections: totalConnections,
      activeConnections: Array.from(this.clients.values())
        .flatMap(connections => Array.from(connections))
        .filter(ws => ws.readyState === WebSocket.OPEN).length
    };
  }

  // Graceful shutdown
  shutdown() {
    console.log('Shutting down WebSocket server...');

    // Close all connections
    this.clients.forEach((connections) => {
      connections.forEach(ws => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.close(1001, 'Server shutdown');
        }
      });
    });

    this.clients.clear();
    this.userConnections.clear();
  }
}

module.exports = WebSocketServer;
