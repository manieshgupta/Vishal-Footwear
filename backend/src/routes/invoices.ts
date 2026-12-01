import { Hono } from 'hono';
import { z } from 'zod';
import { InvoiceService } from '../services/invoiceService';
import type { AppBindings } from '../types/env';
import { parseJsonBody, parseQuery } from '../utils/validation';

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.');

const paymentMethodSchema = z.enum(['CASH', 'UPI', 'CARD', 'MIXED']);

const createSaleInvoiceSchema = z.object({
  invoiceDate: isoDateSchema,
  salespersonId: z.string().uuid('Valid salespersonId is required.'),
  customerName: z.string().trim().max(120).nullable().optional(),
  customerPhone: z.string().trim().max(24).nullable().optional(),
  discountPaise: z.number().int().min(0).max(500_000_000).optional(),
  paymentMethod: paymentMethodSchema.default('CASH'),
  notes: z.string().trim().max(500).nullable().optional(),
  items: z
    .array(
      z.object({
        articleId: z.string().uuid('Valid articleId is required.'),
        sizeId: z.string().uuid('Valid sizeId is required.'),
        quantity: z.number().int().min(1).max(1000),
        unitPricePaise: z.number().int().min(0).max(500_000_000).optional(),
        lineDiscountPaise: z.number().int().min(0).max(500_000_000).optional(),
      }),
    )
    .min(1, 'Select at least one footwear item.')
    .max(50),
});

const createReturnInvoiceSchema = z.object({
  invoiceDate: isoDateSchema,
  salespersonId: z.string().uuid().optional(),
  customerName: z.string().trim().max(120).nullable().optional(),
  customerPhone: z.string().trim().max(24).nullable().optional(),
  paymentMethod: paymentMethodSchema.default('CASH'),
  notes: z.string().trim().max(500).nullable().optional(),
  items: z
    .array(
      z.object({
        articleId: z.string().uuid('Valid articleId is required.'),
        sizeId: z.string().uuid('Valid sizeId is required.'),
        quantity: z.number().int().min(1).max(1000),
      }),
    )
    .min(1, 'Select at least one item to return.')
    .max(50),
});

const listInvoicesQuerySchema = z.object({
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional(),
  invoiceType: z.enum(['SALE', 'RETURN']).optional(),
  search: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

const commissionsQuerySchema = z.object({
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional(),
  rangePreset: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM']).optional(),
});

const payoutSchema = z.object({
  employeeId: z.string().uuid('Valid employeeId is required.'),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  payoutDate: isoDateSchema.optional(),
});

/**
 * Admin POS Invoicing, Returns & Commission Ledger Routes (protected by `requireAdmin`).
 */
export const adminInvoiceRoutes = new Hono<AppBindings>();

adminInvoiceRoutes.get('/invoices', async (c) => {
  const query = parseQuery(c, listInvoicesQuerySchema);
  const service = new InvoiceService(c.env);
  const invoices = await service.listInvoices(query);

  return c.json({
    success: true,
    data: {
      items: invoices,
      total: invoices.length,
    },
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

adminInvoiceRoutes.get('/invoices/:id', async (c) => {
  const service = new InvoiceService(c.env);
  const invoice = await service.getInvoiceById(c.req.param('id'));

  return c.json({
    success: true,
    data: invoice,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

adminInvoiceRoutes.post('/invoices', async (c) => {
  const body = await parseJsonBody(c, createSaleInvoiceSchema);
  const adminUser = c.get('adminUser');
  const service = new InvoiceService(c.env);
  const created = await service.createSaleInvoice(body, adminUser?.id ?? null);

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

adminInvoiceRoutes.post('/invoices/:id/return', async (c) => {
  const body = await parseJsonBody(c, createReturnInvoiceSchema);
  const adminUser = c.get('adminUser');
  const service = new InvoiceService(c.env);
  const created = await service.createReturnInvoice(
    c.req.param('id'),
    body,
    adminUser?.id ?? null,
  );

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

adminInvoiceRoutes.get('/commissions', async (c) => {
  const query = parseQuery(c, commissionsQuerySchema);
  const today = new Date().toISOString().slice(0, 10);
  const startDate = query.startDate || today;
  const endDate = query.endDate || startDate;
  const rangePreset = query.rangePreset || 'DAILY';

  const service = new InvoiceService(c.env);
  const report = await service.getCommissionReport(startDate, endDate, rangePreset);

  return c.json({
    success: true,
    data: report,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

adminInvoiceRoutes.patch('/commissions/payout', async (c) => {
  const body = await parseJsonBody(c, payoutSchema);
  const adminUser = c.get('adminUser');
  const service = new InvoiceService(c.env);
  const result = await service.markCommissionPayoutPaid(body, adminUser?.id ?? null);

  return c.json({
    success: true,
    data: result,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});
