import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type {
  CommissionEntryType,
  CommissionLedgerEntry,
  CommissionPayoutStatus,
  CommissionRangePreset,
  CommissionReportResponse,
  DailyCommissionPayout,
  EmployeeCommissionSummary,
  Invoice,
  InvoiceItem,
  InvoiceType,
  PaymentMethod,
} from '../../../shared/types';

interface InvoiceRow {
  id: string;
  invoice_number: string;
  invoice_type: InvoiceType;
  original_invoice_id: string | null;
  invoice_date: string;
  customer_name: string | null;
  customer_phone: string | null;
  salesperson_id: string;
  salesperson_name: string | null;
  commission_pct_snapshot: number;
  subtotal_paise: number;
  discount_paise: number;
  total_paise: number;
  commission_amount_paise: number;
  payment_method: PaymentMethod;
  notes: string | null;
  created_by: string | null;
  created_at: string;
}

interface InvoiceItemRow {
  id: string;
  invoice_id: string;
  article_id: string;
  size_id: string;
  article_code_snapshot: string;
  article_name_snapshot: string;
  size_label_snapshot: string;
  quantity: number;
  unit_price_paise: number;
  line_discount_paise: number;
  line_total_paise: number;
}

export interface SizeVariantSnapshotRow {
  size_id: string;
  article_id: string;
  article_code: string;
  article_name: string;
  display_label: string;
  selling_price_paise: number;
  stock_qty: number;
  is_active: number;
}

interface DailyPayoutRow {
  id: string;
  employee_id: string;
  employee_code: string;
  employee_name: string;
  payout_date: string;
  sales_count: number;
  returns_count: number;
  gross_sales_paise: number;
  returns_paise: number;
  net_sales_paise: number;
  commission_earned_paise: number;
  payout_status: CommissionPayoutStatus;
  paid_at: string | null;
}

interface CommissionLedgerRow {
  id: string;
  employee_id: string;
  employee_code: string | null;
  employee_name: string | null;
  invoice_id: string;
  invoice_number: string | null;
  business_date: string;
  entry_type: CommissionEntryType;
  sale_amount_paise: number;
  commission_pct_snapshot: number;
  commission_amount_paise: number;
  payout_status: CommissionPayoutStatus;
  paid_at: string | null;
  created_at: string;
}

function mapInvoiceItem(row: InvoiceItemRow): InvoiceItem {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    articleId: row.article_id,
    sizeId: row.size_id,
    articleCodeSnapshot: row.article_code_snapshot,
    articleNameSnapshot: row.article_name_snapshot,
    sizeLabelSnapshot: row.size_label_snapshot,
    quantity: row.quantity,
    unitPricePaise: row.unit_price_paise,
    lineDiscountPaise: row.line_discount_paise,
    lineTotalPaise: row.line_total_paise,
  };
}

function mapInvoice(row: InvoiceRow, items: InvoiceItem[]): Invoice {
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    invoiceType: row.invoice_type,
    originalInvoiceId: row.original_invoice_id,
    invoiceDate: row.invoice_date,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    salespersonId: row.salesperson_id,
    salespersonName: row.salesperson_name ?? undefined,
    commissionPctSnapshot: row.commission_pct_snapshot,
    subtotalPaise: row.subtotal_paise,
    discountPaise: row.discount_paise,
    totalPaise: row.total_paise,
    commissionAmountPaise: row.commission_amount_paise,
    paymentMethod: row.payment_method,
    notes: row.notes,
    items,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

/**
 * Repository for POS Invoices, Returns, Stock Adjustments, and Commission Payouts.
 * Every query uses strictly parameterized D1 `.bind()` and atomic `db.batch()`.
 */
export class InvoiceRepository {
  constructor(private readonly db: D1Database) {}

  async getSizeVariantsByIds(sizeIds: string[]): Promise<Map<string, SizeVariantSnapshotRow>> {
    const map = new Map<string, SizeVariantSnapshotRow>();
    if (sizeIds.length === 0) return map;

    const placeholders = sizeIds.map(() => '?').join(', ');
    const result = await this.db
      .prepare(
        `SELECT s.id AS size_id,
                s.article_id,
                a.article_code,
                a.name AS article_name,
                s.display_label,
                a.selling_price_paise,
                s.stock_qty,
                a.is_active
         FROM footwear_sizes s
         INNER JOIN footwear_articles a ON a.id = s.article_id
         WHERE s.id IN (${placeholders})`,
      )
      .bind(...sizeIds)
      .all<SizeVariantSnapshotRow>();

    for (const row of result.results ?? []) {
      map.set(row.size_id, row);
    }
    return map;
  }

  async getNextInvoiceSequence(prefix: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS count FROM invoices WHERE invoice_number LIKE ?')
      .bind(`${prefix}%`)
      .first<{ count: number }>();
    return Number(row?.count ?? 0) + 1;
  }

  async getInvoiceById(id: string): Promise<Invoice | null> {
    const row = await this.db
      .prepare(
        `SELECT i.id, i.invoice_number, i.invoice_type, i.original_invoice_id,
                i.invoice_date, i.customer_name, i.customer_phone,
                i.salesperson_id, e.full_name AS salesperson_name,
                i.commission_pct_snapshot, i.subtotal_paise, i.discount_paise,
                i.total_paise, i.commission_amount_paise, i.payment_method,
                i.notes, i.created_by, i.created_at
         FROM invoices i
         LEFT JOIN employees e ON e.id = i.salesperson_id
         WHERE i.id = ?
         LIMIT 1`,
      )
      .bind(id)
      .first<InvoiceRow>();

    if (!row) return null;

    const itemsRes = await this.db
      .prepare(
        `SELECT id, invoice_id, article_id, size_id, article_code_snapshot,
                article_name_snapshot, size_label_snapshot, quantity,
                unit_price_paise, line_discount_paise, line_total_paise
         FROM invoice_items
         WHERE invoice_id = ?
         ORDER BY created_at ASC`,
      )
      .bind(id)
      .all<InvoiceItemRow>();

    return mapInvoice(row, (itemsRes.results ?? []).map(mapInvoiceItem));
  }

  async listInvoices(options: {
    startDate?: string;
    endDate?: string;
    invoiceType?: InvoiceType;
    search?: string;
    limit?: number;
  }): Promise<Invoice[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (options.startDate) {
      conditions.push('i.invoice_date >= ?');
      params.push(options.startDate);
    }
    if (options.endDate) {
      conditions.push('i.invoice_date <= ?');
      params.push(options.endDate);
    }
    if (options.invoiceType) {
      conditions.push('i.invoice_type = ?');
      params.push(options.invoiceType);
    }
    if (options.search?.trim()) {
      const pattern = `%${options.search.trim()}%`;
      conditions.push(
        '(i.invoice_number LIKE ? OR i.customer_name LIKE ? OR i.customer_phone LIKE ? OR e.full_name LIKE ?)',
      );
      params.push(pattern, pattern, pattern, pattern);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(200, Math.max(1, options.limit ?? 50));
    params.push(limit);

    const rowsRes = await this.db
      .prepare(
        `SELECT i.id, i.invoice_number, i.invoice_type, i.original_invoice_id,
                i.invoice_date, i.customer_name, i.customer_phone,
                i.salesperson_id, e.full_name AS salesperson_name,
                i.commission_pct_snapshot, i.subtotal_paise, i.discount_paise,
                i.total_paise, i.commission_amount_paise, i.payment_method,
                i.notes, i.created_by, i.created_at
         FROM invoices i
         LEFT JOIN employees e ON e.id = i.salesperson_id
         ${whereSql}
         ORDER BY i.invoice_date DESC, i.created_at DESC
         LIMIT ?`,
      )
      .bind(...params)
      .all<InvoiceRow>();

    const invoiceRows = rowsRes.results ?? [];
    if (invoiceRows.length === 0) return [];

    const itemsMap = await this.fetchItemsMap(invoiceRows.map((r) => r.id));
    return invoiceRows.map((row) =>
      mapInvoice(row, (itemsMap.get(row.id) ?? []).map(mapInvoiceItem)),
    );
  }

  async getAlreadyReturnedQtyBySize(originalInvoiceId: string): Promise<Map<string, number>> {
    const res = await this.db
      .prepare(
        `SELECT ii.size_id, SUM(ii.quantity) AS returned_qty
         FROM invoice_items ii
         INNER JOIN invoices inv ON inv.id = ii.invoice_id
         WHERE inv.invoice_type = 'RETURN'
           AND inv.original_invoice_id = ?
         GROUP BY ii.size_id`,
      )
      .bind(originalInvoiceId)
      .all<{ size_id: string; returned_qty: number }>();

    const map = new Map<string, number>();
    for (const row of res.results ?? []) {
      map.set(row.size_id, Number(row.returned_qty ?? 0));
    }
    return map;
  }

  /**
   * Executes an atomic D1 batch transaction for a SALE invoice:
   * 1. Decrements `footwear_sizes.stock_qty` (CHECK >= 0 guards against race conditions).
   * 2. Inserts `invoices` and `invoice_items`.
   * 3. Inserts `commission_ledger` (`SALE_COMMISSION`).
   * 4. Upserts `daily_commission_payouts` for `(salespersonId, invoiceDate)`.
   */
  async createSaleInvoiceAtomic(input: {
    invoiceId: string;
    invoiceNumber: string;
    invoiceDate: string;
    customerName: string | null;
    customerPhone: string | null;
    salespersonId: string;
    commissionPctSnapshot: number;
    subtotalPaise: number;
    discountPaise: number;
    totalPaise: number;
    commissionAmountPaise: number;
    paymentMethod: PaymentMethod;
    notes: string | null;
    createdBy: string | null;
    items: Array<{
      id: string;
      articleId: string;
      sizeId: string;
      articleCodeSnapshot: string;
      articleNameSnapshot: string;
      sizeLabelSnapshot: string;
      quantity: number;
      unitPricePaise: number;
      lineDiscountPaise: number;
      lineTotalPaise: number;
    }>;
  }): Promise<Invoice> {
    const nowIso = new Date().toISOString();
    const statements: D1PreparedStatement[] = [];

    for (const item of input.items) {
      statements.push(
        this.db
          .prepare(
            `UPDATE footwear_sizes
             SET stock_qty = stock_qty - ?,
                 updated_at = ?
             WHERE id = ? AND article_id = ?`,
          )
          .bind(item.quantity, nowIso, item.sizeId, item.articleId),
      );
    }

    statements.push(
      this.db
        .prepare(
          `INSERT INTO invoices (
             id, invoice_number, invoice_type, original_invoice_id, invoice_date,
             customer_name, customer_phone, salesperson_id, commission_pct_snapshot,
             subtotal_paise, discount_paise, total_paise, commission_amount_paise,
             payment_method, notes, created_by, created_at
           ) VALUES (?, ?, 'SALE', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          input.invoiceId,
          input.invoiceNumber,
          input.invoiceDate,
          input.customerName,
          input.customerPhone,
          input.salespersonId,
          input.commissionPctSnapshot,
          input.subtotalPaise,
          input.discountPaise,
          input.totalPaise,
          input.commissionAmountPaise,
          input.paymentMethod,
          input.notes,
          input.createdBy,
          nowIso,
        ),
    );

    for (const item of input.items) {
      statements.push(
        this.db
          .prepare(
            `INSERT INTO invoice_items (
               id, invoice_id, article_id, size_id, article_code_snapshot,
               article_name_snapshot, size_label_snapshot, quantity,
               unit_price_paise, line_discount_paise, line_total_paise, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            item.id,
            input.invoiceId,
            item.articleId,
            item.sizeId,
            item.articleCodeSnapshot,
            item.articleNameSnapshot,
            item.sizeLabelSnapshot,
            item.quantity,
            item.unitPricePaise,
            item.lineDiscountPaise,
            item.lineTotalPaise,
            nowIso,
          ),
      );
    }

    statements.push(
      this.db
        .prepare(
          `INSERT INTO commission_ledger (
             id, employee_id, invoice_id, business_date, entry_type,
             sale_amount_paise, commission_pct_snapshot, commission_amount_paise,
             payout_status, created_at
           ) VALUES (?, ?, ?, ?, 'SALE_COMMISSION', ?, ?, ?, 'PENDING', ?)`,
        )
        .bind(
          crypto.randomUUID(),
          input.salespersonId,
          input.invoiceId,
          input.invoiceDate,
          input.totalPaise,
          input.commissionPctSnapshot,
          input.commissionAmountPaise,
          nowIso,
        ),
      this.db
        .prepare(
          `INSERT INTO daily_commission_payouts (
             id, employee_id, payout_date, sales_count, returns_count,
             gross_sales_paise, returns_paise, net_sales_paise,
             commission_earned_paise, payout_status, paid_at, paid_by, updated_at
           ) VALUES (?, ?, ?, 1, 0, ?, 0, ?, ?, 'PENDING', NULL, NULL, ?)
           ON CONFLICT(employee_id, payout_date) DO UPDATE SET
             sales_count = daily_commission_payouts.sales_count + 1,
             gross_sales_paise = daily_commission_payouts.gross_sales_paise + excluded.gross_sales_paise,
             net_sales_paise = daily_commission_payouts.net_sales_paise + excluded.net_sales_paise,
             commission_earned_paise = daily_commission_payouts.commission_earned_paise + excluded.commission_earned_paise,
             payout_status = 'PENDING',
             paid_at = NULL,
             paid_by = NULL,
             updated_at = excluded.updated_at`,
        )
        .bind(
          crypto.randomUUID(),
          input.salespersonId,
          input.invoiceDate,
          input.totalPaise,
          input.totalPaise,
          input.commissionAmountPaise,
          nowIso,
        ),
    );

    await this.db.batch(statements);

    const created = await this.getInvoiceById(input.invoiceId);
    if (!created) {
      throw new Error('Created invoice could not be retrieved.');
    }
    return created;
  }

  /**
   * Executes an atomic D1 batch transaction for a RETURN invoice:
   * 1. Restocks returned quantities in `footwear_sizes`.
   * 2. Inserts RETURN row in `invoices` with original `commission_pct_snapshot`.
   * 3. Inserts `invoice_items` for returned items.
   * 4. Logs negative `RETURN_ADJUSTMENT` in `commission_ledger` on `returnDate`.
   * 5. Deducts commission from `daily_commission_payouts` for `(salespersonId, returnDate)`.
   */
  async createReturnInvoiceAtomic(input: {
    invoiceId: string;
    invoiceNumber: string;
    originalInvoiceId: string;
    invoiceDate: string;
    customerName: string | null;
    customerPhone: string | null;
    salespersonId: string;
    commissionPctSnapshot: number;
    subtotalPaise: number;
    discountPaise: number;
    totalPaise: number;
    negativeCommissionPaise: number;
    paymentMethod: PaymentMethod;
    notes: string | null;
    createdBy: string | null;
    items: Array<{
      id: string;
      articleId: string;
      sizeId: string;
      articleCodeSnapshot: string;
      articleNameSnapshot: string;
      sizeLabelSnapshot: string;
      quantity: number;
      unitPricePaise: number;
      lineDiscountPaise: number;
      lineTotalPaise: number;
    }>;
  }): Promise<Invoice> {
    const nowIso = new Date().toISOString();
    const statements: D1PreparedStatement[] = [];

    for (const item of input.items) {
      statements.push(
        this.db
          .prepare(
            `UPDATE footwear_sizes
             SET stock_qty = stock_qty + ?,
                 updated_at = ?
             WHERE id = ? AND article_id = ?`,
          )
          .bind(item.quantity, nowIso, item.sizeId, item.articleId),
      );
    }

    statements.push(
      this.db
        .prepare(
          `INSERT INTO invoices (
             id, invoice_number, invoice_type, original_invoice_id, invoice_date,
             customer_name, customer_phone, salesperson_id, commission_pct_snapshot,
             subtotal_paise, discount_paise, total_paise, commission_amount_paise,
             payment_method, notes, created_by, created_at
           ) VALUES (?, ?, 'RETURN', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          input.invoiceId,
          input.invoiceNumber,
          input.originalInvoiceId,
          input.invoiceDate,
          input.customerName,
          input.customerPhone,
          input.salespersonId,
          input.commissionPctSnapshot,
          input.subtotalPaise,
          input.discountPaise,
          input.totalPaise,
          input.negativeCommissionPaise,
          input.paymentMethod,
          input.notes,
          input.createdBy,
          nowIso,
        ),
    );

    for (const item of input.items) {
      statements.push(
        this.db
          .prepare(
            `INSERT INTO invoice_items (
               id, invoice_id, article_id, size_id, article_code_snapshot,
               article_name_snapshot, size_label_snapshot, quantity,
               unit_price_paise, line_discount_paise, line_total_paise, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            item.id,
            input.invoiceId,
            item.articleId,
            item.sizeId,
            item.articleCodeSnapshot,
            item.articleNameSnapshot,
            item.sizeLabelSnapshot,
            item.quantity,
            item.unitPricePaise,
            item.lineDiscountPaise,
            item.lineTotalPaise,
            nowIso,
          ),
      );
    }

    statements.push(
      this.db
        .prepare(
          `INSERT INTO commission_ledger (
             id, employee_id, invoice_id, business_date, entry_type,
             sale_amount_paise, commission_pct_snapshot, commission_amount_paise,
             payout_status, created_at
           ) VALUES (?, ?, ?, ?, 'RETURN_ADJUSTMENT', ?, ?, ?, 'PENDING', ?)`,
        )
        .bind(
          crypto.randomUUID(),
          input.salespersonId,
          input.invoiceId,
          input.invoiceDate,
          -input.totalPaise,
          input.commissionPctSnapshot,
          input.negativeCommissionPaise,
          nowIso,
        ),
      this.db
        .prepare(
          `INSERT INTO daily_commission_payouts (
             id, employee_id, payout_date, sales_count, returns_count,
             gross_sales_paise, returns_paise, net_sales_paise,
             commission_earned_paise, payout_status, paid_at, paid_by, updated_at
           ) VALUES (?, ?, ?, 0, 1, 0, ?, ?, ?, 'PENDING', NULL, NULL, ?)
           ON CONFLICT(employee_id, payout_date) DO UPDATE SET
             returns_count = daily_commission_payouts.returns_count + 1,
             returns_paise = daily_commission_payouts.returns_paise + excluded.returns_paise,
             net_sales_paise = daily_commission_payouts.net_sales_paise + excluded.net_sales_paise,
             commission_earned_paise = daily_commission_payouts.commission_earned_paise + excluded.commission_earned_paise,
             payout_status = 'PENDING',
             paid_at = NULL,
             paid_by = NULL,
             updated_at = excluded.updated_at`,
        )
        .bind(
          crypto.randomUUID(),
          input.salespersonId,
          input.invoiceDate,
          input.totalPaise,
          -input.totalPaise,
          input.negativeCommissionPaise,
          nowIso,
        ),
    );

    await this.db.batch(statements);

    const created = await this.getInvoiceById(input.invoiceId);
    if (!created) {
      throw new Error('Created return invoice could not be retrieved.');
    }
    return created;
  }

  async getCommissionReport(
    startDate: string,
    endDate: string,
    rangePreset: CommissionRangePreset,
  ): Promise<CommissionReportResponse> {
    const [payoutsRes, entriesRes] = await Promise.all([
      this.db
        .prepare(
          `SELECT d.id, d.employee_id, e.employee_code, e.full_name AS employee_name,
                  d.payout_date, d.sales_count, d.returns_count,
                  d.gross_sales_paise, d.returns_paise, d.net_sales_paise,
                  d.commission_earned_paise, d.payout_status, d.paid_at
           FROM daily_commission_payouts d
           INNER JOIN employees e ON e.id = d.employee_id
           WHERE d.payout_date >= ? AND d.payout_date <= ?
           ORDER BY d.payout_date DESC, e.full_name ASC`,
        )
        .bind(startDate, endDate)
        .all<DailyPayoutRow>(),
      this.db
        .prepare(
          `SELECT cl.id, cl.employee_id, e.employee_code, e.full_name AS employee_name,
                  cl.invoice_id, inv.invoice_number, cl.business_date, cl.entry_type,
                  cl.sale_amount_paise, cl.commission_pct_snapshot,
                  cl.commission_amount_paise, cl.payout_status, cl.paid_at, cl.created_at
           FROM commission_ledger cl
           INNER JOIN employees e ON e.id = cl.employee_id
           LEFT JOIN invoices inv ON inv.id = cl.invoice_id
           WHERE cl.business_date >= ? AND cl.business_date <= ?
           ORDER BY cl.business_date DESC, cl.created_at DESC
           LIMIT 200`,
        )
        .bind(startDate, endDate)
        .all<CommissionLedgerRow>(),
    ]);

    const dailyPayouts: DailyCommissionPayout[] = (payoutsRes.results ?? []).map((row) => ({
      id: row.id,
      employeeId: row.employee_id,
      employeeCode: row.employee_code,
      employeeName: row.employee_name,
      payoutDate: row.payout_date,
      salesCount: row.sales_count,
      returnsCount: row.returns_count,
      grossSalesPaise: row.gross_sales_paise,
      returnsPaise: row.returns_paise,
      netSalesPaise: row.net_sales_paise,
      commissionEarnedPaise: row.commission_earned_paise,
      payoutStatus: row.payout_status,
      paidAt: row.paid_at,
    }));

    const entries: CommissionLedgerEntry[] = (entriesRes.results ?? []).map((row) => ({
      id: row.id,
      employeeId: row.employee_id,
      employeeCode: row.employee_code ?? undefined,
      employeeName: row.employee_name ?? undefined,
      invoiceId: row.invoice_id,
      invoiceNumber: row.invoice_number ?? undefined,
      businessDate: row.business_date,
      entryType: row.entry_type,
      saleAmountPaise: row.sale_amount_paise,
      commissionPctSnapshot: row.commission_pct_snapshot,
      commissionAmountPaise: row.commission_amount_paise,
      payoutStatus: row.payout_status,
      paidAt: row.paid_at,
      createdAt: row.created_at,
    }));

    const byEmployeeMap = new Map<string, EmployeeCommissionSummary>();
    let netSalesPaise = 0;
    let totalCommissionPaise = 0;
    let paidCommissionPaise = 0;
    let pendingCommissionPaise = 0;

    for (const row of dailyPayouts) {
      netSalesPaise += row.netSalesPaise;
      totalCommissionPaise += row.commissionEarnedPaise;
      if (row.payoutStatus === 'PAID') {
        paidCommissionPaise += row.commissionEarnedPaise;
      } else {
        pendingCommissionPaise += row.commissionEarnedPaise;
      }

      let empSummary = byEmployeeMap.get(row.employeeId);
      if (!empSummary) {
        empSummary = {
          employeeId: row.employeeId,
          employeeCode: row.employeeCode,
          employeeName: row.employeeName,
          salesCount: 0,
          returnsCount: 0,
          grossSalesPaise: 0,
          returnsTotalPaise: 0,
          netSalesPaise: 0,
          commissionEarnedPaise: 0,
          commissionPaidPaise: 0,
          commissionPendingPaise: 0,
        };
        byEmployeeMap.set(row.employeeId, empSummary);
      }

      empSummary.salesCount += row.salesCount;
      empSummary.returnsCount += row.returnsCount;
      empSummary.grossSalesPaise += row.grossSalesPaise;
      empSummary.returnsTotalPaise += row.returnsPaise;
      empSummary.netSalesPaise += row.netSalesPaise;
      empSummary.commissionEarnedPaise += row.commissionEarnedPaise;
      if (row.payoutStatus === 'PAID') {
        empSummary.commissionPaidPaise += row.commissionEarnedPaise;
      } else {
        empSummary.commissionPendingPaise += row.commissionEarnedPaise;
      }
    }

    const byEmployee = Array.from(byEmployeeMap.values()).sort(
      (a, b) => b.commissionEarnedPaise - a.commissionEarnedPaise,
    );

    return {
      rangePreset,
      startDate,
      endDate,
      totals: {
        netSalesPaise,
        totalCommissionPaise,
        paidCommissionPaise,
        pendingCommissionPaise,
      },
      byEmployee,
      dailyPayouts,
      entries,
    };
  }

  async markCommissionPayoutPaid(input: {
    employeeId: string;
    startDate: string;
    endDate: string;
    paidBy: string | null;
  }): Promise<{ updatedCount: number; paidAt: string }> {
    const nowIso = new Date().toISOString();

    const [payoutRes] = await this.db.batch([
      this.db
        .prepare(
          `UPDATE daily_commission_payouts
           SET payout_status = 'PAID',
               paid_at = ?,
               paid_by = ?,
               updated_at = ?
           WHERE employee_id = ?
             AND payout_date >= ?
             AND payout_date <= ?
             AND payout_status != 'PAID'`,
        )
        .bind(
          nowIso,
          input.paidBy,
          nowIso,
          input.employeeId,
          input.startDate,
          input.endDate,
        ),
      this.db
        .prepare(
          `UPDATE commission_ledger
           SET payout_status = 'PAID',
               paid_at = ?
           WHERE employee_id = ?
             AND business_date >= ?
             AND business_date <= ?
             AND payout_status != 'PAID'`,
        )
        .bind(nowIso, input.employeeId, input.startDate, input.endDate),
    ]);

    return {
      updatedCount: Number(payoutRes.meta?.changes ?? 0),
      paidAt: nowIso,
    };
  }

  private async fetchItemsMap(invoiceIds: string[]): Promise<Map<string, InvoiceItemRow[]>> {
    const map = new Map<string, InvoiceItemRow[]>();
    if (invoiceIds.length === 0) return map;

    const chunkSize = 80;
    for (let i = 0; i < invoiceIds.length; i += chunkSize) {
      const chunk = invoiceIds.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '?').join(', ');
      const res = await this.db
        .prepare(
          `SELECT id, invoice_id, article_id, size_id, article_code_snapshot,
                  article_name_snapshot, size_label_snapshot, quantity,
                  unit_price_paise, line_discount_paise, line_total_paise
           FROM invoice_items
           WHERE invoice_id IN (${placeholders})
           ORDER BY created_at ASC`,
        )
        .bind(...chunk)
        .all<InvoiceItemRow>();

      for (const row of res.results ?? []) {
        const list = map.get(row.invoice_id);
        if (list) list.push(row);
        else map.set(row.invoice_id, [row]);
      }
    }

    return map;
  }
}
