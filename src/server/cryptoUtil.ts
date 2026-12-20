import crypto from 'crypto';

interface EncryptedEnvelope {
  __enc: 'aes-256-gcm';
  v: 1;
  iv: string;
  tag: string;
  ct: string;
}

function resolveEncryptionKey(): Buffer | null {
  const raw = (process.env.DATA_ENCRYPTION_KEY || '').trim();
  if (!raw) return null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  // Derive a fixed 32-byte key from any strong passphrase using SHA-256
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export function isEncryptionConfigured(): boolean {
  return resolveEncryptionKey() !== null;
}

export function isEncryptedEnvelope(val: unknown): val is EncryptedEnvelope {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return (
    obj.__enc === 'aes-256-gcm' &&
    obj.v === 1 &&
    typeof obj.iv === 'string' &&
    typeof obj.tag === 'string' &&
    typeof obj.ct === 'string'
  );
}

/**
 * Encrypts a JSON-serializable payload with AES-256-GCM when DATA_ENCRYPTION_KEY is set.
 * Falls back to plaintext JSON only when DATA_ENCRYPTION_KEY is not configured yet so preview stays usable.
 */
export function encryptJsonAtRest<T>(payload: T): T | EncryptedEnvelope {
  const key = resolveEncryptionKey();
  if (!key) return payload;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    __enc: 'aes-256-gcm',
    v: 1,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ct: ct.toString('base64'),
  };
}

/**
 * Decrypts an AES-256-GCM envelope back to its original object.
 * Seamlessly returns legacy unencrypted records so existing data keeps working after enabling encryption.
 */
export function decryptJsonAtRest<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (!isEncryptedEnvelope(raw)) {
    return raw as T;
  }
  const key = resolveEncryptionKey();
  if (!key) {
    console.warn('[CryptoUtil] Encrypted record encountered, but DATA_ENCRYPTION_KEY is not set.');
    return fallback;
  }
  try {
    const iv = Buffer.from(raw.iv, 'base64');
    const tag = Buffer.from(raw.tag, 'base64');
    const ct = Buffer.from(raw.ct, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
    return JSON.parse(decrypted) as T;
  } catch (err) {
    console.error('[CryptoUtil] Failed to decrypt AES-256-GCM record:', err);
    return fallback;
  }
}
