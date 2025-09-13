/**
 * Validation Utilities
 * Provides comprehensive validation functions for various data types
 */

/**
 * Email validation
 * @param {string} email - Email to validate
 * @returns {boolean} True if valid email
 */
function isValidEmail(email) {
  if (!email || typeof email !== 'string') return false;

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email.trim());
}

/**
 * URL validation
 * @param {string} url - URL to validate
 * @param {boolean} requireProtocol - Whether to require protocol (default: true)
 * @returns {boolean} True if valid URL
 */
function isValidUrl(url, requireProtocol = true) {
  if (!url || typeof url !== 'string') return false;

  try {
    const urlObj = new URL(url);
    return requireProtocol ? urlObj.protocol === 'http:' || urlObj.protocol === 'https:' : true;
  } catch {
    return false;
  }
}

/**
 * Phone number validation (basic)
 * @param {string} phone - Phone number to validate
 * @returns {boolean} True if valid phone number
 */
function isValidPhone(phone) {
  if (!phone || typeof phone !== 'string') return false;

  // Remove all non-digit characters
  const digitsOnly = phone.replace(/\D/g, '');

  // Check if it has 10-15 digits (international format)
  return digitsOnly.length >= 10 && digitsOnly.length <= 15;
}

/**
 * Credit card number validation (Luhn algorithm)
 * @param {string} cardNumber - Credit card number to validate
 * @returns {boolean} True if valid credit card number
 */
function isValidCreditCard(cardNumber) {
  if (!cardNumber || typeof cardNumber !== 'string') return false;

  // Remove spaces and dashes
  const cleanNumber = cardNumber.replace(/[\s-]/g, '');

  // Check if all digits
  if (!/^\d+$/.test(cleanNumber)) return false;

  // Check length (13-19 digits for most cards)
  if (cleanNumber.length < 13 || cleanNumber.length > 19) return false;

  // Luhn algorithm
  let sum = 0;
  let shouldDouble = false;

  for (let i = cleanNumber.length - 1; i >= 0; i--) {
    let digit = parseInt(cleanNumber.charAt(i));

    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }

    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}

/**
 * Password strength validation
 * @param {string} password - Password to validate
 * @param {Object} options - Validation options
 * @returns {Object} Validation result with score and requirements
 */
function validatePasswordStrength(password, options = {}) {
  if (!password || typeof password !== 'string') {
    return { isValid: false, score: 0, requirements: [] };
  }

  const {
    minLength = 8,
    requireUppercase = true,
    requireLowercase = true,
    requireNumbers = true,
    requireSpecialChars = false
  } = options;

  let score = 0;
  const requirements = [];

  // Length check
  if (password.length >= minLength) {
    score += 25;
  } else {
    requirements.push(`At least ${minLength} characters`);
  }

  // Uppercase check
  if (requireUppercase) {
    if (/[A-Z]/.test(password)) {
      score += 25;
    } else {
      requirements.push('At least one uppercase letter');
    }
  }

  // Lowercase check
  if (requireLowercase) {
    if (/[a-z]/.test(password)) {
      score += 25;
    } else {
      requirements.push('At least one lowercase letter');
    }
  }

  // Numbers check
  if (requireNumbers) {
    if (/\d/.test(password)) {
      score += 25;
    } else {
      requirements.push('At least one number');
    }
  }

  // Special characters check
  if (requireSpecialChars) {
    if (/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
      score += 25;
    } else {
      requirements.push('At least one special character');
    }
  }

  // Bonus points for longer passwords
  if (password.length >= 12) score += 10;
  if (password.length >= 16) score += 10;

  return {
    isValid: requirements.length === 0,
    score: Math.min(100, score),
    requirements
  };
}

/**
 * Username validation
 * @param {string} username - Username to validate
 * @param {Object} options - Validation options
 * @returns {boolean} True if valid username
 */
function isValidUsername(username, options = {}) {
  if (!username || typeof username !== 'string') return false;

  const {
    minLength = 3,
    maxLength = 50,
    allowNumbers = true,
    allowUnderscore = true,
    allowHyphen = true,
    allowDot = false
  } = options;

  // Length check
  if (username.length < minLength || username.length > maxLength) return false;

  // Character validation
  let pattern = 'a-zA-Z';
  if (allowNumbers) pattern += '0-9';
  if (allowUnderscore) pattern += '_';
  if (allowHyphen) pattern += '-';
  if (allowDot) pattern += '\\.';

  const regex = new RegExp(`^[${pattern}]+$`);
  return regex.test(username);
}

/**
 * Postal code validation (basic)
 * @param {string} postalCode - Postal code to validate
 * @param {string} country - Country code (default: 'US')
 * @returns {boolean} True if valid postal code
 */
function isValidPostalCode(postalCode, country = 'US') {
  if (!postalCode || typeof postalCode !== 'string') return false;

  const patterns = {
    US: /^\d{5}(-\d{4})?$/,
    CA: /^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/,
    UK: /^[A-Za-z]{1,2}\d[A-Za-z\d]?\s?\d[A-Za-z]{2}$/,
    DE: /^\d{5}$/,
    FR: /^\d{5}$/,
    AU: /^\d{4}$/
  };

  const pattern = patterns[country.toUpperCase()];
  return pattern ? pattern.test(postalCode.trim()) : true; // Default to valid if country not supported
}

/**
 * Date validation
 * @param {string|Date} date - Date to validate
 * @param {string} format - Expected format (optional)
 * @returns {boolean} True if valid date
 */
function isValidDate(date, format = null) {
  if (!date) return false;

  if (date instanceof Date) {
    return !isNaN(date.getTime());
  }

  if (typeof date === 'string') {
    const parsedDate = new Date(date);
    return !isNaN(parsedDate.getTime());
  }

  return false;
}

/**
 * Age validation
 * @param {string|Date} birthDate - Birth date
 * @param {number} minAge - Minimum age (default: 13)
 * @param {number} maxAge - Maximum age (default: 150)
 * @returns {boolean} True if age is within valid range
 */
function isValidAge(birthDate, minAge = 13, maxAge = 150) {
  if (!isValidDate(birthDate)) return false;

  const birth = new Date(birthDate);
  const today = new Date();

  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();

  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age--;
  }

  return age >= minAge && age <= maxAge;
}

/**
 * File extension validation
 * @param {string} filename - Filename to validate
 * @param {string[]} allowedExtensions - Array of allowed extensions
 * @returns {boolean} True if valid extension
 */
function isValidFileExtension(filename, allowedExtensions) {
  if (!filename || !allowedExtensions || !Array.isArray(allowedExtensions)) return false;

  const extension = filename.split('.').pop()?.toLowerCase();
  return extension && allowedExtensions.includes(extension);
}

/**
 * File size validation
 * @param {number} size - File size in bytes
 * @param {number} maxSize - Maximum size in bytes
 * @returns {boolean} True if size is within limit
 */
function isValidFileSize(size, maxSize) {
  if (typeof size !== 'number' || typeof maxSize !== 'number') return false;
  return size > 0 && size <= maxSize;
}

/**
 * JSON validation
 * @param {string} jsonString - JSON string to validate
 * @returns {boolean} True if valid JSON
 */
function isValidJSON(jsonString) {
  if (!jsonString || typeof jsonString !== 'string') return false;

  try {
    JSON.parse(jsonString);
    return true;
  } catch {
    return false;
  }
}

/**
 * UUID validation
 * @param {string} uuid - UUID to validate
 * @returns {boolean} True if valid UUID
 */
function isValidUUID(uuid) {
  if (!uuid || typeof uuid !== 'string') return false;

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(uuid);
}

/**
 * IP address validation
 * @param {string} ip - IP address to validate
 * @param {string} version - IP version ('ipv4' or 'ipv6', default: 'ipv4')
 * @returns {boolean} True if valid IP address
 */
function isValidIP(ip, version = 'ipv4') {
  if (!ip || typeof ip !== 'string') return false;

  if (version === 'ipv4') {
    const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}$/;
    if (!ipv4Regex.test(ip)) return false;

    return ip.split('.').every(part => {
      const num = parseInt(part);
      return num >= 0 && num <= 255;
    });
  } else if (version === 'ipv6') {
    const ipv6Regex = /^([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$/;
    return ipv6Regex.test(ip);
  }

  return false;
}

/**
 * Domain name validation
 * @param {string} domain - Domain name to validate
 * @returns {boolean} True if valid domain
 */
function isValidDomain(domain) {
  if (!domain || typeof domain !== 'string') return false;

  const domainRegex = /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
  return domainRegex.test(domain) && domain.length <= 253;
}

/**
 * Currency code validation (ISO 4217)
 * @param {string} currency - Currency code to validate
 * @returns {boolean} True if valid currency code
 */
function isValidCurrency(currency) {
  if (!currency || typeof currency !== 'string') return false;

  const validCurrencies = [
    'USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY', 'SEK', 'NZD',
    'MXN', 'SGD', 'HKD', 'NOK', 'KRW', 'TRY', 'RUB', 'INR', 'BRL', 'ZAR'
  ];

  return validCurrencies.includes(currency.toUpperCase());
}

/**
 * Language code validation (ISO 639-1)
 * @param {string} language - Language code to validate
 * @returns {boolean} True if valid language code
 */
function isValidLanguage(language) {
  if (!language || typeof language !== 'string') return false;

  const validLanguages = [
    'en', 'es', 'fr', 'de', 'it', 'pt', 'ru', 'ja', 'ko', 'zh',
    'ar', 'hi', 'bn', 'pa', 'jv', 'te', 'mr', 'ta', 'vi', 'ur'
  ];

  return validLanguages.includes(language.toLowerCase());
}

/**
 * Country code validation (ISO 3166-1 alpha-2)
 * @param {string} country - Country code to validate
 * @returns {boolean} True if valid country code
 */
function isValidCountry(country) {
  if (!country || typeof country !== 'string') return false;

  const validCountries = [
    'US', 'CA', 'GB', 'DE', 'FR', 'IT', 'ES', 'AU', 'JP', 'CN',
    'IN', 'BR', 'MX', 'KR', 'RU', 'NL', 'BE', 'CH', 'AT', 'SE'
  ];

  return validCountries.includes(country.toUpperCase());
}

/**
 * Timezone validation
 * @param {string} timezone - Timezone to validate
 * @returns {boolean} True if valid timezone
 */
function isValidTimezone(timezone) {
  if (!timezone || typeof timezone !== 'string') return false;

  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Color code validation (hex, rgb, hsl)
 * @param {string} color - Color code to validate
 * @returns {boolean} True if valid color code
 */
function isValidColor(color) {
  if (!color || typeof color !== 'string') return false;

  // Hex color
  if (/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/.test(color)) return true;

  // RGB color
  if (/^rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)$/.test(color)) return true;

  // RGBA color
  if (/^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*[\d.]+\s*\)$/.test(color)) return true;

  // HSL color
  if (/^hsl\(\s*\d+\s*,\s*\d+%\s*,\s*\d+%\s*\)$/.test(color)) return true;

  // HSLA color
  if (/^hsla\(\s*\d+\s*,\s*\d+%\s*,\s*\d+%\s*,\s*[\d.]+\s*\)$/.test(color)) return true;

  return false;
}

/**
 * Base64 string validation
 * @param {string} base64 - Base64 string to validate
 * @returns {boolean} True if valid base64
 */
function isValidBase64(base64) {
  if (!base64 || typeof base64 !== 'string') return false;

  try {
    return btoa(atob(base64)) === base64;
  } catch {
    return false;
  }
}

/**
 * Alphanumeric validation
 * @param {string} str - String to validate
 * @param {boolean} allowSpaces - Whether to allow spaces (default: false)
 * @returns {boolean} True if alphanumeric
 */
function isAlphanumeric(str, allowSpaces = false) {
  if (!str || typeof str !== 'string') return false;

  const pattern = allowSpaces ? /^[a-zA-Z0-9\s]+$/ : /^[a-zA-Z0-9]+$/;
  return pattern.test(str);
}

/**
 * Numeric string validation
 * @param {string} str - String to validate
 * @param {boolean} allowDecimal - Whether to allow decimal point (default: true)
 * @param {boolean} allowNegative - Whether to allow negative numbers (default: true)
 * @returns {boolean} True if numeric string
 */
function isNumericString(str, allowDecimal = true, allowNegative = true) {
  if (!str || typeof str !== 'string') return false;

  let pattern = allowNegative ? '^-?' : '^';
  pattern += allowDecimal ? '\\d*\\.?\\d+' : '\\d+';
  pattern += '$';

  const regex = new RegExp(pattern);
  return regex.test(str);
}

/**
 * Strong password requirements check
 * @param {string} password - Password to check
 * @returns {Object} Requirements check result
 */
function checkPasswordRequirements(password) {
  if (!password || typeof password !== 'string') {
    return { valid: false, requirements: [] };
  }

  const requirements = [
    { test: password.length >= 8, message: 'At least 8 characters' },
    { test: /[A-Z]/.test(password), message: 'At least one uppercase letter' },
    { test: /[a-z]/.test(password), message: 'At least one lowercase letter' },
    { test: /\d/.test(password), message: 'At least one number' },
    { test: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password), message: 'At least one special character' }
  ];

  const failedRequirements = requirements
    .filter(req => !req.test)
    .map(req => req.message);

  return {
    valid: failedRequirements.length === 0,
    requirements: failedRequirements
  };
}

module.exports = {
  isValidEmail,
  isValidUrl,
  isValidPhone,
  isValidCreditCard,
  validatePasswordStrength,
  isValidUsername,
  isValidPostalCode,
  isValidDate,
  isValidAge,
  isValidFileExtension,
  isValidFileSize,
  isValidJSON,
  isValidUUID,
  isValidIP,
  isValidDomain,
  isValidCurrency,
  isValidLanguage,
  isValidCountry,
  isValidTimezone,
  isValidColor,
  isValidBase64,
  isAlphanumeric,
  isNumericString,
  checkPasswordRequirements
};
