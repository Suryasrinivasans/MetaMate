import { asc, eq } from 'drizzle-orm';
import { db } from './database.js';
import { products, type NewProductRow, type ProductRow } from './schema.js';

/**
 * Product persistence (Dev A). Returns raw rows; map to the public DTO in productService.
 * Rows contain credentials: never send them to the client or a logger.
 */

/** Fields a product update may change. Anything else (id, URL, learning state) is not updatable here. */
export type ProductUpdate = Partial<
  Pick<
    NewProductRow,
    'name' | 'description' | 'allowedDomains' | 'demoInstructions' | 'testUsername' | 'testPasswordEncrypted'
  >
>;

/**
 * Inserts the product unless one with the same normalized URL exists.
 * The unique index decides races: returns the new row, or null if another row won.
 */
export async function insertProductIfAbsent(values: NewProductRow): Promise<ProductRow | null> {
  const [row] = await db
    .insert(products)
    .values(values)
    .onConflictDoNothing({ target: products.normalizedUrl })
    .returning();
  return row ?? null;
}

export async function findProductById(id: string): Promise<ProductRow | null> {
  const [row] = await db.select().from(products).where(eq(products.id, id)).limit(1);
  return row ?? null;
}

export async function findProductByNormalizedUrl(normalizedUrl: string): Promise<ProductRow | null> {
  const [row] = await db.select().from(products).where(eq(products.normalizedUrl, normalizedUrl)).limit(1);
  return row ?? null;
}

/** Oldest first; id breaks ties so the order is deterministic. */
export async function listProducts(): Promise<ProductRow[]> {
  return db.select().from(products).orderBy(asc(products.createdAt), asc(products.id));
}

/** Applies only the given fields; updated_at is set by the schema's $onUpdate. Null if not found. */
export async function updateProduct(id: string, changes: ProductUpdate): Promise<ProductRow | null> {
  const [row] = await db.update(products).set(changes).where(eq(products.id, id)).returning();
  return row ?? null;
}
