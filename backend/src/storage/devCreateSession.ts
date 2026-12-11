/**
 * DEV ONLY helper until POST /api/demo-sessions exists (Dev A, Phase 1).
 * Creates (or reuses) a prospect and creates a demo session for a product so the AI runtime
 * routes can be tested with curl. Not used by the app.
 *
 * Usage (from repo root):
 *   npm run dev:session -w @metamate/backend -- [productId] [prospectEmail] [prospectName]
 * Defaults: first product in the database, sriraam8c@gmail.com, "Test Prospect".
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { closeDatabase, db } from './database.js';
import { demoSessions, products, prospects } from './schema.js';

async function main(): Promise<void> {
  const [productIdArg, emailArg, nameArg] = process.argv.slice(2);
  const email = emailArg ?? 'sriraam8c@gmail.com';

  const allProducts = await db.select({ id: products.id, name: products.name, url: products.url }).from(products);
  const product = productIdArg ? allProducts.find((p) => p.id === productIdArg) : allProducts[0];
  if (!product) {
    console.error(
      productIdArg
        ? `No product with id ${productIdArg}. Existing products:\n${allProducts.map((p) => `  ${p.id}  ${p.name}`).join('\n') || '  (none)'}`
        : 'No products yet. Create one on the Product setup page first.',
    );
    process.exitCode = 1;
    return;
  }

  let [prospect] = await db.select().from(prospects).where(eq(prospects.email, email)).limit(1);
  if (!prospect) {
    [prospect] = await db.insert(prospects).values({ name: nameArg ?? 'Test Prospect', email }).returning();
  }
  if (!prospect) throw new Error('Could not create prospect');

  const [session] = await db
    .insert(demoSessions)
    .values({ productId: product.id, prospectId: prospect.id, roomName: `dev-${randomUUID().slice(0, 8)}` })
    .returning();
  if (!session) throw new Error('Could not create demo session');

  const base = 'http://localhost:4000/api';
  const json = `-H "Content-Type: application/json"`;
  console.log(`
Product : ${product.name} (${product.id})
Prospect: ${prospect.name} <${prospect.email}>
Session : ${session.id}

Test commands:
  curl -X POST "${base}/products/${product.id}/learn?wait=true"
  curl -X POST ${base}/sessions/${session.id}/runtime/start
  curl -X POST ${base}/sessions/${session.id}/runtime/message ${json} -d '{"text":"What can this product do?"}'
  curl -X POST ${base}/sessions/${session.id}/runtime/message ${json} -d '{"text":"How much does it cost?"}'
  curl -X POST ${base}/sessions/${session.id}/runtime/end
  curl ${base}/sessions/${session.id}/analytics
  curl ${base}/sessions/${session.id}/escalations
`);
}

main()
  .catch((error: unknown) => {
    console.error('Failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
