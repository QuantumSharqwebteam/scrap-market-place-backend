import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';

/**
 * Derive a 32-byte encryption key from ENCRYPTION_KEY (or JWT_SECRET).
 * Throws if neither is configured — there is no built-in fallback secret.
 */
const getEncryptionKey = () => {
  const secret = process.env.ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!secret || !secret.trim()) {
    throw new Error('Server configuration error: ENCRYPTION_KEY (or JWT_SECRET) is not configured');
  }
  return crypto.createHash('sha256').update(secret).digest();
};

/**
 * Encrypt plain text using AES-256-GCM
 * @param {string} plainText
 * @returns {string} Encrypted string in format "iv:authTag:cipherText"
 */
export const encrypt = (plainText) => {
  if (!plainText) return '';
  const iv = crypto.randomBytes(16);
  const key = getEncryptionKey();
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  
  let encrypted = cipher.update(plainText, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');
  
  return `${iv.toString('hex')}:${authTag}:${encrypted}`;
};

/**
 * Decrypt cipher text using AES-256-GCM
 * @param {string} cipherText
 * @returns {string} Decrypted original text
 */
export const decrypt = (cipherText) => {
  if (!cipherText) return '';
  const parts = cipherText.split(':');
  if (parts.length !== 3) return '';
  
  const [ivHex, authTagHex, encrypted] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const key = getEncryptionKey();
  
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
};

/**
 * Generate a cryptographically random ERP API key
 * @param {string} [prefix='lt_live_']
 * @returns {string}
 */
export const generateApiKey = (prefix = 'lt_live_') => {
  const randomHex = crypto.randomBytes(16).toString('hex');
  return `${prefix}${randomHex}`;
};

/**
 * Mask an API key to display dots + last 4 characters
 * e.g. "lt_live_09a8...39A2" -> "••••••••••••••••39A2"
 * @param {string} apiKey
 * @returns {string}
 */
export const maskApiKey = (apiKey) => {
  if (!apiKey || apiKey.length < 4) return '••••••••••••••••39A2';
  const last4 = apiKey.slice(-4).toUpperCase();
  return `••••••••••••••••${last4}`;
};

/**
 * Hash a sensitive value with SHA-256
 * @param {string} val
 * @returns {string}
 */
export const hashValue = (val) => {
  if (!val) return '';
  return crypto.createHash('sha256').update(val).digest('hex');
};
