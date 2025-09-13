// TPT Decentralized Social Network - API Documentation System

class APIDocumentation {
  constructor() {
    this.endpoints = new Map();
    this.schemas = new Map();
    this.examples = new Map();
    this.changelogs = [];
    this.versions = new Map();

    this.initializeAPIDocs();
  }

  // Initialize API documentation
  initializeAPIDocs() {
    this.addEndpoint({
      path: '/api/health',
      method: 'GET',
      description: 'Health check endpoint',
      tags: ['System'],
      parameters: [],
      responses: {
        200: {
          description: 'System is healthy',
          schema: {
            type: 'object',
            properties: {
              status: { type: 'string', example: 'OK' },
              timestamp: { type: 'string', format: 'date-time' }
            }
          }
        }
      },
      examples: {
        request: 'GET /api/health',
        response: {
          status: 'OK',
          timestamp: '2025-01-13T12:45:16.000Z'
        }
      }
    });

    this.addEndpoint({
      path: '/api/auth/register',
      method: 'POST',
      description: 'Register a new user account',
      tags: ['Authentication'],
      parameters: [],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['email', 'password', 'username', 'firstName', 'lastName'],
              properties: {
                email: { type: 'string', format: 'email', example: 'user@example.com' },
                password: { type: 'string', minLength: 8, example: 'SecurePass123!' },
                username: { type: 'string', minLength: 3, example: 'johndoe' },
                firstName: { type: 'string', example: 'John' },
                lastName: { type: 'string', example: 'Doe' },
                dateOfBirth: { type: 'string', format: 'date', example: '1990-01-01' },
                country: { type: 'string', example: 'US' },
                language: { type: 'string', example: 'en' }
              }
            }
          }
        }
      },
      responses: {
        201: {
          description: 'User registered successfully',
          schema: {
            type: 'object',
            properties: {
              success: { type: 'boolean', example: true },
              userId: { type: 'string', example: 'user123' },
              message: { type: 'string' },
              publicKey: { type: 'string' }
            }
          }
        },
        400: {
          description: 'Validation error',
          schema: {
            type: 'object',
            properties: {
              success: { type: 'boolean', example: false },
              errors: {
                type: 'array',
                items: { type: 'string' },
                example: ['Email is required', 'Password too weak']
              }
            }
          }
        }
      },
      examples: {
        request: {
          email: 'user@example.com',
          password: 'SecurePass123!',
          username: 'johndoe',
          firstName: 'John',
          lastName: 'Doe',
          dateOfBirth: '1990-01-01',
          country: 'US',
          language: 'en'
        },
        response: {
          success: true,
          userId: 'user123',
          message: 'User registered successfully. Please check your email for verification.',
          publicKey: '-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----'
        }
      }
    });

    this.addEndpoint({
      path: '/api/auth/login',
      method: 'POST',
      description: 'Authenticate user and get access token',
      tags: ['Authentication'],
      parameters: [],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['email', 'password'],
              properties: {
                email: { type: 'string', format: 'email' },
                password: { type: 'string' }
              }
            }
          }
        }
      },
      responses: {
        200: {
          description: 'Login successful',
          schema: {
            type: 'object',
            properties: {
              success: { type: 'boolean' },
              token: { type: 'string' },
              user: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  email: { type: 'string' },
                  username: { type: 'string' },
                  role: { type: 'string' },
                  profile: { type: 'object' }
                }
              },
              session: { type: 'object' }
            }
          }
        },
        401: {
          description: 'Invalid credentials',
          schema: {
            type: 'object',
            properties: {
              success: { type: 'boolean', example: false },
              error: { type: 'string', example: 'Invalid credentials' }
            }
          }
        }
      },
      examples: {
        request: {
          email: 'user@example.com',
          password: 'SecurePass123!'
        },
        response: {
          success: true,
          token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
          user: {
            id: 'user123',
            email: 'user@example.com',
            username: 'johndoe',
            role: 'user',
            profile: {
              displayName: 'John Doe',
              avatar: null,
              bio: 'Software developer'
            }
          },
          session: {
            id: 'session456',
            createdAt: '2025-01-13T12:45:16.000Z'
          }
        }
      }
    });

    this.addEndpoint({
      path: '/api/posts',
      method: 'GET',
      description: 'Get user posts and public posts',
      tags: ['Posts', 'Content'],
      security: [{ bearerAuth: [] }],
      parameters: [
        {
          name: 'limit',
          in: 'query',
          schema: { type: 'integer', default: 50, maximum: 100 },
          description: 'Maximum number of posts to return'
        },
        {
          name: 'offset',
          in: 'query',
          schema: { type: 'integer', default: 0 },
          description: 'Number of posts to skip'
        }
      ],
      responses: {
        200: {
          description: 'Posts retrieved successfully',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                user_id: { type: 'string' },
                content: { type: 'string' },
                is_public: { type: 'boolean' },
                created_at: { type: 'string', format: 'date-time' },
                author_name: { type: 'string' },
                likes: { type: 'integer' },
                comments: { type: 'integer' }
              }
            }
          }
        }
      }
    });

    this.addEndpoint({
      path: '/api/posts',
      method: 'POST',
      description: 'Create a new post',
      tags: ['Posts', 'Content'],
      security: [{ bearerAuth: [] }],
      parameters: [],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['content'],
              properties: {
                content: { type: 'string', maxLength: 10000 },
                isPublic: { type: 'boolean', default: false }
              }
            }
          }
        }
      },
      responses: {
        201: {
          description: 'Post created successfully',
          schema: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              user_id: { type: 'string' },
              content: { type: 'string' },
              is_public: { type: 'boolean' },
              created_at: { type: 'string', format: 'date-time' }
            }
          }
        }
      }
    });

    this.addEndpoint({
      path: '/api/user/profile',
      method: 'GET',
      description: 'Get current user profile',
      tags: ['Users', 'Profile'],
      security: [{ bearerAuth: [] }],
      parameters: [],
      responses: {
        200: {
          description: 'Profile retrieved successfully',
          schema: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              username: { type: 'string' },
              email: { type: 'string' },
              firstName: { type: 'string' },
              lastName: { type: 'string' },
              displayName: { type: 'string' },
              bio: { type: 'string' },
              avatar: { type: 'string', nullable: true },
              location: { type: 'string' },
              website: { type: 'string' },
              created_at: { type: 'string', format: 'date-time' }
            }
          }
        }
      }
    });

    this.addEndpoint({
      path: '/api/analytics',
      method: 'GET',
      description: 'Get user analytics and engagement metrics',
      tags: ['Analytics', 'Users'],
      security: [{ bearerAuth: [] }],
      parameters: [],
      responses: {
        200: {
          description: 'Analytics retrieved successfully',
          schema: {
            type: 'object',
            properties: {
              totalViews: { type: 'integer' },
              totalLikes: { type: 'integer' },
              newFollowers: { type: 'integer' },
              engagementRate: { type: 'number' }
            }
          }
        }
      }
    });

    this.addEndpoint({
      path: '/api/payments/create-session',
      method: 'POST',
      description: 'Create Stripe payment session for subscription',
      tags: ['Payments', 'Billing'],
      security: [{ bearerAuth: [] }],
      parameters: [],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['plan', 'priceId'],
              properties: {
                plan: { type: 'string', enum: ['basic', 'pro', 'enterprise'] },
                priceId: { type: 'string' }
              }
            }
          }
        }
      },
      responses: {
        200: {
          description: 'Payment session created',
          schema: {
            type: 'object',
            properties: {
              sessionId: { type: 'string' },
              url: { type: 'string' }
            }
          }
        }
      }
    });

    this.addEndpoint({
      path: '/api/ipfs/upload',
      method: 'POST',
      description: 'Upload content to IPFS decentralized storage',
      tags: ['IPFS', 'Storage', 'Decentralized'],
      security: [{ bearerAuth: [] }],
      parameters: [],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['content'],
              properties: {
                content: { type: 'string' },
                fileName: { type: 'string' }
              }
            }
          }
        }
      },
      responses: {
        201: {
          description: 'Content uploaded to IPFS',
          schema: {
            type: 'object',
            properties: {
              ipfsHash: { type: 'string' },
              postId: { type: 'string' },
              url: { type: 'string' }
            }
          }
        }
      }
    });

    this.addEndpoint({
      path: '/api/admin/dashboard',
      method: 'GET',
      description: 'Get admin dashboard metrics (Super Admin only)',
      tags: ['Admin', 'Dashboard'],
      security: [{ bearerAuth: [] }],
      parameters: [],
      responses: {
        200: {
          description: 'Admin metrics retrieved',
          schema: {
            type: 'object',
            properties: {
              totalUsers: { type: 'integer' },
              totalPosts: { type: 'integer' },
              activeSubscriptions: { type: 'integer' },
              totalRevenue: { type: 'number' },
              timestamp: { type: 'string', format: 'date-time' }
            }
          }
        },
        403: {
          description: 'Access denied',
          schema: {
            type: 'object',
            properties: {
              error: { type: 'string', example: 'Access denied' }
            }
          }
        }
      }
    });

    // Add more endpoints...
    this.addNotificationEndpoints();
    this.addModerationEndpoints();
    this.addAnalyticsEndpoints();
  }

  // Add notification endpoints
  addNotificationEndpoints() {
    this.addEndpoint({
      path: '/api/notifications',
      method: 'GET',
      description: 'Get user notifications',
      tags: ['Notifications'],
      security: [{ bearerAuth: [] }],
      parameters: [
        {
          name: 'limit',
          in: 'query',
          schema: { type: 'integer', default: 50 }
        },
        {
          name: 'unreadOnly',
          in: 'query',
          schema: { type: 'boolean', default: false }
        }
      ],
      responses: {
        200: {
          description: 'Notifications retrieved',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                type: { type: 'string' },
                title: { type: 'string' },
                message: { type: 'string' },
                read: { type: 'boolean' },
                createdAt: { type: 'string', format: 'date-time' }
              }
            }
          }
        }
      }
    });

    this.addEndpoint({
      path: '/api/notifications/{id}/read',
      method: 'PUT',
      description: 'Mark notification as read',
      tags: ['Notifications'],
      security: [{ bearerAuth: [] }],
      parameters: [
        {
          name: 'id',
          in: 'path',
          required: true,
          schema: { type: 'string' }
        }
      ],
      responses: {
        200: {
          description: 'Notification marked as read'
        }
      }
    });
  }

  // Add moderation endpoints
  addModerationEndpoints() {
    this.addEndpoint({
      path: '/api/moderation/report',
      method: 'POST',
      description: 'Report content for moderation',
      tags: ['Moderation'],
      security: [{ bearerAuth: [] }],
      parameters: [],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['contentId', 'contentType', 'reason'],
              properties: {
                contentId: { type: 'string' },
                contentType: { type: 'string', enum: ['post', 'comment', 'user'] },
                reason: { type: 'string' },
                description: { type: 'string' }
              }
            }
          }
        }
      },
      responses: {
        200: {
          description: 'Content reported successfully',
          schema: {
            type: 'object',
            properties: {
              reportId: { type: 'string' },
              message: { type: 'string' }
            }
          }
        }
      }
    });
  }

  // Add analytics endpoints
  addAnalyticsEndpoints() {
    this.addEndpoint({
      path: '/api/analytics/platform',
      method: 'GET',
      description: 'Get platform analytics (Admin only)',
      tags: ['Analytics', 'Admin'],
      security: [{ bearerAuth: [] }],
      parameters: [
        {
          name: 'timeRange',
          in: 'query',
          schema: { type: 'string', default: '30d' }
        }
      ],
      responses: {
        200: {
          description: 'Platform analytics retrieved',
          schema: {
            type: 'object',
            properties: {
              overview: { type: 'object' },
              performance: { type: 'object' },
              engagement: { type: 'object' },
              revenue: { type: 'object' },
              trends: { type: 'array' }
            }
          }
        }
      }
    });
  }

  // Add endpoint to documentation
  addEndpoint(endpoint) {
    const key = `${endpoint.method} ${endpoint.path}`;
    this.endpoints.set(key, endpoint);
  }

  // Generate OpenAPI/Swagger specification
  generateOpenAPISpec() {
    const spec = {
      openapi: '3.0.3',
      info: {
        title: 'TPT Decentralized Social Network API',
        description: 'A comprehensive API for the TPT decentralized social network platform',
        version: '1.0.0',
        contact: {
          name: 'TPT Social Support',
          email: 'support@tptsocial.com'
        },
        license: {
          name: 'MIT',
          url: 'https://opensource.org/licenses/MIT'
        }
      },
      servers: [
        {
          url: 'https://api.tptsocial.com/v1',
          description: 'Production server'
        },
        {
          url: 'http://localhost:3000/api',
          description: 'Development server'
        }
      ],
      security: [
        {
          bearerAuth: []
        }
      ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT'
          }
        },
        schemas: this.generateSchemas()
      },
      paths: this.generatePaths(),
      tags: [
        { name: 'Authentication', description: 'User authentication and authorization' },
        { name: 'Users', description: 'User management and profiles' },
        { name: 'Posts', description: 'Content creation and management' },
        { name: 'Analytics', description: 'Analytics and metrics' },
        { name: 'Payments', description: 'Payment processing and billing' },
        { name: 'IPFS', description: 'Decentralized storage operations' },
        { name: 'Notifications', description: 'Real-time notifications' },
        { name: 'Moderation', description: 'Content moderation and reporting' },
        { name: 'Admin', description: 'Administrative operations' },
        { name: 'System', description: 'System health and monitoring' }
      ]
    };

    return spec;
  }

  // Generate schemas for OpenAPI spec
  generateSchemas() {
    const schemas = {
      User: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          username: { type: 'string' },
          email: { type: 'string', format: 'email' },
          firstName: { type: 'string' },
          lastName: { type: 'string' },
          displayName: { type: 'string' },
          bio: { type: 'string' },
          avatar: { type: 'string', nullable: true },
          location: { type: 'string' },
          website: { type: 'string' },
          created_at: { type: 'string', format: 'date-time' }
        }
      },
      Post: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          user_id: { type: 'string' },
          content: { type: 'string' },
          is_public: { type: 'boolean' },
          created_at: { type: 'string', format: 'date-time' },
          author_name: { type: 'string' },
          likes: { type: 'integer' },
          comments: { type: 'integer' }
        }
      },
      Notification: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          type: { type: 'string' },
          title: { type: 'string' },
          message: { type: 'string' },
          read: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' }
        }
      },
      Error: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: { type: 'string' },
          errors: {
            type: 'array',
            items: { type: 'string' }
          }
        }
      }
    };

    return schemas;
  }

  // Generate paths for OpenAPI spec
  generatePaths() {
    const paths = {};

    for (const [key, endpoint] of this.endpoints.entries()) {
      const [method, path] = key.split(' ');
      const methodLower = method.toLowerCase();

      if (!paths[path]) {
        paths[path] = {};
      }

      paths[path][methodLower] = {
        summary: endpoint.description,
        description: endpoint.description,
        tags: endpoint.tags,
        parameters: endpoint.parameters || [],
        responses: this.formatResponses(endpoint.responses)
      };

      if (endpoint.requestBody) {
        paths[path][methodLower].requestBody = endpoint.requestBody;
      }

      if (endpoint.security) {
        paths[path][methodLower].security = endpoint.security;
      }
    }

    return paths;
  }

  // Format responses for OpenAPI spec
  formatResponses(responses) {
    const formatted = {};

    for (const [statusCode, response] of Object.entries(responses)) {
      formatted[statusCode] = {
        description: response.description,
        content: {
          'application/json': {
            schema: response.schema
          }
        }
      };
    }

    return formatted;
  }

  // Generate Postman collection
  generatePostmanCollection() {
    const collection = {
      info: {
        name: 'TPT Decentralized Social Network API',
        description: 'Complete API collection for TPT Social Network',
        schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'
      },
      item: [],
      variable: [
        {
          key: 'baseUrl',
          value: 'http://localhost:3000',
          type: 'string'
        },
        {
          key: 'token',
          value: '',
          type: 'string'
        }
      ]
    };

    // Group endpoints by tags
    const groupedEndpoints = new Map();

    for (const [key, endpoint] of this.endpoints.entries()) {
      for (const tag of endpoint.tags) {
        if (!groupedEndpoints.has(tag)) {
          groupedEndpoints.set(tag, []);
        }
        groupedEndpoints.get(tag).push({ key, endpoint });
      }
    }

    // Create folders for each tag
    for (const [tag, endpoints] of groupedEndpoints.entries()) {
      const folder = {
        name: tag,
        item: []
      };

      for (const { key, endpoint } of endpoints) {
        const [method, path] = key.split(' ');

        const request = {
          name: endpoint.description,
          request: {
            method: method,
            header: [
              {
                key: 'Content-Type',
                value: 'application/json'
              }
            ],
            url: {
              raw: '{{baseUrl}}' + path,
              host: ['{{baseUrl}}'],
              path: path.split('/').filter(p => p)
            }
          }
        };

        // Add authorization header for secured endpoints
        if (endpoint.security) {
          request.request.header.push({
            key: 'Authorization',
            value: 'Bearer {{token}}'
          });
        }

        // Add request body if present
        if (endpoint.requestBody && endpoint.examples?.request) {
          request.request.body = {
            mode: 'raw',
            raw: JSON.stringify(endpoint.examples.request, null, 2)
          };
        }

        folder.item.push(request);
      }

      collection.item.push(folder);
    }

    return collection;
  }

  // Generate API changelog
  addChangelogEntry(version, date, changes) {
    this.changelogs.unshift({
      version,
      date,
      changes
    });

    // Keep only last 10 changelog entries
    if (this.changelogs.length > 10) {
      this.changelogs.splice(10);
    }
  }

  // Get API documentation
  getDocumentation(format = 'openapi') {
    switch (format) {
      case 'openapi':
      case 'swagger':
        return this.generateOpenAPISpec();
      case 'postman':
        return this.generatePostmanCollection();
      case 'markdown':
        return this.generateMarkdownDocs();
      default:
        return this.generateOpenAPISpec();
    }
  }

  // Generate Markdown documentation
  generateMarkdownDocs() {
    let markdown = '# TPT Decentralized Social Network API\n\n';
    markdown += '## Overview\n\n';
    markdown += 'This API provides comprehensive functionality for the TPT decentralized social network platform.\n\n';

    // Group endpoints by tags
    const groupedEndpoints = new Map();

    for (const [key, endpoint] of this.endpoints.entries()) {
      for (const tag of endpoint.tags) {
        if (!groupedEndpoints.has(tag)) {
          groupedEndpoints.set(tag, []);
        }
        groupedEndpoints.get(tag).push({ key, endpoint });
      }
    }

    // Generate documentation for each tag
    for (const [tag, endpoints] of groupedEndpoints.entries()) {
      markdown += `## ${tag}\n\n`;

      for (const { key, endpoint } of endpoints) {
        const [method, path] = key.split(' ');

        markdown += `### ${method} ${path}\n\n`;
        markdown += `${endpoint.description}\n\n`;

        if (endpoint.parameters && endpoint.parameters.length > 0) {
          markdown += '**Parameters:**\n\n';
          for (const param of endpoint.parameters) {
            markdown += `- \`${param.name}\` (${param.in}): ${param.description}\n`;
          }
          markdown += '\n';
        }

        if (endpoint.examples?.request) {
          markdown += '**Example Request:**\n\n```json\n';
          markdown += JSON.stringify(endpoint.examples.request, null, 2);
          markdown += '\n```\n\n';
        }

        if (endpoint.examples?.response) {
          markdown += '**Example Response:**\n\n```json\n';
          markdown += JSON.stringify(endpoint.examples.response, null, 2);
          markdown += '\n```\n\n';
        }
      }
    }

    return markdown;
  }

  // Validate API request against documentation
  validateRequest(method, path, requestData) {
    const key = `${method.toUpperCase()} ${path}`;
    const endpoint = this.endpoints.get(key);

    if (!endpoint) {
      return { valid: false, error: 'Endpoint not found in documentation' };
    }

    const errors = [];

    // Validate required parameters
    if (endpoint.parameters) {
      for (const param of endpoint.parameters) {
        if (param.required && !requestData[param.name]) {
          errors.push(`Missing required parameter: ${param.name}`);
        }
      }
    }

    // Validate request body schema
    if (endpoint.requestBody && endpoint.requestBody.required) {
      if (!requestData.body) {
        errors.push('Request body is required');
      } else {
        // Basic schema validation could be implemented here
      }
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  // Get endpoint information
  getEndpoint(method, path) {
    const key = `${method.toUpperCase()} ${path}`;
    return this.endpoints.get(key);
  }

  // List all endpoints
  listEndpoints(tag = null) {
    const endpoints = [];

    for (const [key, endpoint] of this.endpoints.entries()) {
      if (!tag || endpoint.tags.includes(tag)) {
        const [method, path] = key.split(' ');
        endpoints.push({
          method,
          path,
          description: endpoint.description,
          tags: endpoint.tags
        });
      }
    }

    return endpoints;
  }

  // Search endpoints
  searchEndpoints(query) {
    const results = [];
    const searchTerm = query.toLowerCase();

    for (const [key, endpoint] of this.endpoints.entries()) {
      if (
        endpoint.description.toLowerCase().includes(searchTerm) ||
        endpoint.tags.some(tag => tag.toLowerCase().includes(searchTerm)) ||
        key.toLowerCase().includes(searchTerm)
      ) {
        const [method, path] = key.split(' ');
        results.push({
          method,
          path,
          description: endpoint.description,
          tags: endpoint.tags
        });
      }
    }

    return results;
  }
}

module.exports = APIDocumentation;
