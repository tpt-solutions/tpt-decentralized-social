/**
 * Date Utilities Unit Tests
 */

const {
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
  isValidDate,
  getBusinessDays,
  now,
  parseDuration,
  formatDuration
} = require('../../../utils/date');

describe('Date Utilities', () => {
  describe('parseDate', () => {
    test('should parse valid date string', () => {
      const result = parseDate('2023-12-25');
      expect(result).toBeInstanceOf(Date);
      expect(result.getFullYear()).toBe(2023);
      expect(result.getMonth()).toBe(11); // December is 11
      expect(result.getDate()).toBe(25);
    });

    test('should parse Date object', () => {
      const inputDate = new Date('2023-12-25');
      const result = parseDate(inputDate);
      expect(result).toBe(inputDate);
    });

    test('should parse timestamp number', () => {
      const timestamp = 1703462400000; // 2023-12-25
      const result = parseDate(timestamp);
      expect(result).toBeInstanceOf(Date);
      expect(result.getFullYear()).toBe(2023);
    });

    test('should return null for invalid input', () => {
      expect(parseDate(null)).toBeNull();
      expect(parseDate(undefined)).toBeNull();
      expect(parseDate('invalid')).toBeNull();
      expect(parseDate({})).toBeNull();
    });
  });

  describe('formatDate', () => {
    const testDate = new Date('2023-12-25T15:30:45.123Z');

    test('should format date in ISO format', () => {
      const result = formatDate(testDate, 'ISO');
      expect(result).toBe('2023-12-25T15:30:45.123Z');
    });

    test('should format date in US format', () => {
      const result = formatDate(testDate, 'US');
      expect(result).toBe('12/25/2023');
    });

    test('should format date in EU format', () => {
      const result = formatDate(testDate, 'EU');
      expect(result).toBe('25/12/2023');
    });

    test('should format date in human readable format', () => {
      const result = formatDate(testDate, 'HUMAN');
      expect(result).toBe('December 25, 2023');
    });

    test('should return null for invalid date', () => {
      const result = formatDate('invalid');
      expect(result).toBeNull();
    });
  });

  describe('getRelativeTime', () => {
    const baseDate = new Date('2023-12-25T12:00:00Z');

    test('should return "just now" for very recent dates', () => {
      const recentDate = new Date(baseDate.getTime() - 30 * 1000); // 30 seconds ago
      const result = getRelativeTime(recentDate, baseDate);
      expect(result).toBe('just now');
    });

    test('should return minutes ago for recent dates', () => {
      const recentDate = new Date(baseDate.getTime() - 5 * 60 * 1000); // 5 minutes ago
      const result = getRelativeTime(recentDate, baseDate);
      expect(result).toBe('5 minutes ago');
    });

    test('should return hours ago for dates within a day', () => {
      const recentDate = new Date(baseDate.getTime() - 3 * 60 * 60 * 1000); // 3 hours ago
      const result = getRelativeTime(recentDate, baseDate);
      expect(result).toBe('3 hours ago');
    });

    test('should return days ago for dates within a week', () => {
      const recentDate = new Date(baseDate.getTime() - 2 * 24 * 60 * 60 * 1000); // 2 days ago
      const result = getRelativeTime(recentDate, baseDate);
      expect(result).toBe('2 days ago');
    });

    test('should return "Invalid date" for invalid input', () => {
      const result = getRelativeTime('invalid', baseDate);
      expect(result).toBe('Invalid date');
    });
  });

  describe('addTime', () => {
    const baseDate = new Date('2023-12-25T12:00:00Z');

    test('should add days correctly', () => {
      const result = addTime(baseDate, 5, 'days');
      expect(result.getDate()).toBe(30); // 25 + 5 = 30
      expect(result.getMonth()).toBe(11); // December
    });

    test('should add hours correctly', () => {
      const result = addTime(baseDate, 6, 'hours');
      expect(result.getHours()).toBe(18); // 12 + 6 = 18
    });

    test('should add months correctly', () => {
      const result = addTime(baseDate, 2, 'months');
      expect(result.getMonth()).toBe(1); // December (11) + 2 = February (1)
      expect(result.getFullYear()).toBe(2024);
    });

    test('should handle month rollover correctly', () => {
      const result = addTime(baseDate, 1, 'months');
      expect(result.getMonth()).toBe(0); // January
      expect(result.getFullYear()).toBe(2024);
    });

    test('should throw error for invalid unit', () => {
      expect(() => addTime(baseDate, 1, 'invalid')).toThrow('Invalid time unit: invalid');
    });

    test('should return null for invalid date', () => {
      const result = addTime('invalid', 1, 'days');
      expect(result).toBeNull();
    });
  });

  describe('subtractTime', () => {
    const baseDate = new Date('2023-12-25T12:00:00Z');

    test('should subtract days correctly', () => {
      const result = subtractTime(baseDate, 5, 'days');
      expect(result.getDate()).toBe(20); // 25 - 5 = 20
    });

    test('should subtract hours correctly', () => {
      const result = subtractTime(baseDate, 6, 'hours');
      expect(result.getHours()).toBe(6); // 12 - 6 = 6
    });
  });

  describe('getDifference', () => {
    const date1 = new Date('2023-12-25T12:00:00Z');
    const date2 = new Date('2023-12-20T12:00:00Z');

    test('should calculate difference in days', () => {
      const result = getDifference(date1, date2, 'days');
      expect(result).toBe(5);
    });

    test('should calculate difference in hours', () => {
      const result = getDifference(date1, date2, 'hours');
      expect(result).toBe(120); // 5 days * 24 hours
    });

    test('should calculate difference in milliseconds (default)', () => {
      const result = getDifference(date1, date2);
      expect(result).toBe(432000000); // 5 days in milliseconds
    });

    test('should return null for invalid dates', () => {
      const result = getDifference('invalid', date2);
      expect(result).toBeNull();
    });
  });

  describe('isWithinRange', () => {
    const startDate = new Date('2023-12-20');
    const endDate = new Date('2023-12-30');
    const testDate = new Date('2023-12-25');

    test('should return true for date within range', () => {
      const result = isWithinRange(testDate, startDate, endDate);
      expect(result).toBe(true);
    });

    test('should return false for date before range', () => {
      const beforeDate = new Date('2023-12-15');
      const result = isWithinRange(beforeDate, startDate, endDate);
      expect(result).toBe(false);
    });

    test('should return false for date after range', () => {
      const afterDate = new Date('2024-01-05');
      const result = isWithinRange(afterDate, startDate, endDate);
      expect(result).toBe(false);
    });

    test('should return false for invalid dates', () => {
      const result = isWithinRange('invalid', startDate, endDate);
      expect(result).toBe(false);
    });
  });

  describe('isToday', () => {
    test('should return true for today\'s date', () => {
      const today = new Date();
      const result = isToday(today);
      expect(result).toBe(true);
    });

    test('should return false for yesterday\'s date', () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const result = isToday(yesterday);
      expect(result).toBe(false);
    });

    test('should return false for invalid date', () => {
      const result = isToday('invalid');
      expect(result).toBe(false);
    });
  });

  describe('isYesterday', () => {
    test('should return true for yesterday\'s date', () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const result = isYesterday(yesterday);
      expect(result).toBe(true);
    });

    test('should return false for today\'s date', () => {
      const today = new Date();
      const result = isYesterday(today);
      expect(result).toBe(false);
    });
  });

  describe('isTomorrow', () => {
    test('should return true for tomorrow\'s date', () => {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const result = isTomorrow(tomorrow);
      expect(result).toBe(true);
    });

    test('should return false for today\'s date', () => {
      const today = new Date();
      const result = isTomorrow(today);
      expect(result).toBe(false);
    });
  });

  describe('startOfDay', () => {
    test('should return start of day for given date', () => {
      const date = new Date('2023-12-25T15:30:45Z');
      const result = startOfDay(date);

      expect(result.getFullYear()).toBe(2023);
      expect(result.getMonth()).toBe(11);
      expect(result.getDate()).toBe(25);
      expect(result.getHours()).toBe(0);
      expect(result.getMinutes()).toBe(0);
      expect(result.getSeconds()).toBe(0);
      expect(result.getMilliseconds()).toBe(0);
    });

    test('should return null for invalid date', () => {
      const result = startOfDay('invalid');
      expect(result).toBeNull();
    });
  });

  describe('endOfDay', () => {
    test('should return end of day for given date', () => {
      const date = new Date('2023-12-25T15:30:45Z');
      const result = endOfDay(date);

      expect(result.getFullYear()).toBe(2023);
      expect(result.getMonth()).toBe(11);
      expect(result.getDate()).toBe(25);
      expect(result.getHours()).toBe(23);
      expect(result.getMinutes()).toBe(59);
      expect(result.getSeconds()).toBe(59);
      expect(result.getMilliseconds()).toBe(999);
    });
  });

  describe('isValidDate', () => {
    test('should return true for valid date string', () => {
      expect(isValidDate('2023-12-25')).toBe(true);
      expect(isValidDate('2023-12-25T15:30:45Z')).toBe(true);
    });

    test('should return false for invalid date string', () => {
      expect(isValidDate('invalid')).toBe(false);
      expect(isValidDate('')).toBe(false);
      expect(isValidDate(null)).toBe(false);
    });

    test('should return true for valid Date object', () => {
      const date = new Date();
      expect(isValidDate(date)).toBe(true);
    });
  });

  describe('getBusinessDays', () => {
    test('should calculate business days correctly', () => {
      const startDate = new Date('2023-12-25'); // Monday
      const endDate = new Date('2023-12-29'); // Friday
      const result = getBusinessDays(startDate, endDate);
      expect(result).toBe(5); // Mon, Tue, Wed, Thu, Fri
    });

    test('should exclude weekends', () => {
      const startDate = new Date('2023-12-23'); // Saturday
      const endDate = new Date('2023-12-25'); // Monday
      const result = getBusinessDays(startDate, endDate);
      expect(result).toBe(1); // Only Monday
    });

    test('should return 0 for invalid dates', () => {
      const result = getBusinessDays('invalid', new Date());
      expect(result).toBe(0);
    });
  });

  describe('now', () => {
    test('should return current timestamp in ISO format', () => {
      const result = now('iso');
      expect(typeof result).toBe('string');
      expect(result).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    });

    test('should return current timestamp as unix timestamp', () => {
      const result = now('unix');
      expect(typeof result).toBe('number');
      expect(result).toBeGreaterThan(0);
    });
  });

  describe('parseDuration', () => {
    test('should parse duration string correctly', () => {
      expect(parseDuration('2h 30m')).toBe(9000000); // 2.5 hours in ms
      expect(parseDuration('1d')).toBe(86400000); // 1 day in ms
      expect(parseDuration('5m')).toBe(300000); // 5 minutes in ms
    });

    test('should return 0 for invalid duration string', () => {
      expect(parseDuration('')).toBe(0);
      expect(parseDuration(null)).toBe(0);
      expect(parseDuration('invalid')).toBe(0);
    });
  });

  describe('formatDuration', () => {
    test('should format duration in human readable format', () => {
      expect(formatDuration(9000000)).toBe('2 hours, 30 minutes'); // 2.5 hours
      expect(formatDuration(86400000)).toBe('1 day'); // 1 day
      expect(formatDuration(300000)).toBe('5 minutes'); // 5 minutes
    });

    test('should format duration in short format', () => {
      expect(formatDuration(9000000, true)).toBe('2h 30m');
      expect(formatDuration(86400000, true)).toBe('1d');
    });

    test('should return "0s" for invalid duration', () => {
      expect(formatDuration(0)).toBe('0s');
      expect(formatDuration(-100)).toBe('0s');
    });
  });
});
