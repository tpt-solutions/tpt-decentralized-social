/**
 * String Manipulation Utilities
 * Provides comprehensive string processing and manipulation functions
 */

/**
 * Capitalize first letter of a string
 * @param {string} str - String to capitalize
 * @returns {string} Capitalized string
 */
function capitalize(str) {
  if (!str || typeof str !== 'string') return str;
  return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
}

/**
 * Capitalize first letter of each word
 * @param {string} str - String to title case
 * @returns {string} Title cased string
 */
function titleCase(str) {
  if (!str || typeof str !== 'string') return str;
  return str.split(' ')
    .map(word => capitalize(word))
    .join(' ');
}

/**
 * Split a string into words on separators and camelCase/acronym boundaries
 * e.g. "XMLHttpRequest" -> ["XML", "Http", "Request"], "the_quick-fox" -> ["the", "quick", "fox"]
 * @param {string} str - String to split
 * @returns {string[]} Words
 */
function splitWords(str) {
  return str
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
}

/**
 * Convert string to camelCase
 * @param {string} str - String to convert
 * @returns {string} CamelCase string
 */
function camelCase(str) {
  if (!str || typeof str !== 'string') return str;

  return splitWords(str)
    .map((word, i) => (i === 0 ? word.toLowerCase() : capitalize(word)))
    .join('');
}

/**
 * Convert string to PascalCase
 * @param {string} str - String to convert
 * @returns {string} PascalCase string
 */
function pascalCase(str) {
  if (!str || typeof str !== 'string') return str;

  return splitWords(str).map(word => capitalize(word)).join('');
}

/**
 * Convert string to snake_case
 * @param {string} str - String to convert
 * @returns {string} snake_case string
 */
function snakeCase(str) {
  if (!str || typeof str !== 'string') return str;

  return splitWords(str).map(word => word.toLowerCase()).join('_');
}

/**
 * Convert string to kebab-case
 * @param {string} str - String to convert
 * @returns {string} kebab-case string
 */
function kebabCase(str) {
  if (!str || typeof str !== 'string') return str;

  return splitWords(str).map(word => word.toLowerCase()).join('-');
}

/**
 * Convert string to CONSTANT_CASE
 * @param {string} str - String to convert
 * @returns {string} CONSTANT_CASE string
 */
function constantCase(str) {
  if (!str || typeof str !== 'string') return str;

  return splitWords(str).map(word => word.toUpperCase()).join('_');
}

/**
 * Slugify a string (for URLs)
 * @param {string} str - String to slugify
 * @param {string} separator - Separator character (default: '-')
 * @returns {string} Slugified string
 */
function slugify(str, separator = '-') {
  if (!str || typeof str !== 'string') return str;

  return str
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, ' ') // Replace special characters with spaces so words stay separated
    .replace(/[\s_-]+/g, separator) // Replace spaces, underscores with separator
    .replace(new RegExp(`${separator}$`), '') // Remove trailing separator
    .replace(new RegExp(`^${separator}`), ''); // Remove leading separator
}

/**
 * Truncate string to specified length
 * @param {string} str - String to truncate
 * @param {number} length - Maximum length
 * @param {string} suffix - Suffix to add if truncated (default: '...')
 * @returns {string} Truncated string
 */
function truncate(str, length, suffix = '...') {
  if (!str || typeof str !== 'string' || str.length <= length) return str;

  return str.slice(0, length - suffix.length) + suffix;
}

/**
 * Extract words from string
 * @param {string} str - String to extract words from
 * @returns {string[]} Array of words
 */
function extractWords(str) {
  if (!str || typeof str !== 'string') return [];

  return str
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ') // Replace punctuation with spaces
    .split(/\s+/)
    .filter(word => word.length > 0);
}

/**
 * Count words in string
 * @param {string} str - String to count words in
 * @returns {number} Word count
 */
function wordCount(str) {
  return extractWords(str).length;
}

/**
 * Get reading time estimate
 * @param {string} str - Text to estimate reading time for
 * @param {number} wordsPerMinute - Reading speed (default: 200)
 * @returns {number} Estimated reading time in minutes
 */
function readingTime(str, wordsPerMinute = 200) {
  const words = wordCount(str);
  return Math.ceil(words / wordsPerMinute);
}

/**
 * Remove HTML tags from string
 * @param {string} str - String with HTML
 * @param {string[]} allowedTags - Array of allowed tags (optional)
 * @returns {string} String without HTML tags
 */
function stripHtml(str, allowedTags = []) {
  if (!str || typeof str !== 'string') return str;

  if (allowedTags.length === 0) {
    // Remove all HTML tags
    return str.replace(/<[^>]*>/g, '');
  }

  // Remove only disallowed tags
  let result = str;
  const allTagsRegex = /<\/?[^>]+>/gi;
  const matches = str.match(allTagsRegex) || [];

  for (const tag of matches) {
    const tagName = tag.match(/<\/?(\w+)/)?.[1];
    if (tagName && !allowedTags.includes(tagName.toLowerCase())) {
      result = result.replace(new RegExp(tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '');
    }
  }

  return result;
}

/**
 * Escape HTML entities
 * @param {string} str - String to escape
 * @returns {string} Escaped string
 */
function escapeHtml(str) {
  if (!str || typeof str !== 'string') return str;

  const htmlEntities = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#x27;',
    '/': '&#x2F;'
  };

  return str.replace(/[&<>"'/]/g, char => htmlEntities[char]);
}

/**
 * Unescape HTML entities
 * @param {string} str - String to unescape
 * @returns {string} Unescaped string
 */
function unescapeHtml(str) {
  if (!str || typeof str !== 'string') return str;

  const htmlEntities = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#x27;': "'",
    '&#x2F;': '/',
    '&#39;': "'",
    '&apos;': "'"
  };

  return str.replace(/&(?:amp|lt|gt|quot|#x27|#x2F|#39|apos);/g, entity => htmlEntities[entity]);
}

/**
 * Generate random string
 * @param {number} length - Length of string
 * @param {string} charset - Character set to use
 * @returns {string} Random string
 */
function randomString(length = 8, charset = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') {
  let result = '';
  for (let i = 0; i < length; i++) {
    result += charset.charAt(Math.floor(Math.random() * charset.length));
  }
  return result;
}

/**
 * Generate UUID v4
 * @returns {string} UUID v4 string
 */
function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

/**
 * Check if string is palindrome
 * @param {string} str - String to check
 * @param {boolean} ignoreCase - Ignore case sensitivity (default: true)
 * @param {boolean} ignoreSpaces - Ignore spaces (default: true)
 * @returns {boolean} True if palindrome
 */
function isPalindrome(str, ignoreCase = true, ignoreSpaces = true) {
  if (!str || typeof str !== 'string') return false;

  let cleanStr = str;

  if (ignoreSpaces) {
    cleanStr = cleanStr.replace(/\s/g, '');
  }

  if (ignoreCase) {
    cleanStr = cleanStr.toLowerCase();
  }

  return cleanStr === cleanStr.split('').reverse().join('');
}

/**
 * Find longest common substring
 * @param {string} str1 - First string
 * @param {string} str2 - Second string
 * @returns {string} Longest common substring
 */
function longestCommonSubstring(str1, str2) {
  if (!str1 || !str2 || typeof str1 !== 'string' || typeof str2 !== 'string') {
    return '';
  }

  const matrix = Array(str1.length + 1).fill(null).map(() => Array(str2.length + 1).fill(0));
  let maxLength = 0;
  let endIndex = 0;

  for (let i = 1; i <= str1.length; i++) {
    for (let j = 1; j <= str2.length; j++) {
      if (str1[i - 1] === str2[j - 1]) {
        matrix[i][j] = matrix[i - 1][j - 1] + 1;
        if (matrix[i][j] > maxLength) {
          maxLength = matrix[i][j];
          endIndex = i;
        }
      }
    }
  }

  return str1.substring(endIndex - maxLength, endIndex);
}

/**
 * Calculate Levenshtein distance between two strings
 * @param {string} str1 - First string
 * @param {string} str2 - Second string
 * @returns {number} Levenshtein distance
 */
function levenshteinDistance(str1, str2) {
  if (!str1 || !str2) return Math.max(str1?.length || 0, str2?.length || 0);

  const matrix = Array(str1.length + 1).fill(null).map(() => Array(str2.length + 1).fill(0));

  for (let i = 0; i <= str1.length; i++) matrix[i][0] = i;
  for (let j = 0; j <= str2.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= str1.length; i++) {
    for (let j = 1; j <= str2.length; j++) {
      const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,      // deletion
        matrix[i][j - 1] + 1,      // insertion
        matrix[i - 1][j - 1] + cost // substitution
      );
    }
  }

  return matrix[str1.length][str2.length];
}

/**
 * Calculate similarity between two strings (0-1)
 * @param {string} str1 - First string
 * @param {string} str2 - Second string
 * @returns {number} Similarity score (0-1)
 */
function stringSimilarity(str1, str2) {
  if (str1 === str2) return 1;
  if (!str1 || !str2) return 0;

  const maxLength = Math.max(str1.length, str2.length);
  if (maxLength === 0) return 1;

  const distance = levenshteinDistance(str1, str2);
  return (maxLength - distance) / maxLength;
}

/**
 * Mask sensitive information in string
 * @param {string} str - String to mask
 * @param {number} visibleStart - Number of characters to show at start
 * @param {number} visibleEnd - Number of characters to show at end
 * @param {string} maskChar - Character to use for masking
 * @returns {string} Masked string
 */
function maskString(str, visibleStart = 4, visibleEnd = 4, maskChar = '*') {
  if (!str || typeof str !== 'string' || str.length <= visibleStart + visibleEnd) {
    return str;
  }

  const start = str.substring(0, visibleStart);
  const end = str.substring(str.length - visibleEnd);
  const maskLength = str.length - visibleStart - visibleEnd;
  const mask = maskChar.repeat(maskLength);

  return start + mask + end;
}

/**
 * Format number with commas
 * @param {number} num - Number to format
 * @param {string} locale - Locale for formatting (default: 'en-US')
 * @returns {string} Formatted number string
 */
function formatNumber(num, locale = 'en-US') {
  if (typeof num !== 'number' || isNaN(num)) return '0';

  return new Intl.NumberFormat(locale).format(num);
}

/**
 * Format file size in human readable format
 * @param {number} bytes - Size in bytes
 * @param {boolean} si - Use SI units (1000) or binary (1024)
 * @returns {string} Formatted size string
 */
function formatFileSize(bytes, si = false) {
  if (!bytes || typeof bytes !== 'number') return '0 B';

  const units = si
    ? ['B', 'kB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB']
    : ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB', 'ZiB', 'YiB'];

  const base = si ? 1000 : 1024;
  const exponent = Math.floor(Math.log(bytes) / Math.log(base));

  const value = bytes / Math.pow(base, exponent);
  const unit = units[exponent];

  return `${value.toFixed(exponent === 0 ? 0 : 1)} ${unit}`;
}

/**
 * Parse query string into object
 * @param {string} queryString - Query string to parse
 * @returns {Object} Parsed query parameters
 */
function parseQueryString(queryString) {
  if (!queryString || typeof queryString !== 'string') return {};

  const params = {};
  const queries = queryString.replace(/^\?/, '').split('&');

  for (const query of queries) {
    const [key, value] = query.split('=');
    if (key) {
      params[decodeURIComponent(key)] = value ? decodeURIComponent(value) : '';
    }
  }

  return params;
}

/**
 * Build query string from object
 * @param {Object} params - Parameters object
 * @returns {string} Query string
 */
function buildQueryString(params) {
  if (!params || typeof params !== 'object') return '';

  const queries = [];

  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined) {
      queries.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
    }
  }

  return queries.length > 0 ? '?' + queries.join('&') : '';
}

/**
 * Template string replacement
 * @param {string} template - Template string with {{variable}} placeholders
 * @param {Object} variables - Variables to replace
 * @returns {string} Processed template
 */
function template(template, variables = {}) {
  if (!template || typeof template !== 'string') return template;

  return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    return variables[key] !== undefined ? String(variables[key]) : match;
  });
}

module.exports = {
  capitalize,
  titleCase,
  camelCase,
  pascalCase,
  snakeCase,
  kebabCase,
  constantCase,
  slugify,
  truncate,
  extractWords,
  wordCount,
  readingTime,
  stripHtml,
  escapeHtml,
  unescapeHtml,
  randomString,
  generateUUID,
  isPalindrome,
  longestCommonSubstring,
  levenshteinDistance,
  stringSimilarity,
  maskString,
  formatNumber,
  formatFileSize,
  parseQueryString,
  buildQueryString,
  template
};
