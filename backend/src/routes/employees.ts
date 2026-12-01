import { Hono } from 'hono';
import { z } from 'zod';
import { EmployeeService } from '../services/employeeService';
import type { AppBindings } from '../types/env';
import { parseJsonBody, parseQuery } from '../utils/validation';

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.');

const isoMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must use valid YYYY-MM format (01-12).');

const createEmployeeSchema = z.object({
  employeeCode: z
    .string()
    .trim()
    .min(2, 'Employee code must be at least 2 characters.')
    .max(32)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Employee code may only use letters, numbers, hyphens, and underscores.'),
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  phone: z.string().trim().max(24).nullable().optional(),
  roleTitle: z.string().trim().min(2).max(80).optional(),
  joiningDate: isoDateSchema,
  baseSalaryPaise: z.number().int().min(0).max(500_000_000),
  monthlyPaidLeaves: z
    .number()
    .min(0)
    .max(31)
    .refine((val) => Number.isInteger(val * 2), 'Paid leaves must be in 0.5 day increments.'),
  commissionPct: z.number().min(0).max(100),
});

const updateEmployeeSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(24).nullable().optional(),
  roleTitle: z.string().trim().min(2).max(80).optional(),
  exitDate: isoDateSchema.nullable().optional(),
  isActive: z.boolean().optional(),
  baseSalaryPaise: z.number().int().min(0).max(500_000_000).optional(),
  monthlyPaidLeaves: z
    .number()
    .min(0)
    .max(31)
    .refine((val) => Number.isInteger(val * 2), 'Paid leaves must be in 0.5 day increments.')
    .optional(),
  commissionPct: z.number().min(0).max(100).optional(),
  effectiveMonth: isoMonthSchema.optional(),
  effectiveFrom: isoDateSchema.optional(),
  changeReason: z.string().trim().max(240).nullable().optional(),
});

const markAttendanceSchema = z.object({
  employeeId: z.string().uuid('Valid employeeId is required.'),
  attendanceDate: isoDateSchema,
  status: z.enum(['PRESENT', 'HALF_DAY', 'ABSENT']),
  reason: z.string().trim().max(240).nullable().optional(),
});

const markWeeklyOffSchema = z.object({
  date: isoDateSchema,
  note: z.string().trim().max(160).optional(),
});

const attendanceQuerySchema = z.object({
  date: isoDateSchema.optional(),
});

/**
 * Admin Employee & Attendance Routes (mounted under `/api/v1/admin`, protected by `requireAdmin`).
 */
export const adminEmployeeRoutes = new Hono<AppBindings>();

adminEmployeeRoutes.get('/employees', async (c) => {
  const includeInactive = c.req.query('includeInactive') === 'true';
  const search = c.req.query('search');
  const service = new EmployeeService(c.env);
  const employees = await service.listEmployees({ includeInactive, search });

  return c.json({
    success: true,
    data: {
      items: employees,
      total: employees.length,
    },
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

adminEmployeeRoutes.get('/employees/:id', async (c) => {
  const service = new EmployeeService(c.env);
  const employee = await service.getEmployeeById(c.req.param('id'));

  return c.json({
    success: true,
    data: employee,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

adminEmployeeRoutes.get('/employees/:id/compensation-history', async (c) => {
  const service = new EmployeeService(c.env);
  const history = await service.getCompensationHistory(c.req.param('id'));

  return c.json({
    success: true,
    data: {
      items: history,
    },
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

adminEmployeeRoutes.post('/employees', async (c) => {
  const body = await parseJsonBody(c, createEmployeeSchema);
  const adminUser = c.get('adminUser');
  const service = new EmployeeService(c.env);
  const created = await service.createEmployee(body, adminUser?.id ?? null);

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

adminEmployeeRoutes.put('/employees/:id', async (c) => {
  const body = await parseJsonBody(c, updateEmployeeSchema);
  const adminUser = c.get('adminUser');
  const service = new EmployeeService(c.env);
  const updated = await service.updateEmployee(
    c.req.param('id'),
    body,
    adminUser?.id ?? null,
  );

  return c.json({
    success: true,
    data: updated,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

adminEmployeeRoutes.delete('/employees/:id', async (c) => {
  const service = new EmployeeService(c.env);
  const deactivated = await service.deactivateEmployee(c.req.param('id'));

  return c.json({
    success: true,
    data: deactivated,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

adminEmployeeRoutes.get('/attendance', async (c) => {
  const query = parseQuery(c, attendanceQuerySchema);
  const targetDate = query.date || new Date().toISOString().slice(0, 10);
  const service = new EmployeeService(c.env);
  const sheet = await service.getAttendanceSheetForDate(targetDate);

  return c.json({
    success: true,
    data: sheet,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

adminEmployeeRoutes.post('/attendance', async (c) => {
  const body = await parseJsonBody(c, markAttendanceSchema);
  const adminUser = c.get('adminUser');
  const service = new EmployeeService(c.env);
  const record = await service.markAttendance(body, adminUser?.id ?? null);

  return c.json({
    success: true,
    data: record,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

adminEmployeeRoutes.post('/attendance/weekly-off', async (c) => {
  const body = await parseJsonBody(c, markWeeklyOffSchema);
  const adminUser = c.get('adminUser');
  const service = new EmployeeService(c.env);
  const result = await service.markShopWeeklyOff(body, adminUser?.id ?? null);

  return c.json({
    success: true,
    data: result,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});
