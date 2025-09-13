/**
 * Custom error classes for the TPT Decentralized Social Network
 * Provides structured error handling throughout the application
 */

// Base Application Error
class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR') {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.timestamp = new Date().toISOString();

    // Capture stack trace
    Error.captureStackTrace(this, this.constructor);
  }

  toJSON() {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      statusCode: this.statusCode,
      timestamp: this.timestamp,
      stack: process.env.NODE_ENV === 'development' ? this.stack : undefined
    };
  }
}

// Authentication & Authorization Errors
class AuthenticationError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, 401, 'AUTHENTICATION_ERROR');
  }
}

class AuthorizationError extends AppError {
  constructor(message = 'Insufficient permissions') {
    super(message, 403, 'AUTHORIZATION_ERROR');
  }
}

class TokenExpiredError extends AppError {
  constructor(message = 'Token has expired') {
    super(message, 401, 'TOKEN_EXPIRED');
  }
}

class InvalidTokenError extends AppError {
  constructor(message = 'Invalid token') {
    super(message, 401, 'INVALID_TOKEN');
  }
}

// Resource Errors
class NotFoundError extends AppError {
  constructor(resource = 'Resource', identifier = '') {
    const message = identifier ? `${resource} with identifier '${identifier}' not found` : `${resource} not found`;
    super(message, 404, 'NOT_FOUND');
    this.resource = resource;
    this.identifier = identifier;
  }
}

class ValidationError extends AppError {
  constructor(message = 'Validation failed', details = null) {
    super(message, 400, 'VALIDATION_ERROR');
    this.details = details;
  }
}

class ConflictError extends AppError {
  constructor(message = 'Resource conflict', resource = '') {
    super(message, 409, 'CONFLICT');
    this.resource = resource;
  }
}

class DuplicateError extends ConflictError {
  constructor(resource = 'Resource', field = '') {
    super(`${resource} with this ${field} already exists`, resource);
    this.code = 'DUPLICATE_ERROR';
    this.field = field;
  }
}

// Business Logic Errors
class BusinessRuleError extends AppError {
  constructor(message = 'Business rule violation', rule = '') {
    super(message, 400, 'BUSINESS_RULE_ERROR');
    this.rule = rule;
  }
}

class SubscriptionError extends AppError {
  constructor(message = 'Subscription error', type = '') {
    super(message, 400, 'SUBSCRIPTION_ERROR');
    this.type = type;
  }
}

class PaymentError extends AppError {
  constructor(message = 'Payment processing failed', provider = '') {
    super(message, 402, 'PAYMENT_ERROR');
    this.provider = provider;
  }
}

class LimitExceededError extends AppError {
  constructor(resource = 'Resource', limit = 0, current = 0) {
    super(`${resource} limit exceeded. Current: ${current}, Limit: ${limit}`, 429, 'LIMIT_EXCEEDED');
    this.resource = resource;
    this.limit = limit;
    this.current = current;
  }
}

// External Service Errors
class ExternalServiceError extends AppError {
  constructor(service = 'External service', message = 'Service unavailable') {
    super(`${service}: ${message}`, 502, 'EXTERNAL_SERVICE_ERROR');
    this.service = service;
  }
}

class DatabaseError extends AppError {
  constructor(message = 'Database operation failed', operation = '') {
    super(message, 500, 'DATABASE_ERROR');
    this.operation = operation;
  }
}

class CacheError extends AppError {
  constructor(message = 'Cache operation failed', operation = '') {
    super(message, 500, 'CACHE_ERROR');
    this.operation = operation;
  }
}

// File/Upload Errors
class FileUploadError extends AppError {
  constructor(message = 'File upload failed', reason = '') {
    super(message, 400, 'FILE_UPLOAD_ERROR');
    this.reason = reason;
  }
}

class FileSizeError extends ValidationError {
  constructor(maxSize = 0, actualSize = 0) {
    super(`File size exceeds limit. Maximum: ${maxSize} bytes, Actual: ${actualSize} bytes`);
    this.code = 'FILE_SIZE_ERROR';
    this.maxSize = maxSize;
    this.actualSize = actualSize;
  }
}

class FileTypeError extends ValidationError {
  constructor(allowedTypes = [], actualType = '') {
    super(`File type not allowed. Allowed: ${allowedTypes.join(', ')}, Actual: ${actualType}`);
    this.code = 'FILE_TYPE_ERROR';
    this.allowedTypes = allowedTypes;
    this.actualType = actualType;
  }
}

// Rate Limiting Errors
class RateLimitError extends AppError {
  constructor(message = 'Rate limit exceeded', resetTime = null) {
    super(message, 429, 'RATE_LIMIT_EXCEEDED');
    this.resetTime = resetTime;
  }
}

// Network/Connectivity Errors
class TimeoutError extends AppError {
  constructor(operation = 'Operation', timeout = 0) {
    super(`${operation} timed out after ${timeout}ms`, 408, 'TIMEOUT_ERROR');
    this.operation = operation;
    this.timeout = timeout;
  }
}

class NetworkError extends AppError {
  constructor(message = 'Network error occurred') {
    super(message, 503, 'NETWORK_ERROR');
  }
}

// Configuration Errors
class ConfigurationError extends AppError {
  constructor(setting = 'Configuration', message = 'Invalid configuration') {
    super(`${setting}: ${message}`, 500, 'CONFIGURATION_ERROR');
    this.setting = setting;
  }
}

// Development/Debug Errors
class NotImplementedError extends AppError {
  constructor(feature = 'Feature') {
    super(`${feature} is not yet implemented`, 501, 'NOT_IMPLEMENTED');
    this.feature = feature;
  }
}

class DeprecatedError extends AppError {
  constructor(feature = 'Feature', alternative = '') {
    const message = alternative ?
      `${feature} is deprecated. Use ${alternative} instead.` :
      `${feature} is deprecated and will be removed in a future version.`;
    super(message, 410, 'DEPRECATED');
    this.feature = feature;
    this.alternative = alternative;
  }
}

// Error factory functions for common scenarios
const ErrorFactory = {
  // Authentication errors
  invalidCredentials: () => new AuthenticationError('Invalid email or password'),
  accountDisabled: () => new AuthenticationError('Account has been disabled'),
  emailNotVerified: () => new AuthenticationError('Email address not verified'),

  // Authorization errors
  insufficientPermissions: (required = '') => new AuthorizationError(`Insufficient permissions${required ? `. Required: ${required}` : ''}`),
  resourceNotOwned: () => new AuthorizationError('You can only modify your own resources'),

  // Resource errors
  userNotFound: (id = '') => new NotFoundError('User', id),
  postNotFound: (id = '') => new NotFoundError('Post', id),
  communityNotFound: (id = '') => new NotFoundError('Community', id),

  // Validation errors
  invalidEmail: () => new ValidationError('Invalid email address format'),
  invalidPassword: (requirements = '') => new ValidationError(`Password does not meet requirements${requirements ? `: ${requirements}` : ''}`),
  requiredField: (field = '') => new ValidationError(`Required field missing: ${field}`),

  // Business logic errors
  subscriptionRequired: (feature = '') => new SubscriptionError(`This feature requires an active subscription${feature ? `: ${feature}` : ''}`),
  planLimitExceeded: (feature = '', limit = 0) => new BusinessRuleError(`Plan limit exceeded for ${feature}. Limit: ${limit}`),
  trialExpired: () => new SubscriptionError('Trial period has expired'),

  // Payment errors
  paymentFailed: (reason = '') => new PaymentError(`Payment failed${reason ? `: ${reason}` : ''}`),
  cardDeclined: () => new PaymentError('Payment method was declined'),
  insufficientFunds: () => new PaymentError('Insufficient funds'),

  // External service errors
  ipfsUnavailable: () => new ExternalServiceError('IPFS', 'Service temporarily unavailable'),
  emailServiceDown: () => new ExternalServiceError('Email service', 'Unable to send emails'),
  paymentProviderDown: () => new ExternalServiceError('Payment provider', 'Service temporarily unavailable'),

  // Database errors
  connectionFailed: () => new DatabaseError('Failed to connect to database'),
  queryFailed: (operation = '') => new DatabaseError(`Database query failed: ${operation}`, operation),

  // File errors
  fileTooLarge: (maxSize = 0, actualSize = 0) => new FileSizeError(maxSize, actualSize),
  invalidFileType: (allowed = [], actual = '') => new FileTypeError(allowed, actual),
  uploadFailed: (reason = '') => new FileUploadError(`Upload failed: ${reason}`),

  // Rate limiting
  tooManyRequests: (resetTime = null) => new RateLimitError('Too many requests', resetTime),

  // Network errors
  requestTimeout: (operation = 'Request', timeout = 30000) => new TimeoutError(operation, timeout),
  serviceUnavailable: (service = '') => new NetworkError(`${service} service is currently unavailable`),

  // Configuration errors
  missingConfig: (setting = '') => new ConfigurationError(setting, 'Configuration value is missing'),
  invalidConfig: (setting = '', reason = '') => new ConfigurationError(setting, `Invalid configuration: ${reason}`)
};

module.exports = {
  // Base error class
  AppError,

  // Specific error classes
  AuthenticationError,
  AuthorizationError,
  TokenExpiredError,
  InvalidTokenError,
  NotFoundError,
  ValidationError,
  ConflictError,
  DuplicateError,
  BusinessRuleError,
  SubscriptionError,
  PaymentError,
  LimitExceededError,
  ExternalServiceError,
  DatabaseError,
  CacheError,
  FileUploadError,
  FileSizeError,
  FileTypeError,
  RateLimitError,
  TimeoutError,
  NetworkError,
  ConfigurationError,
  NotImplementedError,
  DeprecatedError,

  // Error factory for common scenarios
  ErrorFactory
};
