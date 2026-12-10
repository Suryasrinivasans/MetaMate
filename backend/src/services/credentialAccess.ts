import { environment } from '../config/environment.js';
import { AppError } from '../middleware/errorHandler.js';
import { createCredentialCipher, productCredentialContext } from '../utils/credentialCrypto.js';

/** Decrypts a product's stored test password (Dev A's cipher; ciphertext is bound to the product id). */
export function decryptProductPassword(productId: string, stored: string): string {
  if (!environment.credentialEncryptionKey) {
    throw new AppError(503, 'CREDENTIALS_NOT_CONFIGURED', 'CREDENTIALS_ENCRYPTION_KEY is not configured');
  }
  return createCredentialCipher(environment.credentialEncryptionKey).decrypt(stored, productCredentialContext(productId));
}
