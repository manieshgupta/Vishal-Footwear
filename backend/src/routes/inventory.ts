import { Hono } from 'hono';
import { z } from 'zod';
import { InventoryService } from '../services/inventoryService';
import type { AppBindings } from '../types/env';
import { validationError } from '../utils/errors';
import { parseJsonBody, parseQuery } from '../utils/validation';

const sizeSystemSchema = z.enum(['IND', 'UK', 'EU', 'US', 'CUSTOM']);
const genderSchema = z.enum(['MEN', 'WOMEN', 'KIDS', 'UNISEX']);

const sizeVariantSchema = z.object({
  sizeValue: z
    .string()
    .trim()
    .min(1, 'Size value is required.')
    .max(24, 'Size value cannot exceed 24 characters.'),
  displayLabel: z
    .string()
    .trim()
    .min(1, 'Display label is required.')
    .max(32, 'Display label cannot exceed 32 characters.'),
  sortOrder: z.number().int().min(0).max(1000).default(0),
  stockQty: z
    .number()
    .int('Stock quantity must be a whole number.')
    .min(0, 'Stock quantity cannot be negative.')
    .max(100_000),
});

const createArticleSchema = z.object({
  articleCode: z
    .string()
    .trim()
    .min(2, 'Article code must be at least 2 characters.')
    .max(40, 'Article code cannot exceed 40 characters.')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Article code may only contain letters, numbers, hyphens, and underscores.'),
  name: z.string().trim().min(2, 'Name is required.').max(140),
  brand: z.string().trim().min(1, 'Brand is required.').max(80),
  category: z.string().trim().min(1, 'Category is required.').max(60),
  gender: genderSchema.default('UNISEX'),
  color: z.string().trim().min(1, 'Color is required.').max(60),
  material: z.string().trim().max(80).nullable().optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  mrpPaise: z.number().int().min(0).max(100_000_000),
  sellingPricePaise: z.number().int().min(0).max(100_000_000),
  costPricePaise: z.number().int().min(0).max(100_000_000).nullable().optional(),
  sizeSystem: sizeSystemSchema,
  imageKey: z.string().trim().max(255).nullable().optional(),
  imageUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) =>
        val === '' ||
        val.startsWith('/api/') ||
        val.startsWith('https://') ||
        val.startsWith('http://'),
      'Image URL must use https://, http://, or an /api/ path.',
    )
    .nullable()
    .optional(),
  isActive: z.boolean().optional(),
  sizes: z.array(sizeVariantSchema).min(1, 'Add at least one size variant.').max(40),
});

const updateArticleSchema = createArticleSchema.partial();

const toggleStatusSchema = z.object({
  isActive: z.boolean(),
});

const catalogQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  category: z.string().trim().max(60).optional(),
  brand: z.string().trim().max(80).optional(),
  gender: genderSchema.optional(),
  sizeSystem: sizeSystemSchema.optional(),
  sizeValue: z.string().trim().max(24).optional(),
  sizeLabel: z.string().trim().max(32).optional(),
  inStockOnly: z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => v === 'true' || v === '1'),
});

/**
 * Admin Inventory Routes (mounted under `/api/v1/admin`, protected by `requireAdmin`).
 */
export const adminInventoryRoutes = new Hono<AppBindings>();

/**
 * POST /api/v1/admin/upload-image
 * Validates JPEG/PNG/WebP MIME & magic bytes + 5MB max size, then stores in R2.
 */
adminInventoryRoutes.post('/upload-image', async (c) => {
  const formData = await c.req.formData().catch(() => null);
  if (!formData) {
    throw validationError('Expected multipart/form-data upload.');
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    throw validationError('Image file field "file" is required.');
  }

  const service = new InventoryService(c.env);
  const uploaded = await service.uploadFootwearImage(file);

  return c.json(
    {
      success: true,
      data: uploaded,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: c.get('requestId'),
      },
    },
    201,
  );
});

/**
 * GET /api/v1/admin/articles
 */
adminInventoryRoutes.get('/articles', async (c) => {
  const search = c.req.query('search');
  const service = new InventoryService(c.env);
  const articles = await service.listAdminArticles(search);

  return c.json({
    success: true,
    data: {
      items: articles,
      total: articles.length,
    },
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

/**
 * GET /api/v1/admin/articles/:id
 */
adminInventoryRoutes.get('/articles/:id', async (c) => {
  const service = new InventoryService(c.env);
  const article = await service.getAdminArticleById(c.req.param('id'));

  return c.json({
    success: true,
    data: article,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

/**
 * POST /api/v1/admin/articles
 */
adminInventoryRoutes.post('/articles', async (c) => {
  const body = await parseJsonBody(c, createArticleSchema);
  const service = new InventoryService(c.env);
  const created = await service.createArticle(body);

  return c.json(
    {
      success: true,
      data: created,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: c.get('requestId'),
      },
    },
    201,
  );
});

/**
 * PUT /api/v1/admin/articles/:id
 */
adminInventoryRoutes.put('/articles/:id', async (c) => {
  const body = await parseJsonBody(c, updateArticleSchema);
  const service = new InventoryService(c.env);
  const updated = await service.updateArticle(c.req.param('id'), body);

  return c.json({
    success: true,
    data: updated,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

/**
 * PATCH /api/v1/admin/articles/:id/status
 */
adminInventoryRoutes.patch('/articles/:id/status', async (c) => {
  const body = await parseJsonBody(c, toggleStatusSchema);
  const service = new InventoryService(c.env);
  const updated = await service.toggleArticleStatus(c.req.param('id'), body.isActive);

  return c.json({
    success: true,
    data: updated,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

/**
 * Public Read-Only Customer Catalog Routes (mounted under `/api/v1/catalog`).
 * Never exposes cost prices and never mutates stock.
 */
export const publicCatalogRoutes = new Hono<AppBindings>();

/**
 * GET /api/v1/catalog
 */
publicCatalogRoutes.get('/', async (c) => {
  const filters = parseQuery(c, catalogQuerySchema);
  const service = new InventoryService(c.env);
  const catalog = await service.getPublicCatalog(filters);

  return c.json({
    success: true,
    data: catalog,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

/**
 * GET /api/v1/catalog/images/footwear/:filename
 * Streams uploaded footwear photos from Cloudflare R2 with strict key validation.
 */
publicCatalogRoutes.get('/images/footwear/:filename', async (c) => {
  const filename = c.req.param('filename');
  const service = new InventoryService(c.env);
  const object = await service.getFootwearImageObject(`footwear/${filename}`);

  const headers = new Headers();
  if (object.httpMetadata?.contentType) {
    headers.set('Content-Type', object.httpMetadata.contentType);
  }
  headers.set('ETag', object.httpEtag);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('X-Content-Type-Options', 'nosniff');

  return new Response(object.body as unknown as ReadableStream, {
    status: 200,
    headers,
  });
});
