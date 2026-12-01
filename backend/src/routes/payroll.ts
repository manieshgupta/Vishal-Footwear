import { Hono } from 'hono';
import { z } from 'zod';
import { PayrollService } from '../services/payrollService';
import type { AppBindings } from '../types/env';
import { parseJsonBody, parseQuery } from '../utils/validation';

const isoMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must use valid YYYY-MM format (01-12).');

const payrollQuerySchema = z.object({
  month: isoMonthSchema.optional(),
});

const finalizePayrollSchema = z.object({
  payrollMonth: isoMonthSchema,
  encashEmployeeIds: z.array(z.string().uuid()).optional(),
  markAsPaid: z.boolean().optional(),
});

/**
 * Admin Monthly Payroll Routes (protected by `requireAdmin`).
 */
export const adminPayrollRoutes = new Hono<AppBindings>();

adminPayrollRoutes.get('/payroll', async (c) => {
  const query = parseQuery(c, payrollQuerySchema);
  const targetMonth = query.month || new Date().toISOString().slice(0, 7);
  const service = new PayrollService(c.env);
  const report = await service.getMonthlyPayrollReport(targetMonth);

  return c.json({
    success: true,
    data: report,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

adminPayrollRoutes.post('/payroll/finalize', async (c) => {
  const body = await parseJsonBody(c, finalizePayrollSchema);
  const adminUser = c.get('adminUser');
  const service = new PayrollService(c.env);
  const report = await service.finalizeMonthlyPayroll(body, adminUser?.id ?? null);

  return c.json({
    success: true,
    data: report,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});
