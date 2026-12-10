import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Authenticated encryption for product test-account passwords (AES-256-GCM).
 *
 * Stored format (versioned): v1:<nonce b64url>:<auth tag b64url>:<ciphertext b64url>
 *  - 256-bit key from CREDENTIALS_ENCRYPTION_KEY (backend-only), never hardcoded.
 *  - Fresh random 96-bit nonce per encryption.
 *  - `context` is bound as associated data (we use "product:<productId>"), so a ciphertext
 *    copied to another product fails to decrypt.
 *
 * Never log plaintext, ciphertext or the key. Error messages here contain none of them.
 */

const VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
export const CREDENTIAL_KEY_BYTES = 32;

export interface CredentialCipher {
  encrypt(plaintext: string, context: string): string;
  /** Throws if the value was tampered with, the key is wrong, or the context differs. */
  decrypt(stored: string, context: string): string;
}

export function createCredentialCipher(key: Buffer): CredentialCipher {
  if (key.length !== CREDENTIAL_KEY_BYTES) {
    throw new Error(`Credential encryption key must be ${CREDENTIAL_KEY_BYTES} bytes`);
  }

  return {
    encrypt(plaintext, context) {
      const nonce = randomBytes(NONCE_BYTES);
      const cipher = createCipheriv(ALGORITHM, key, nonce, { authTagLength: TAG_BYTES });
      cipher.setAAD(Buffer.from(context, 'utf8'));
      const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      return [VERSION, nonce, tag, ciphertext].map((part) =>
        typeof part === 'string' ? part : part.toString('base64url'),
      ).join(':');
    },

    decrypt(stored, context) {
      const parts = stored.split(':');
      if (parts.length !== 4 || parts[0] !== VERSION) {
        throw new Error('Unsupported credential format');
      }
      const [, nonceB64, tagB64, ciphertextB64] = parts as [string, string, string, string];
      const nonce = Buffer.from(nonceB64, 'base64url');
      const tag = Buffer.from(tagB64, 'base64url');
      if (nonce.length !== NONCE_BYTES || tag.length !== TAG_BYTES) {
        throw new Error('Malformed credential value');
      }

      try {
        const decipher = createDecipheriv(ALGORITHM, key, nonce, { authTagLength: TAG_BYTES });
        decipher.setAAD(Buffer.from(context, 'utf8'));
        decipher.setAuthTag(tag);
        const plaintext = Buffer.concat([
          decipher.update(Buffer.from(ciphertextB64, 'base64url')),
          decipher.final(),
        ]);
        return plaintext.toString('utf8');
      } catch {
        // Do not leak crypto internals; any failure means "not authentic".
        throw new Error('Credential could not be decrypted (wrong key, wrong product, or modified value)');
      }
    },
  };
}

/** Associated-data string for a product's test password. */
export function productCredentialContext(productId: string): string {
  return `product:${productId}`;
}
