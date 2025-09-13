const { ValidationError } = require('../utils/errors');

/**
 * Input validation middleware
 * Provides common validation functions for request data
 */

/**
 * Validate request body against a schema
 * @param {Object} schema - Validation schema with field definitions
 * @param {string} schemaType - Type of validation ('create', 'update', etc.)
 */
const validateBody = (schema, schemaType = 'create') => {
  return (req, res, next) => {
    try {
      const errors = [];

      for (const [field, rules] of Object.entries(schema)) {
        const value = req.body[field];
        const fieldErrors = validateField(field, value, rules, schemaType);

        if (fieldErrors.length > 0) {
          errors.push(...fieldErrors);
        }
      }

      if (errors.length > 0) {
        throw new ValidationError(`Validation failed: ${errors.join(', ')}`);
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

/**
 * Validate query parameters
 * @param {Object} schema - Validation schema for query parameters
 */
const validateQuery = (schema) => {
  return (req, res, next) => {
    try {
      const errors = [];

      for (const [field, rules] of Object.entries(schema)) {
        const value = req.query[field];
        const fieldErrors = validateField(field, value, rules, 'query');

        if (fieldErrors.length > 0) {
          errors.push(...fieldErrors);
        }
      }

      if (errors.length > 0) {
        throw new ValidationError(`Query validation failed: ${errors.join(', ')}`);
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

/**
 * Validate route parameters
 * @param {Object} schema - Validation schema for route parameters
 */
const validateParams = (schema) => {
  return (req, res, next) => {
    try {
      const errors = [];

      for (const [field, rules] of Object.entries(schema)) {
        const value = req.params[field];
        const fieldErrors = validateField(field, value, rules, 'params');

        if (fieldErrors.length > 0) {
          errors.push(...fieldErrors);
        }
      }

      if (errors.length > 0) {
        throw new ValidationError(`Parameter validation failed: ${errors.join(', ')}`);
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

/**
 * Validate a single field against rules
 * @param {string} fieldName - Name of the field being validated
 * @param {*} value - Value to validate
 * @param {Object} rules - Validation rules
 * @param {string} context - Validation context ('create', 'update', 'query', 'params')
 */
function validateField(fieldName, value, rules, context) {
  const errors = [];

  // Check required
  if (rules.required && (value === undefined || value === null || value === '')) {
    if (!(context === 'update' && rules.optionalOnUpdate)) {
      errors.push(`${fieldName} is required`);
      return errors; // Don't continue validating if required field is missing
    }
  }

  // Skip further validation if value is empty and not required
  if (value === undefined || value === null || value === '') {
    return errors;
  }

  // Type validation
  if (rules.type) {
    const typeError = validateType(fieldName, value, rules.type);
    if (typeError) errors.push(typeError);
  }

  // String validations
  if (rules.minLength && typeof value === 'string' && value.length < rules.minLength) {
    errors.push(`${fieldName} must be at least ${rules.minLength} characters long`);
  }

  if (rules.maxLength && typeof value === 'string' && value.length > rules.maxLength) {
    errors.push(`${fieldName} must be no more than ${rules.maxLength} characters long`);
  }

  if (rules.pattern && typeof value === 'string' && !rules.pattern.test(value)) {
    errors.push(`${fieldName} format is invalid`);
  }

  // Number validations
  if (rules.min !== undefined && typeof value === 'number' && value < rules.min) {
    errors.push(`${fieldName} must be at least ${rules.min}`);
  }

  if (rules.max !== undefined && typeof value === 'number' && value > rules.max) {
    errors.push(`${fieldName} must be no more than ${rules.max}`);
  }

  // Array validations
  if (rules.minItems && Array.isArray(value) && value.length < rules.minItems) {
    errors.push(`${fieldName} must have at least ${rules.minItems} items`);
  }

  if (rules.maxItems && Array.isArray(value) && value.length > rules.maxItems) {
    errors.push(`${fieldName} must have no more than ${rules.maxItems} items`);
  }

  // Enum validation
  if (rules.enum && !rules.enum.includes(value)) {
    errors.push(`${fieldName} must be one of: ${rules.enum.join(', ')}`);
  }

  // Custom validation function
  if (rules.custom && typeof rules.custom === 'function') {
    try {
      const customResult = rules.custom(value, req);
      if (customResult !== true) {
        errors.push(customResult || `${fieldName} failed custom validation`);
      }
    } catch (error) {
      errors.push(`${fieldName} validation error: ${error.message}`);
    }
  }

  return errors;
}

/**
 * Validate value type
 * @param {string} fieldName - Field name for error messages
 * @param {*} value - Value to validate
 * @param {string} expectedType - Expected type
 */
function validateType(fieldName, value, expectedType) {
  switch (expectedType) {
    case 'string':
      if (typeof value !== 'string') {
        return `${fieldName} must be a string`;
      }
      break;

    case 'number':
      if (typeof value !== 'number' || isNaN(value)) {
        return `${fieldName} must be a number`;
      }
      break;

    case 'integer':
      if (!Number.isInteger(value)) {
        return `${fieldName} must be an integer`;
      }
      break;

    case 'boolean':
      if (typeof value !== 'boolean') {
        return `${fieldName} must be a boolean`;
      }
      break;

    case 'array':
      if (!Array.isArray(value)) {
        return `${fieldName} must be an array`;
      }
      break;

    case 'object':
      if (typeof value !== 'object' || Array.isArray(value) || value === null) {
        return `${fieldName} must be an object`;
      }
      break;

    case 'email':
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (typeof value !== 'string' || !emailRegex.test(value)) {
        return `${fieldName} must be a valid email address`;
      }
      break;

    case 'uuid':
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (typeof value !== 'string' || !uuidRegex.test(value)) {
        return `${fieldName} must be a valid UUID`;
      }
      break;

    case 'date':
      const date = new Date(value);
      if (isNaN(date.getTime())) {
        return `${fieldName} must be a valid date`;
      }
      break;

    default:
      return `${fieldName} has invalid type requirement`;
  }

  return null;
}

/**
 * Sanitize request data
 * @param {Object} sanitizationRules - Rules for sanitizing fields
 */
const sanitizeBody = (sanitizationRules) => {
  return (req, res, next) => {
    try {
      for (const [field, rules] of Object.entries(sanitizationRules)) {
        if (req.body[field] !== undefined) {
          req.body[field] = sanitizeValue(req.body[field], rules);
        }
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

/**
 * Sanitize a value according to rules
 * @param {*} value - Value to sanitize
 * @param {Object} rules - Sanitization rules
 */
function sanitizeValue(value, rules) {
  if (value === null || value === undefined) {
    return value;
  }

  let sanitized = value;

  // Trim strings
  if (rules.trim && typeof sanitized === 'string') {
    sanitized = sanitized.trim();
  }

  // Convert to lowercase
  if (rules.lowercase && typeof sanitized === 'string') {
    sanitized = sanitized.toLowerCase();
  }

  // Convert to uppercase
  if (rules.uppercase && typeof sanitized === 'string') {
    sanitized = sanitized.toUpperCase();
  }

  // Remove HTML tags
  if (rules.stripHtml && typeof sanitized === 'string') {
    sanitized = sanitized.replace(/<[^>]*>/g, '');
  }

  // Escape special characters
  if (rules.escape && typeof sanitized === 'string') {
    sanitized = sanitized
      .replace(/&/g, '&')
      .replace(/</g, '<')
      .replace(/>/g, '>')
      .replace(/"/g, '"')
      .replace(/'/g, '&#x27;');
  }

  return sanitized;
}

/**
 * Common validation schemas
 */
const commonSchemas = {
  userId: {
    type: 'string',
    required: true,
    minLength: 1
  },

  email: {
    type: 'email',
    required: true,
    maxLength: 255
  },

  password: {
    type: 'string',
    required: true,
    minLength: 8,
    maxLength: 128
  },

  username: {
    type: 'string',
    required: true,
    minLength: 3,
    maxLength: 50,
    pattern: /^[a-zA-Z0-9_-]+$/
  },

  pagination: {
    limit: {
      type: 'integer',
      min: 1,
      max: 100,
      custom: (value) => {
        // Default to 50 if not provided
        return value !== undefined ? true : (req.query.limit = 50);
      }
    },
    offset: {
      type: 'integer',
      min: 0,
      custom: (value) => {
        // Default to 0 if not provided
        return value !== undefined ? true : (req.query.offset = 0);
      }
    }
  }
};

module.exports = {
  validateBody,
  validateQuery,
  validateParams,
  sanitizeBody,
  commonSchemas
};
