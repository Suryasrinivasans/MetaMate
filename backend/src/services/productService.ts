import { randomUUID } from 'node:crypto';
import type {
  CreateProductRequest,
  CreateProductResponse,
  Product,
  UpdateProductRequest,
} from '@metamate/shared';
import { environment } from '../config/environment.js';
import { AppError } from '../middleware/errorHandler.js';
import type { ProductRow } from '../storage/schema.js';
import {
  findProductById,
  findProductByNormalizedUrl,
  insertProductIfAbsent,
  listProducts as listProductRows,
  updateProduct as updateProductRow,
  type ProductUpdate,
} from '../storage/productStore.js';
import {
  createCredentialCipher,
  productCredentialContext,
  type CredentialCipher,
} from '../utils/credentialCrypto.js';
import { parseProductUrl } from '../utils/normalizeUrl.js';

const credentialCipher: CredentialCipher | null = environment.credentialEncryptionKey
  ? createCredentialCipher(environment.credentialEncryptionKey)
  : null;

/** Without a key we refuse credentials outright; plaintext storage is never an option. */
function requireCredentialCipher(): CredentialCipher {
  if (!credentialCipher) {
    throw new AppError(
      503,
      'CREDENTIAL_ENCRYPTION_UNAVAILABLE',
      'Test credentials cannot be saved because credential encryption is not configured on the server.',
    );
  }
  return credentialCipher;
}

/** The only row-to-DTO mapping. Private fields (normalizedUrl, credentials) are never copied. */
export function toProductDto(row: ProductRow): Product {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    description: row.description,
    allowedDomains: row.allowedDomains,
    demoInstructions: row.demoInstructions,
    learningStatus: row.learningStatus,
    lastLearnedAt: row.lastLearnedAt ? row.lastLearnedAt.toISOString() : null,
    hasTestCredentials: Boolean(row.testUsername && row.testPasswordEncrypted),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function uniqueDomains(domains: string[] | undefined): string[] {
  return [...new Set((domains ?? []).map((domain) => domain.toLowerCase()))];
}

/**
 * Registers a product, or returns the existing one for the same normalised URL.
 * An existing product is never modified here (credentials, knowledge and learning state are kept).
 */
export async function createProduct(input: CreateProductRequest): Promise<CreateProductResponse> {
  const parsedUrl = parseProductUrl(input.url);
  if (!parsedUrl.ok) throw new AppError(400, 'VALIDATION_ERROR', `url: ${parsedUrl.reason}`);

  const hasCredentials = input.testUsername !== undefined && input.testPassword !== undefined;
  const cipher = hasCredentials ? requireCredentialCipher() : null;

  const existing = await findProductByNormalizedUrl(parsedUrl.normalizedUrl);
  if (existing) return { product: toProductDto(existing), reusedExisting: true };

  // Generate the id here so the password ciphertext can be bound to this product.
  const id = randomUUID();
  const inserted = await insertProductIfAbsent({
    id,
    name: input.name,
    url: input.url.trim(),
    normalizedUrl: parsedUrl.normalizedUrl,
    description: input.description ?? '',
    allowedDomains: uniqueDomains(input.allowedDomains),
    demoInstructions: input.demoInstructions || null,
    testUsername: hasCredentials ? input.testUsername : null,
    testPasswordEncrypted:
      cipher && input.testPassword !== undefined
        ? cipher.encrypt(input.testPassword, productCredentialContext(id))
        : null,
  });
  if (inserted) return { product: toProductDto(inserted), reusedExisting: false };

  // A concurrent request registered the same URL first; return that product.
  const winner = await findProductByNormalizedUrl(parsedUrl.normalizedUrl);
  if (!winner) throw new AppError(409, 'CONFLICT', 'Product registration conflicted with another change. Please retry.');
  return { product: toProductDto(winner), reusedExisting: true };
}

export async function listProducts(): Promise<Product[]> {
  return (await listProductRows()).map(toProductDto);
}

export async function getProduct(id: string): Promise<Product> {
  const row = await findProductById(id);
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Product not found');
  return toProductDto(row);
}

/**
 * Updates only the permitted configuration fields that were sent. Omitted = unchanged.
 * The URL, id, learning state and knowledge cannot be changed here.
 */
export async function updateProduct(id: string, input: UpdateProductRequest): Promise<Product> {
  const replacingCredentials = input.testUsername !== undefined && input.testPassword !== undefined;
  const cipher = replacingCredentials ? requireCredentialCipher() : null;

  const changes: ProductUpdate = {};
  if (input.name !== undefined) changes.name = input.name;
  if (input.description !== undefined) changes.description = input.description;
  if (input.allowedDomains !== undefined) changes.allowedDomains = uniqueDomains(input.allowedDomains);
  if (input.demoInstructions !== undefined) changes.demoInstructions = input.demoInstructions || null;
  if (cipher && input.testUsername !== undefined && input.testPassword !== undefined) {
    changes.testUsername = input.testUsername;
    changes.testPasswordEncrypted = cipher.encrypt(input.testPassword, productCredentialContext(id));
  }

  const row = await updateProductRow(id, changes);
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Product not found');
  return toProductDto(row);
}
