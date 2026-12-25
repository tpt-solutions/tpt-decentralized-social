/**
 * Date and Time Utilities
 * Provides comprehensive date/time manipulation and formatting functions
 */

/**
 * Date format constants
 */
const DATE_FORMATS = {
  ISO: 'YYYY-MM-DDTHH:mm:ss.sssZ',
  ISO_DATE: 'YYYY-MM-DD',
  ISO_TIME: 'HH:mm:ss',
  US: 'MM/DD/YYYY',
  EU: 'DD/MM/YYYY',
  HUMAN: 'MMM DD, YYYY',
  HUMAN_FULL: 'dddd, MMMM DD, YYYY',
  TIME_12: 'hh:mm A',
  TIME_24: 'HH:mm:ss',
  DATETIME_US: 'MM/DD/YYYY hh:mm A',
  DATETIME_EU: 'DD/MM/YYYY HH:mm',
  RELATIVE: 'relative'
};

/**
 * Time zone constants
 */
const TIME_ZONES = {
  UTC: 'UTC',
  EST: 'America/New_York',
  CST: 'America/Chicago',
  MST: 'America/Denver',
  PST: 'America/Los_Angeles',
  GMT: 'Europe/London',
  CET: 'Europe/Paris',
  JST: 'Asia/Tokyo',
  IST: 'Asia/Kolkata',
  AEST: 'Australia/Sydney'
};

/**
 * Parse date from various formats
 * @param {string|Date|number} dateInput - Date to parse
 * @param {string} timezone - Timezone for parsing (default: UTC)
 * @returns {Date} Parsed Date object
 */
function parseDate(dateInput, timezone = 'UTC') {
  if (!dateInput) return null;

  let date;

  if (dateInput instanceof Date) {
    date = dateInput;
  } else if (typeof dateInput === 'number') {
    date = new Date(dateInput);
  } else if (typeof dateInput === 'string') {
    // Handle ISO strings
    if (dateInput.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)) {
      date = new Date(dateInput);
    }
    // Handle date-only strings
    else if (dateInput.match(/^\d{4}-\d{2}-\d{2}$/)) {
      date = new Date(dateInput + 'T00:00:00.000Z');
    }
    // Handle common formats
    else {
      date = new Date(dateInput);
    }
  } else {
    return null;
  }

  // Validate date
  if (isNaN(date.getTime())) {
    return null;
  }

  return date;
}

/**
 * Format date to specified format
 * @param {Date|string|number} date - Date to format
 * @param {string} format - Format string (default: ISO)
 * @param {string} timezone - Timezone for formatting (default: UTC)
 * @returns {string} Formatted date string
 */
function formatDate(date, format = 'ISO', timezone = 'UTC') {
  const d = parseDate(date);
  if (!d) return null;

  switch (format) {
    case 'ISO':
      return d.toISOString();
    case 'ISO_DATE':
      return d.toISOString().split('T')[0];
    case 'ISO_TIME':
      return d.toISOString().split('T')[1].split('.')[0];
    case 'US':
      return `${padZero(d.getMonth() + 1)}/${padZero(d.getDate())}/${d.getFullYear()}`;
    case 'EU':
      return `${padZero(d.getDate())}/${padZero(d.getMonth() + 1)}/${d.getFullYear()}`;
    case 'HUMAN':
      return `${getMonthName(d.getMonth())} ${padZero(d.getDate())}, ${d.getFullYear()}`;
    case 'HUMAN_FULL':
      return `${getDayName(d.getDay())}, ${getMonthName(d.getMonth())} ${padZero(d.getDate())}, ${d.getFullYear()}`;
    case 'TIME_12':
      return formatTime12(d);
    case 'TIME_24':
      return `${padZero(d.getHours())}:${padZero(d.getMinutes())}:${padZero(d.getSeconds())}`;
    case 'DATETIME_US':
      return `${formatDate(d, 'US')} ${formatTime12(d)}`;
    case 'DATETIME_EU':
      return `${formatDate(d, 'EU')} ${d.getHours()}:${padZero(d.getMinutes())}`;
    case 'RELATIVE':
      return getRelativeTime(d);
    default:
      return d.toISOString();
  }
}

/**
 * Get relative time string (e.g., "2 hours ago", "in 3 days")
 * @param {Date|string|number} date - Date to compare
 * @param {Date|string|number} baseDate - Base date for comparison (default: now)
 * @returns {string} Relative time string
 */
function getRelativeTime(date, baseDate = new Date()) {
  const d = parseDate(date);
  const base = parseDate(baseDate);

  if (!d || !base) return 'Invalid date';

  const diffMs = d.getTime() - base.getTime();
  const diffSeconds = Math.abs(Math.floor(diffMs / 1000));
  const diffMinutes = Math.abs(Math.floor(diffSeconds / 60));
  const diffHours = Math.abs(Math.floor(diffMinutes / 60));
  const diffDays = Math.abs(Math.floor(diffHours / 24));
  const diffWeeks = Math.abs(Math.floor(diffDays / 7));
  const diffMonths = Math.abs(Math.floor(diffDays / 30));
  const diffYears = Math.abs(Math.floor(diffDays / 365));

  const isPast = diffMs < 0;
  const suffix = isPast ? 'ago' : 'from now';

  if (diffSeconds < 60) {
    return isPast ? 'just now' : 'in a few seconds';
  } else if (diffMinutes < 60) {
    return `${diffMinutes} minute${diffMinutes !== 1 ? 's' : ''} ${suffix}`;
  } else if (diffHours < 24) {
    return `${diffHours} hour${diffHours !== 1 ? 's' : ''} ${suffix}`;
  } else if (diffDays < 7) {
    return `${diffDays} day${diffDays !== 1 ? 's' : ''} ${suffix}`;
  } else if (diffWeeks < 4) {
    return `${diffWeeks} week${diffWeeks !== 1 ? 's' : ''} ${suffix}`;
  } else if (diffMonths < 12) {
    return `${diffMonths} month${diffMonths !== 1 ? 's' : ''} ${suffix}`;
  } else {
    return `${diffYears} year${diffYears !== 1 ? 's' : ''} ${suffix}`;
  }
}

/**
 * Add time to a date
 * @param {Date|string|number} date - Base date
 * @param {number} amount - Amount to add
 * @param {string} unit - Unit (seconds, minutes, hours, days, weeks, months, years)
 * @returns {Date} New date with time added
 */
function addTime(date, amount, unit) {
  const parsed = parseDate(date);
  if (!parsed) return null;
  const d = new Date(parsed);

  switch (unit.toLowerCase()) {
    case 'seconds':
    case 'second':
      d.setSeconds(d.getSeconds() + amount);
      break;
    case 'minutes':
    case 'minute':
      d.setMinutes(d.getMinutes() + amount);
      break;
    case 'hours':
    case 'hour':
      d.setHours(d.getHours() + amount);
      break;
    case 'days':
    case 'day':
      d.setDate(d.getDate() + amount);
      break;
    case 'weeks':
    case 'week':
      d.setDate(d.getDate() + (amount * 7));
      break;
    case 'months':
    case 'month':
      d.setMonth(d.getMonth() + amount);
      break;
    case 'years':
    case 'year':
      d.setFullYear(d.getFullYear() + amount);
      break;
    default:
      throw new Error(`Invalid time unit: ${unit}`);
  }

  return d;
}

/**
 * Subtract time from a date
 * @param {Date|string|number} date - Base date
 * @param {number} amount - Amount to subtract
 * @param {string} unit - Unit (seconds, minutes, hours, days, weeks, months, years)
 * @returns {Date} New date with time subtracted
 */
function subtractTime(date, amount, unit) {
  return addTime(date, -amount, unit);
}

/**
 * Get difference between two dates
 * @param {Date|string|number} date1 - First date
 * @param {Date|string|number} date2 - Second date
 * @param {string} unit - Unit for result (seconds, minutes, hours, days, weeks, months, years)
 * @returns {number} Difference in specified unit
 */
function getDifference(date1, date2, unit = 'milliseconds') {
  const d1 = parseDate(date1);
  const d2 = parseDate(date2);

  if (!d1 || !d2) return null;

  const diffMs = d1.getTime() - d2.getTime();

  switch (unit.toLowerCase()) {
    case 'milliseconds':
    case 'ms':
      return diffMs;
    case 'seconds':
    case 'second':
      return Math.floor(diffMs / 1000);
    case 'minutes':
    case 'minute':
      return Math.floor(diffMs / (1000 * 60));
    case 'hours':
    case 'hour':
      return Math.floor(diffMs / (1000 * 60 * 60));
    case 'days':
    case 'day':
      return Math.floor(diffMs / (1000 * 60 * 60 * 24));
    case 'weeks':
    case 'week':
      return Math.floor(diffMs / (1000 * 60 * 60 * 24 * 7));
    case 'months':
    case 'month':
      return Math.floor(diffMs / (1000 * 60 * 60 * 24 * 30));
    case 'years':
    case 'year':
      return Math.floor(diffMs / (1000 * 60 * 60 * 24 * 365));
    default:
      return diffMs;
  }
}

/**
 * Check if date is within a range
 * @param {Date|string|number} date - Date to check
 * @param {Date|string|number} startDate - Start of range
 * @param {Date|string|number} endDate - End of range
 * @returns {boolean} True if date is within range
 */
function isWithinRange(date, startDate, endDate) {
  const d = parseDate(date);
  const start = parseDate(startDate);
  const end = parseDate(endDate);

  if (!d || !start || !end) return false;

  return d >= start && d <= end;
}

/**
 * Check if date is today
 * @param {Date|string|number} date - Date to check
 * @returns {boolean} True if date is today
 */
function isToday(date) {
  const d = parseDate(date);
  if (!d) return false;

  const today = new Date();
  return d.toDateString() === today.toDateString();
}

/**
 * Check if date is yesterday
 * @param {Date|string|number} date - Date to check
 * @returns {boolean} True if date is yesterday
 */
function isYesterday(date) {
  const d = parseDate(date);
  if (!d) return false;

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return d.toDateString() === yesterday.toDateString();
}

/**
 * Check if date is tomorrow
 * @param {Date|string|number} date - Date to check
 * @returns {boolean} True if date is tomorrow
 */
function isTomorrow(date) {
  const d = parseDate(date);
  if (!d) return false;

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return d.toDateString() === tomorrow.toDateString();
}

/**
 * Get start of day for a date
 * @param {Date|string|number} date - Date to get start of day for
 * @returns {Date} Start of day
 */
function startOfDay(date) {
  const parsed = parseDate(date);
  if (!parsed) return null;
  const d = new Date(parsed);

  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Get end of day for a date
 * @param {Date|string|number} date - Date to get end of day for
 * @returns {Date} End of day
 */
function endOfDay(date) {
  const parsed = parseDate(date);
  if (!parsed) return null;
  const d = new Date(parsed);

  d.setHours(23, 59, 59, 999);
  return d;
}

/**
 * Get start of week for a date (Sunday as start)
 * @param {Date|string|number} date - Date to get start of week for
 * @returns {Date} Start of week
 */
function startOfWeek(date) {
  const parsed = parseDate(date);
  if (!parsed) return null;
  const d = new Date(parsed);

  const day = d.getDay();
  const diff = d.getDate() - day;
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Get start of month for a date
 * @param {Date|string|number} date - Date to get start of month for
 * @returns {Date} Start of month
 */
function startOfMonth(date) {
  const parsed = parseDate(date);
  if (!parsed) return null;
  const d = new Date(parsed);

  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Get start of year for a date
 * @param {Date|string|number} date - Date to get start of year for
 * @returns {Date} Start of year
 */
function startOfYear(date) {
  const parsed = parseDate(date);
  if (!parsed) return null;
  const d = new Date(parsed);

  d.setMonth(0, 1);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Validate date string
 * @param {string} dateString - Date string to validate
 * @param {string} format - Expected format (optional)
 * @returns {boolean} True if valid date string
 */
function isValidDate(dateString, format = null) {
  if (!dateString) return false;

  return parseDate(dateString) !== null;
}

/**
 * Get business days between two dates (excluding weekends)
 * @param {Date|string|number} startDate - Start date
 * @param {Date|string|number} endDate - End date
 * @returns {number} Number of business days
 */
function getBusinessDays(startDate, endDate) {
  const start = parseDate(startDate);
  const end = parseDate(endDate);

  if (!start || !end) return 0;

  let businessDays = 0;
  let currentDate = new Date(start);

  while (currentDate <= end) {
    const dayOfWeek = currentDate.getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) { // Not Sunday (0) or Saturday (6)
      businessDays++;
    }
    currentDate.setDate(currentDate.getDate() + 1);
  }

  return businessDays;
}

/**
 * Format time in 12-hour format
 * @param {Date} date - Date object
 * @returns {string} Formatted time string
 */
function formatTime12(date) {
  let hours = date.getHours();
  const minutes = padZero(date.getMinutes());
  const ampm = hours >= 12 ? 'PM' : 'AM';

  hours = hours % 12;
  hours = hours ? hours : 12; // Convert 0 to 12

  return `${hours}:${minutes} ${ampm}`;
}

/**
 * Get month name
 * @param {number} monthIndex - Month index (0-11)
 * @param {boolean} short - Return short name
 * @returns {string} Month name
 */
function getMonthName(monthIndex, short = false) {
  const months = short
    ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    : ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  return months[monthIndex] || '';
}

/**
 * Get day name
 * @param {number} dayIndex - Day index (0-6, Sunday = 0)
 * @param {boolean} short - Return short name
 * @returns {string} Day name
 */
function getDayName(dayIndex, short = false) {
  const days = short
    ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  return days[dayIndex] || '';
}

/**
 * Pad number with zero
 * @param {number} num - Number to pad
 * @returns {string} Padded number
 */
function padZero(num) {
  return num.toString().padStart(2, '0');
}

/**
 * Get current timestamp in various formats
 * @param {string} format - Format type (iso, unix, locale)
 * @returns {string|number} Current timestamp
 */
function now(format = 'iso') {
  const date = new Date();

  switch (format.toLowerCase()) {
    case 'iso':
      return date.toISOString();
    case 'unix':
      return Math.floor(date.getTime() / 1000);
    case 'locale':
      return date.toLocaleString();
    case 'date':
      return date.toDateString();
    case 'time':
      return date.toTimeString();
    default:
      return date.toISOString();
  }
}

/**
 * Parse duration string (e.g., "2h 30m", "1d 5h")
 * @param {string} durationString - Duration string
 * @returns {number} Duration in milliseconds
 */
function parseDuration(durationString) {
  if (!durationString || typeof durationString !== 'string') return 0;

  const regex = /(\d+)\s*([smhdw])/gi;
  let totalMs = 0;
  let match;

  while ((match = regex.exec(durationString)) !== null) {
    const value = parseInt(match[1]);
    const unit = match[2].toLowerCase();

    switch (unit) {
      case 's':
        totalMs += value * 1000;
        break;
      case 'm':
        totalMs += value * 60 * 1000;
        break;
      case 'h':
        totalMs += value * 60 * 60 * 1000;
        break;
      case 'd':
        totalMs += value * 24 * 60 * 60 * 1000;
        break;
      case 'w':
        totalMs += value * 7 * 24 * 60 * 60 * 1000;
        break;
    }
  }

  return totalMs;
}

/**
 * Format duration in milliseconds to human readable string
 * @param {number} milliseconds - Duration in milliseconds
 * @param {boolean} short - Use short format
 * @returns {string} Formatted duration string
 */
function formatDuration(milliseconds, short = false) {
  if (!milliseconds || milliseconds < 0) return '0s';

  const units = short
    ? { w: 604800000, d: 86400000, h: 3600000, m: 60000, s: 1000 }
    : { week: 604800000, day: 86400000, hour: 3600000, minute: 60000, second: 1000 };

  const unitNames = short
    ? { w: 'w', d: 'd', h: 'h', m: 'm', s: 's' }
    : { week: 'week', day: 'day', hour: 'hour', minute: 'minute', second: 'second' };

  const parts = [];

  for (const [unit, ms] of Object.entries(units)) {
    if (milliseconds >= ms) {
      const value = Math.floor(milliseconds / ms);
      milliseconds %= ms;

      const unitName = unitNames[unit];
      const suffix = short ? '' : (value === 1 ? '' : 's');
      parts.push(`${value}${short ? '' : ' '}${unitName}${suffix}`);
    }
  }

  return parts.length > 0 ? parts.join(short ? ' ' : ', ') : '0s';
}

module.exports = {
  DATE_FORMATS,
  TIME_ZONES,
  parseDate,
  formatDate,
  getRelativeTime,
  addTime,
  subtractTime,
  getDifference,
  isWithinRange,
  isToday,
  isYesterday,
  isTomorrow,
  startOfDay,
  endOfDay,
  startOfWeek,
  startOfMonth,
  startOfYear,
  isValidDate,
  getBusinessDays,
  now,
  parseDuration,
  formatDuration,
  getMonthName,
  getDayName
};
