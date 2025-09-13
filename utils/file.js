/**
 * File Handling Utilities
 * Provides comprehensive file system operations and utilities
 */

const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');

/**
 * File size constants (in bytes)
 */
const FILE_SIZE = {
  KB: 1024,
  MB: 1024 * 1024,
  GB: 1024 * 1024 * 1024,
  TB: 1024 * 1024 * 1024 * 1024
};

/**
 * Common MIME types
 */
const MIME_TYPES = {
  // Images
  'jpg': 'image/jpeg',
  'jpeg': 'image/jpeg',
  'png': 'image/png',
  'gif': 'image/gif',
  'webp': 'image/webp',
  'svg': 'image/svg+xml',
  'ico': 'image/x-icon',

  // Documents
  'pdf': 'application/pdf',
  'doc': 'application/msword',
  'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'xls': 'application/vnd.ms-excel',
  'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'ppt': 'application/vnd.ms-powerpoint',
  'pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'txt': 'text/plain',
  'rtf': 'application/rtf',

  // Archives
  'zip': 'application/zip',
  'rar': 'application/x-rar-compressed',
  '7z': 'application/x-7z-compressed',
  'tar': 'application/x-tar',
  'gz': 'application/gzip',

  // Audio
  'mp3': 'audio/mpeg',
  'wav': 'audio/wav',
  'ogg': 'audio/ogg',
  'aac': 'audio/aac',

  // Video
  'mp4': 'video/mp4',
  'avi': 'video/x-msvideo',
  'mov': 'video/quicktime',
  'wmv': 'video/x-ms-wmv',
  'webm': 'video/webm',

  // Code files
  'js': 'application/javascript',
  'json': 'application/json',
  'html': 'text/html',
  'css': 'text/css',
  'xml': 'application/xml',
  'py': 'text/x-python',
  'java': 'text/x-java-source',
  'cpp': 'text/x-c++src',
  'c': 'text/x-csrc',
  'php': 'application/x-php',
  'rb': 'text/x-ruby',
  'go': 'text/x-go',
  'rs': 'text/x-rust',
  'ts': 'application/typescript'
};

/**
 * Get file extension from filename
 * @param {string} filename - Filename
 * @returns {string} File extension (lowercase, without dot)
 */
function getFileExtension(filename) {
  if (!filename || typeof filename !== 'string') return '';

  const ext = path.extname(filename).toLowerCase();
  return ext.startsWith('.') ? ext.slice(1) : ext;
}

/**
 * Get MIME type from filename
 * @param {string} filename - Filename
 * @returns {string} MIME type or 'application/octet-stream' if unknown
 */
function getMimeType(filename) {
  const ext = getFileExtension(filename);
  return MIME_TYPES[ext] || 'application/octet-stream';
}

/**
 * Check if file exists
 * @param {string} filePath - Path to file
 * @returns {Promise<boolean>} True if file exists
 */
async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Get file stats
 * @param {string} filePath - Path to file
 * @returns {Promise<Object>} File stats
 */
async function getFileStats(filePath) {
  try {
    const stats = await fs.stat(filePath);
    return {
      size: stats.size,
      createdAt: stats.birthtime,
      modifiedAt: stats.mtime,
      accessedAt: stats.atime,
      isFile: stats.isFile(),
      isDirectory: stats.isDirectory(),
      permissions: stats.mode.toString(8)
    };
  } catch (error) {
    throw new Error(`Failed to get file stats: ${error.message}`);
  }
}

/**
 * Read file content
 * @param {string} filePath - Path to file
 * @param {string} encoding - File encoding (default: 'utf8')
 * @returns {Promise<string|Buffer>} File content
 */
async function readFile(filePath, encoding = 'utf8') {
  try {
    return await fs.readFile(filePath, encoding);
  } catch (error) {
    throw new Error(`Failed to read file: ${error.message}`);
  }
}

/**
 * Write content to file
 * @param {string} filePath - Path to file
 * @param {string|Buffer} content - Content to write
 * @param {string} encoding - File encoding (default: 'utf8')
 * @returns {Promise<void>}
 */
async function writeFile(filePath, content, encoding = 'utf8') {
  try {
    // Ensure directory exists
    await ensureDirectory(path.dirname(filePath));
    await fs.writeFile(filePath, content, encoding);
  } catch (error) {
    throw new Error(`Failed to write file: ${error.message}`);
  }
}

/**
 * Append content to file
 * @param {string} filePath - Path to file
 * @param {string|Buffer} content - Content to append
 * @param {string} encoding - File encoding (default: 'utf8')
 * @returns {Promise<void>}
 */
async function appendFile(filePath, content, encoding = 'utf8') {
  try {
    await fs.appendFile(filePath, content, encoding);
  } catch (error) {
    throw new Error(`Failed to append to file: ${error.message}`);
  }
}

/**
 * Delete file
 * @param {string} filePath - Path to file
 * @returns {Promise<void>}
 */
async function deleteFile(filePath) {
  try {
    await fs.unlink(filePath);
  } catch (error) {
    throw new Error(`Failed to delete file: ${error.message}`);
  }
}

/**
 * Copy file
 * @param {string} sourcePath - Source file path
 * @param {string} destPath - Destination file path
 * @returns {Promise<void>}
 */
async function copyFile(sourcePath, destPath) {
  try {
    // Ensure destination directory exists
    await ensureDirectory(path.dirname(destPath));
    await fs.copyFile(sourcePath, destPath);
  } catch (error) {
    throw new Error(`Failed to copy file: ${error.message}`);
  }
}

/**
 * Move/rename file
 * @param {string} sourcePath - Source file path
 * @param {string} destPath - Destination file path
 * @returns {Promise<void>}
 */
async function moveFile(sourcePath, destPath) {
  try {
    // Ensure destination directory exists
    await ensureDirectory(path.dirname(destPath));
    await fs.rename(sourcePath, destPath);
  } catch (error) {
    throw new Error(`Failed to move file: ${error.message}`);
  }
}

/**
 * Create directory (recursive)
 * @param {string} dirPath - Directory path
 * @returns {Promise<void>}
 */
async function createDirectory(dirPath) {
  try {
    await fs.mkdir(dirPath, { recursive: true });
  } catch (error) {
    throw new Error(`Failed to create directory: ${error.message}`);
  }
}

/**
 * Ensure directory exists (create if not)
 * @param {string} dirPath - Directory path
 * @returns {Promise<void>}
 */
async function ensureDirectory(dirPath) {
  try {
    await fs.access(dirPath);
  } catch {
    await createDirectory(dirPath);
  }
}

/**
 * Read directory contents
 * @param {string} dirPath - Directory path
 * @param {boolean} recursive - Include subdirectories (default: false)
 * @returns {Promise<string[]>} Array of file/directory names
 */
async function readDirectory(dirPath, recursive = false) {
  try {
    if (recursive) {
      return await readDirectoryRecursive(dirPath);
    }

    const items = await fs.readdir(dirPath);
    return items;
  } catch (error) {
    throw new Error(`Failed to read directory: ${error.message}`);
  }
}

/**
 * Read directory recursively
 * @param {string} dirPath - Directory path
 * @param {string} basePath - Base path for relative paths
 * @returns {Promise<string[]>} Array of file paths
 */
async function readDirectoryRecursive(dirPath, basePath = dirPath) {
  const results = [];

  try {
    const items = await fs.readdir(dirPath);

    for (const item of items) {
      const fullPath = path.join(dirPath, item);
      const stat = await fs.stat(fullPath);

      if (stat.isDirectory()) {
        const subItems = await readDirectoryRecursive(fullPath, basePath);
        results.push(...subItems);
      } else {
        results.push(path.relative(basePath, fullPath));
      }
    }
  } catch (error) {
    throw new Error(`Failed to read directory recursively: ${error.message}`);
  }

  return results;
}

/**
 * Delete directory (recursive)
 * @param {string} dirPath - Directory path
 * @returns {Promise<void>}
 */
async function deleteDirectory(dirPath) {
  try {
    await fs.rm(dirPath, { recursive: true, force: true });
  } catch (error) {
    throw new Error(`Failed to delete directory: ${error.message}`);
  }
}

/**
 * Get directory size
 * @param {string} dirPath - Directory path
 * @returns {Promise<number>} Directory size in bytes
 */
async function getDirectorySize(dirPath) {
  let totalSize = 0;

  try {
    const items = await fs.readdir(dirPath);

    for (const item of items) {
      const itemPath = path.join(dirPath, item);
      const stat = await fs.stat(itemPath);

      if (stat.isDirectory()) {
        totalSize += await getDirectorySize(itemPath);
      } else {
        totalSize += stat.size;
      }
    }
  } catch (error) {
    throw new Error(`Failed to get directory size: ${error.message}`);
  }

  return totalSize;
}

/**
 * Generate unique filename
 * @param {string} originalName - Original filename
 * @param {string} directory - Directory path
 * @returns {Promise<string>} Unique filename
 */
async function generateUniqueFilename(originalName, directory) {
  const ext = path.extname(originalName);
  const baseName = path.basename(originalName, ext);
  let counter = 0;
  let filename = originalName;

  while (await fileExists(path.join(directory, filename))) {
    counter++;
    filename = `${baseName}_${counter}${ext}`;
  }

  return filename;
}

/**
 * Sanitize filename (remove dangerous characters)
 * @param {string} filename - Filename to sanitize
 * @returns {string} Sanitized filename
 */
function sanitizeFilename(filename) {
  if (!filename || typeof filename !== 'string') return 'file';

  // Remove or replace dangerous characters
  return filename
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') // Replace dangerous chars with underscore
    .replace(/^\.+/, '') // Remove leading dots
    .replace(/\.+$/, '') // Remove trailing dots
    .replace(/\s+/g, '_') // Replace spaces with underscores
    .substring(0, 255); // Limit length
}

/**
 * Validate file upload
 * @param {Object} file - File object from multer
 * @param {Object} options - Validation options
 * @returns {Object} Validation result
 */
function validateFileUpload(file, options = {}) {
  const {
    maxSize = 10 * FILE_SIZE.MB,
    allowedTypes = [],
    allowedExtensions = []
  } = options;

  const errors = [];

  // Check file size
  if (file.size > maxSize) {
    errors.push(`File size exceeds maximum allowed size of ${formatFileSize(maxSize)}`);
  }

  // Check MIME type
  if (allowedTypes.length > 0 && !allowedTypes.includes(file.mimetype)) {
    errors.push(`File type ${file.mimetype} is not allowed. Allowed types: ${allowedTypes.join(', ')}`);
  }

  // Check file extension
  const ext = getFileExtension(file.originalname);
  if (allowedExtensions.length > 0 && !allowedExtensions.includes(ext)) {
    errors.push(`File extension .${ext} is not allowed. Allowed extensions: ${allowedExtensions.join(', ')}`);
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}

/**
 * Stream file to response
 * @param {string} filePath - Path to file
 * @param {Object} res - Express response object
 * @param {Object} options - Stream options
 * @returns {Promise<void>}
 */
async function streamFile(filePath, res, options = {}) {
  const {
    contentType = null,
    filename = null,
    disposition = 'inline'
  } = options;

  try {
    const stat = await fs.stat(filePath);

    // Set headers
    res.setHeader('Content-Length', stat.size);

    if (contentType) {
      res.setHeader('Content-Type', contentType);
    } else {
      res.setHeader('Content-Type', getMimeType(filePath));
    }

    if (filename) {
      res.setHeader('Content-Disposition', `${disposition}; filename="${filename}"`);
    }

    // Stream file
    const fileStream = fsSync.createReadStream(filePath);
    await pipeline(fileStream, res);

  } catch (error) {
    throw new Error(`Failed to stream file: ${error.message}`);
  }
}

/**
 * Calculate file hash
 * @param {string} filePath - Path to file
 * @param {string} algorithm - Hash algorithm (default: 'sha256')
 * @returns {Promise<string>} File hash
 */
async function getFileHash(filePath, algorithm = 'sha256') {
  try {
    const fileStream = fsSync.createReadStream(filePath);
    const hash = crypto.createHash(algorithm);

    return new Promise((resolve, reject) => {
      fileStream.on('data', chunk => hash.update(chunk));
      fileStream.on('end', () => resolve(hash.digest('hex')));
      fileStream.on('error', reject);
    });
  } catch (error) {
    throw new Error(`Failed to calculate file hash: ${error.message}`);
  }
}

/**
 * Compress file (basic implementation)
 * @param {string} inputPath - Input file path
 * @param {string} outputPath - Output file path
 * @param {string} algorithm - Compression algorithm (default: 'gzip')
 * @returns {Promise<void>}
 */
async function compressFile(inputPath, outputPath, algorithm = 'gzip') {
  const { createGzip } = require('zlib');
  const { pipeline } = require('stream');

  return new Promise((resolve, reject) => {
    const gzip = createGzip();
    const source = fsSync.createReadStream(inputPath);
    const destination = fsSync.createWriteStream(outputPath);

    pipeline(source, gzip, destination, (error) => {
      if (error) {
        reject(new Error(`Failed to compress file: ${error.message}`));
      } else {
        resolve();
      }
    });
  });
}

/**
 * Get file metadata
 * @param {string} filePath - Path to file
 * @returns {Promise<Object>} File metadata
 */
async function getFileMetadata(filePath) {
  try {
    const stats = await getFileStats(filePath);
    const hash = await getFileHash(filePath);

    return {
      ...stats,
      hash,
      extension: getFileExtension(filePath),
      mimeType: getMimeType(filePath),
      filename: path.basename(filePath),
      directory: path.dirname(filePath)
    };
  } catch (error) {
    throw new Error(`Failed to get file metadata: ${error.message}`);
  }
}

/**
 * Search files in directory
 * @param {string} dirPath - Directory to search
 * @param {Object} filters - Search filters
 * @returns {Promise<string[]>} Matching file paths
 */
async function searchFiles(dirPath, filters = {}) {
  const {
    extensions = [],
    minSize = 0,
    maxSize = Infinity,
    modifiedAfter = null,
    modifiedBefore = null,
    recursive = true
  } = filters;

  const results = [];

  try {
    const items = recursive
      ? await readDirectoryRecursive(dirPath)
      : await readDirectory(dirPath);

    for (const item of items) {
      const itemPath = path.join(dirPath, item);
      const stats = await getFileStats(itemPath);

      // Apply filters
      if (!stats.isFile) continue;

      if (extensions.length > 0) {
        const ext = getFileExtension(item);
        if (!extensions.includes(ext)) continue;
      }

      if (stats.size < minSize || stats.size > maxSize) continue;

      if (modifiedAfter && stats.modifiedAt < modifiedAfter) continue;
      if (modifiedBefore && stats.modifiedAt > modifiedBefore) continue;

      results.push(itemPath);
    }
  } catch (error) {
    throw new Error(`Failed to search files: ${error.message}`);
  }

  return results;
}

/**
 * Format file size for display
 * @param {number} bytes - Size in bytes
 * @param {boolean} si - Use SI units (default: true)
 * @returns {string} Formatted size string
 */
function formatFileSize(bytes, si = true) {
  const units = si
    ? ['B', 'kB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB']
    : ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB', 'ZiB', 'YiB'];

  const base = si ? 1000 : 1024;

  if (bytes === 0) return '0 B';

  const exponent = Math.floor(Math.log(bytes) / Math.log(base));
  const value = bytes / Math.pow(base, exponent);

  return `${value.toFixed(exponent === 0 ? 0 : 1)} ${units[exponent]}`;
}

/**
 * Get temporary file path
 * @param {string} prefix - Filename prefix (default: 'tmp')
 * @param {string} extension - File extension
 * @returns {string} Temporary file path
 */
function getTempFilePath(prefix = 'tmp', extension = '') {
  const random = crypto.randomBytes(8).toString('hex');
  const timestamp = Date.now();
  const filename = `${prefix}_${timestamp}_${random}${extension ? '.' + extension : ''}`;

  return path.join(require('os').tmpdir(), filename);
}

/**
 * Clean up old files
 * @param {string} dirPath - Directory to clean
 * @param {number} maxAge - Maximum age in milliseconds
 * @returns {Promise<number>} Number of files deleted
 */
async function cleanupOldFiles(dirPath, maxAge) {
  let deletedCount = 0;

  try {
    const items = await readDirectory(dirPath);

    for (const item of items) {
      const itemPath = path.join(dirPath, item);
      const stats = await getFileStats(itemPath);

      if (stats.isFile && Date.now() - stats.modifiedAt.getTime() > maxAge) {
        await deleteFile(itemPath);
        deletedCount++;
      }
    }
  } catch (error) {
    throw new Error(`Failed to cleanup old files: ${error.message}`);
  }

  return deletedCount;
}

module.exports = {
  FILE_SIZE,
  MIME_TYPES,
  getFileExtension,
  getMimeType,
  fileExists,
  getFileStats,
  readFile,
  writeFile,
  appendFile,
  deleteFile,
  copyFile,
  moveFile,
  createDirectory,
  ensureDirectory,
  readDirectory,
  deleteDirectory,
  getDirectorySize,
  generateUniqueFilename,
  sanitizeFilename,
  validateFileUpload,
  streamFile,
  getFileHash,
  compressFile,
  getFileMetadata,
  searchFiles,
  formatFileSize,
  getTempFilePath,
  cleanupOldFiles
};
