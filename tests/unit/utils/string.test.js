/**
 * String Utilities Unit Tests
 */

const {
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
} = require('../../../utils/string');

describe('String Utilities', () => {
  describe('capitalize', () => {
    test('should capitalize first letter of string', () => {
      expect(capitalize('hello')).toBe('Hello');
      expect(capitalize('HELLO')).toBe('Hello');
      expect(capitalize('hELLO')).toBe('Hello');
    });

    test('should handle empty and null values', () => {
      expect(capitalize('')).toBe('');
      expect(capitalize(null)).toBe(null);
      expect(capitalize(undefined)).toBe(undefined);
    });

    test('should handle single character', () => {
      expect(capitalize('a')).toBe('A');
      expect(capitalize('A')).toBe('A');
    });
  });

  describe('titleCase', () => {
    test('should convert string to title case', () => {
      expect(titleCase('hello world')).toBe('Hello World');
      expect(titleCase('the quick brown fox')).toBe('The Quick Brown Fox');
    });

    test('should handle empty and null values', () => {
      expect(titleCase('')).toBe('');
      expect(titleCase(null)).toBe(null);
    });

    test('should handle single word', () => {
      expect(titleCase('hello')).toBe('Hello');
    });
  });

  describe('camelCase', () => {
    test('should convert string to camelCase', () => {
      expect(camelCase('hello world')).toBe('helloWorld');
      expect(camelCase('the_quick_brown_fox')).toBe('theQuickBrownFox');
      expect(camelCase('user-name')).toBe('userName');
    });

    test('should handle empty and null values', () => {
      expect(camelCase('')).toBe('');
      expect(camelCase(null)).toBe(null);
    });
  });

  describe('pascalCase', () => {
    test('should convert string to PascalCase', () => {
      expect(pascalCase('hello world')).toBe('HelloWorld');
      expect(pascalCase('the_quick_brown_fox')).toBe('TheQuickBrownFox');
    });

    test('should handle empty and null values', () => {
      expect(pascalCase('')).toBe('');
      expect(pascalCase(null)).toBe(null);
    });
  });

  describe('snakeCase', () => {
    test('should convert string to snake_case', () => {
      expect(snakeCase('HelloWorld')).toBe('hello_world');
      expect(snakeCase('userName')).toBe('user_name');
      expect(snakeCase('XMLHttpRequest')).toBe('xml_http_request');
    });

    test('should handle empty and null values', () => {
      expect(snakeCase('')).toBe('');
      expect(snakeCase(null)).toBe(null);
    });
  });

  describe('kebabCase', () => {
    test('should convert string to kebab-case', () => {
      expect(kebabCase('HelloWorld')).toBe('hello-world');
      expect(kebabCase('userName')).toBe('user-name');
    });

    test('should handle empty and null values', () => {
      expect(kebabCase('')).toBe('');
      expect(kebabCase(null)).toBe(null);
    });
  });

  describe('constantCase', () => {
    test('should convert string to CONSTANT_CASE', () => {
      expect(constantCase('hello world')).toBe('HELLO_WORLD');
      expect(constantCase('userName')).toBe('USER_NAME');
    });

    test('should handle empty and null values', () => {
      expect(constantCase('')).toBe('');
      expect(constantCase(null)).toBe(null);
    });
  });

  describe('slugify', () => {
    test('should create URL-friendly slug', () => {
      expect(slugify('Hello World!')).toBe('hello-world');
      expect(slugify('User@Example.com')).toBe('user-example-com');
      expect(slugify('  Multiple   Spaces  ')).toBe('multiple-spaces');
    });

    test('should handle custom separators', () => {
      expect(slugify('Hello World', '_')).toBe('hello_world');
    });

    test('should handle empty and null values', () => {
      expect(slugify('')).toBe('');
      expect(slugify(null)).toBe(null);
    });
  });

  describe('truncate', () => {
    test('should truncate string to specified length', () => {
      // length is the maximum total length, including the suffix
      expect(truncate('Hello World', 5)).toBe('He...');
      expect(truncate('Hello', 10)).toBe('Hello');
    });

    test('should use custom suffix', () => {
      expect(truncate('Hello World', 5, '***')).toBe('He***');
    });

    test('should handle empty and null values', () => {
      expect(truncate('', 5)).toBe('');
      expect(truncate(null, 5)).toBe(null);
    });
  });

  describe('extractWords', () => {
    test('should extract words from string', () => {
      expect(extractWords('Hello, world!')).toEqual(['hello', 'world']);
      expect(extractWords('The quick brown fox')).toEqual(['the', 'quick', 'brown', 'fox']);
    });

    test('should handle empty and null values', () => {
      expect(extractWords('')).toEqual([]);
      expect(extractWords(null)).toEqual([]);
    });
  });

  describe('wordCount', () => {
    test('should count words in string', () => {
      expect(wordCount('Hello world')).toBe(2);
      expect(wordCount('The quick brown fox jumps over the lazy dog')).toBe(9);
    });

    test('should handle empty and null values', () => {
      expect(wordCount('')).toBe(0);
      expect(wordCount(null)).toBe(0);
    });
  });

  describe('readingTime', () => {
    test('should estimate reading time', () => {
      expect(readingTime('This is a test sentence with twenty words.')).toBe(1);
      expect(readingTime('')).toBe(0);
    });

    test('should use custom words per minute', () => {
      expect(readingTime('This is a test sentence with twenty words.', 100)).toBe(1);
    });
  });

  describe('stripHtml', () => {
    test('should remove HTML tags', () => {
      expect(stripHtml('<p>Hello <strong>world</strong>!</p>')).toBe('Hello world!');
      expect(stripHtml('<script>alert("xss")</script>Hello')).toBe('alert("xss")Hello');
    });

    test('should allow specific tags', () => {
      // Only "br" is allowed, so the <p> tags are removed and <br> is kept
      expect(stripHtml('<p>Hello</p><br>', ['br'])).toBe('Hello<br>');
    });

    test('should handle empty and null values', () => {
      expect(stripHtml('')).toBe('');
      expect(stripHtml(null)).toBe(null);
    });
  });

  describe('escapeHtml', () => {
    test('should escape HTML entities', () => {
      expect(escapeHtml('<div>"Hello & goodbye"</div>')).toBe('&lt;div&gt;&quot;Hello &amp; goodbye&quot;&lt;&#x2F;div&gt;');
    });

    test('should handle empty and null values', () => {
      expect(escapeHtml('')).toBe('');
      expect(escapeHtml(null)).toBe(null);
    });
  });

  describe('unescapeHtml', () => {
    test('should unescape HTML entities', () => {
      expect(unescapeHtml('&lt;div&gt;&quot;Hello&quot;&lt;&#x2F;div&gt;')).toBe('<div>"Hello"</div>');
    });

    test('should handle empty and null values', () => {
      expect(unescapeHtml('')).toBe('');
      expect(unescapeHtml(null)).toBe(null);
    });
  });

  describe('randomString', () => {
    test('should generate random string of specified length', () => {
      const result = randomString(10);
      expect(result).toHaveLength(10);
      expect(typeof result).toBe('string');
    });

    test('should use custom charset', () => {
      const result = randomString(5, 'abc');
      expect(result).toHaveLength(5);
      expect(result).toMatch(/^[abc]+$/);
    });
  });

  describe('generateUUID', () => {
    test('should generate valid UUID v4', () => {
      const uuid = generateUUID();
      expect(uuid).toBeValidUUID();
      expect(uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    });
  });

  describe('isPalindrome', () => {
    test('should detect palindromes', () => {
      expect(isPalindrome('radar')).toBe(true);
      expect(isPalindrome('A man a plan a canal Panama')).toBe(true);
      expect(isPalindrome('hello')).toBe(false);
    });

    test('should ignore case by default', () => {
      expect(isPalindrome('Radar')).toBe(true);
    });

    test('should respect case sensitivity option', () => {
      expect(isPalindrome('Radar', false)).toBe(false);
    });

    test('should respect space ignoring option', () => {
      expect(isPalindrome('race car', true, false)).toBe(false);
    });
  });

  describe('longestCommonSubstring', () => {
    test('should find longest common substring', () => {
      expect(longestCommonSubstring('abcdef', 'bcdxyz')).toBe('bcd');
      expect(longestCommonSubstring('abc', 'xyz')).toBe('');
    });

    test('should handle empty strings', () => {
      expect(longestCommonSubstring('', 'hello')).toBe('');
      expect(longestCommonSubstring(null, 'hello')).toBe('');
    });
  });

  describe('levenshteinDistance', () => {
    test('should calculate edit distance', () => {
      expect(levenshteinDistance('kitten', 'sitting')).toBe(3);
      expect(levenshteinDistance('hello', 'hello')).toBe(0);
      expect(levenshteinDistance('', 'hello')).toBe(5);
    });

    test('should handle null values', () => {
      expect(levenshteinDistance(null, 'hello')).toBe(5);
      expect(levenshteinDistance('hello', null)).toBe(5);
    });
  });

  describe('stringSimilarity', () => {
    test('should calculate similarity score', () => {
      expect(stringSimilarity('hello', 'hello')).toBe(1);
      expect(stringSimilarity('hello', 'hallo')).toBeCloseTo(0.8, 1);
      expect(stringSimilarity('abc', 'xyz')).toBe(0);
    });

    test('should handle empty strings', () => {
      expect(stringSimilarity('', '')).toBe(1);
      expect(stringSimilarity('', 'hello')).toBe(0);
    });
  });

  describe('maskString', () => {
    test('should mask string with default settings', () => {
      expect(maskString('1234567890')).toBe('1234**7890');
    });

    test('should mask with custom settings', () => {
      expect(maskString('hello@world.com', 2, 4, 'X')).toBe('heXXXXXXXXX.com');
    });

    test('should handle short strings', () => {
      expect(maskString('hi')).toBe('hi');
    });
  });

  describe('formatNumber', () => {
    test('should format numbers with commas', () => {
      expect(formatNumber(1234567)).toBe('1,234,567');
      expect(formatNumber(1234.56)).toBe('1,234.56');
    });

    test('should handle invalid inputs', () => {
      expect(formatNumber('invalid')).toBe('0');
      expect(formatNumber(null)).toBe('0');
    });
  });

  describe('formatFileSize', () => {
    test('should format file sizes', () => {
      expect(formatFileSize(1024)).toBe('1.0 KiB');
      expect(formatFileSize(1024 * 1024)).toBe('1.0 MiB');
      expect(formatFileSize(0)).toBe('0 B');
    });

    test('should use SI units when specified', () => {
      expect(formatFileSize(1000, true)).toBe('1.0 kB');
    });

    test('should use binary units when specified', () => {
      expect(formatFileSize(1024, false)).toBe('1.0 KiB');
    });
  });

  describe('parseQueryString', () => {
    test('should parse query string into object', () => {
      expect(parseQueryString('name=John&age=30')).toEqual({
        name: 'John',
        age: '30'
      });
    });

    test('should handle empty query string', () => {
      expect(parseQueryString('')).toEqual({});
      expect(parseQueryString(null)).toEqual({});
    });

    test('should decode URI components', () => {
      expect(parseQueryString('name=John%20Doe')).toEqual({
        name: 'John Doe'
      });
    });
  });

  describe('buildQueryString', () => {
    test('should build query string from object', () => {
      expect(buildQueryString({ name: 'John', age: '30' })).toBe('?name=John&age=30');
    });

    test('should handle empty object', () => {
      expect(buildQueryString({})).toBe('');
    });

    test('should encode URI components', () => {
      expect(buildQueryString({ name: 'John Doe' })).toBe('?name=John%20Doe');
    });

    test('should skip null and undefined values', () => {
      expect(buildQueryString({ name: 'John', age: null, city: undefined })).toBe('?name=John');
    });
  });

  describe('template', () => {
    test('should replace template variables', () => {
      expect(template('Hello {{name}}!', { name: 'World' })).toBe('Hello World!');
      expect(template('{{greeting}} {{name}}!', { greeting: 'Hi', name: 'John' })).toBe('Hi John!');
    });

    test('should handle missing variables', () => {
      expect(template('Hello {{name}}!', {})).toBe('Hello {{name}}!');
    });

    test('should handle empty template', () => {
      expect(template('', { name: 'John' })).toBe('');
      expect(template(null, { name: 'John' })).toBe(null);
    });
  });
});
