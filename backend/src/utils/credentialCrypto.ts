import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { environment } from '../config/environment.js';

/**
 * AES-256-GCM helpers for products.test_password_encrypted. Format: base64(iv).base64(tag).base64(data).
 * Dev A's product setup API should call encryptSecret before insert; Dev B decrypts only at login time.
 */
function getKey(): Buffer {
  const raw = environment.credentialsEncryptionKey;
  if (!raw) throw new Error('CREDENTIALS_ENCRYPTION_KEY is not configured');
  const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new Error('CREDENTIALS_ENCRYPTION_KEY must decode to 32 bytes');
  return key;
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getKey(), iv);
  const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

export function decryptSecret(payload: string): string {
  const [iv, tag, data] = payload.split('.').map((part) => Buffer.from(part, 'base64'));
  if (!iv || !tag || !data) throw new Error('Malformed encrypted secret');
  const decipher = createDecipheriv('aes-256-gcm', getKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}
