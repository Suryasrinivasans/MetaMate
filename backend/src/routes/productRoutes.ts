import { Router } from 'express';
import { z } from 'zod';
import type {
  ApiSuccessResponse,
  CreateProductRequest,
  CreateProductResponse,
  Product,
  UpdateProductRequest,
} from '@metamate/shared';
import { validate } from '../middleware/validateRequest.js';
import { requireOperator } from '../middleware/operatorAuth.js';
import { createProduct, getProduct, listProducts, updateProduct } from '../services/productService.js';
import { MAX_PRODUCT_URL_LENGTH, parseProductUrl } from '../utils/normalizeUrl.js';

/**
 * Product management API (Dev A). Admin sign-in or OPERATOR_API_KEY (middleware/operatorAuth.ts).
 * Support and prospects never call these.
 */
export const productRoutes = Router();
productRoutes.use(requireOperator); // also guards /api/products/:id/knowledge, which is mounted after this router

// ---------- Runtime validation (strict: unknown or immutable fields are rejected) ----------

const hostnamePattern = /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))*$/i;

const productUrlSchema = z
  .string()
  .max(MAX_PRODUCT_URL_LENGTH)
  .superRefine((value, ctx) => {
    const result = parseProductUrl(value);
    if (!result.ok) ctx.addIssue({ code: 'custom', message: result.reason });
  });

const configFields = {
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).optional(),
  allowedDomains: z
    .array(z.string().trim().regex(hostnamePattern, 'must be a hostname like app.example.com'))
    .max(25)
    .optional(),
  demoInstructions: z.string().trim().max(10_000).optional(),
  testUsername: z.string().trim().min(1).max(320).optional(),
  // Not trimmed: spaces can be part of a password.
  testPassword: z.string().min(1).max(512).optional(),
};

/** Test credentials are all-or-nothing so a product never ends up half-configured. */
function credentialsTogether(value: { testUsername?: string; testPassword?: string }): boolean {
  return (value.testUsername === undefined) === (value.testPassword === undefined);
}
const credentialsTogetherMessage = {
  message: 'testUsername and testPassword must be provided together',
  path: ['testUsername'],
};

const createProductSchema = z
  .strictObject({ ...configFields, url: productUrlSchema })
  .refine(credentialsTogether, credentialsTogetherMessage) satisfies z.ZodType<CreateProductRequest>;

const updateProductSchema = z
  .strictObject({ ...configFields, name: configFields.name.optional() })
  .refine((value) => Object.keys(value).length > 0, { message: 'Request must change at least one field' })
  .refine(credentialsTogether, credentialsTogetherMessage) satisfies z.ZodType<UpdateProductRequest>;

const productIdParamsSchema = z.object({ id: z.uuid({ error: 'Product id must be a valid UUID' }) });

// ---------- Routes ----------

productRoutes.post('/', async (req, res) => {
  const input = validate(createProductSchema, req.body);
  const result = await createProduct(input);
  const body: ApiSuccessResponse<CreateProductResponse> = {
    success: true,
    data: result,
    message: result.reusedExisting
      ? 'A product with this URL is already registered; its existing configuration and knowledge were kept. Use PATCH to change it.'
      : 'Product registered.',
  };
  res.status(result.reusedExisting ? 200 : 201).json(body);
});

productRoutes.get('/', async (_req, res) => {
  const body: ApiSuccessResponse<Product[]> = { success: true, data: await listProducts() };
  res.json(body);
});

productRoutes.get('/:id', async (req, res) => {
  const { id } = validate(productIdParamsSchema, req.params);
  const body: ApiSuccessResponse<Product> = { success: true, data: await getProduct(id) };
  res.json(body);
});

productRoutes.patch('/:id', async (req, res) => {
  const { id } = validate(productIdParamsSchema, req.params);
  const input = validate(updateProductSchema, req.body);
  const body: ApiSuccessResponse<Product> = {
    success: true,
    data: await updateProduct(id, input),
    message: 'Product updated.',
  };
  res.json(body);
});
