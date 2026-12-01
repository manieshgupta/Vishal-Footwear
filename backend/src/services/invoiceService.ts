import type {
  CommissionRangePreset,
  CommissionReportResponse,
  CreateReturnInvoiceInput,
  CreateSaleInvoiceInput,
  Invoice,
  InvoiceType,
  MarkCommissionPayoutInput,
} from '../../../shared/types';
import { EmployeeRepository } from '../repositories/employeeRepository';
import { InvoiceRepository } from '../repositories/invoiceRepository';
import type { Env } from '../types/env';
import { AppError, notFoundError, validationError } from '../utils/errors';

export class InvoiceService {
  private readonly invoiceRepo: InvoiceRepository;
  private readonly employeeRepo: EmployeeRepository;

  constructor(env: Env) {
    this.invoiceRepo = new InvoiceRepository(env.DB);
    this.employeeRepo = new EmployeeRepository(env.DB);
  }

  async listInvoices(options: {
    startDate?: string;
    endDate?: string;
    invoiceType?: InvoiceType;
    search?: string;
    limit?: number;
  }): Promise<Invoice[]> {
    return this.invoiceRepo.listInvoices(options);
  }

  async getInvoiceById(id: string): Promise<Invoice> {
    const invoice = await this.invoiceRepo.getInvoiceById(id);
    if (!invoice) {
      throw notFoundError('Invoice not found.');
    }
    return invoice;
  }

  /**
   * Generates a SALE invoice inside an atomic D1 batch:
   * - Validates active salesperson and snapshots their `currentCommissionPct`.
   * - Validates stock availability for every footwear size variant and decrements `stock_qty`.
   * - Computes `commissionAmountPaise = Math.round((netTotalPaise * commissionPctSnapshot) / 100)`.
   * - Inserts invoice, line items, commission ledger entry, and upserts `daily_commission_payouts`.
   */
  async createSaleInvoice(
    input: CreateSaleInvoiceInput,
    adminUserId: string | null,
  ): Promise<Invoice> {
    const salesperson = await this.employeeRepo.getEmployeeById(input.salespersonId);
    if (!salesperson || !salesperson.isActive) {
      throw validationError('Selected salesperson must be an active employee.');
    }

    if (input.invoiceDate < salesperson.joiningDate) {
      throw validationError(
        `Invoice date cannot be earlier than ${salesperson.fullName}'s joining date (${salesperson.joiningDate}).`,
      );
    }

    // Merge duplicate sizeId lines if passed twice in the same payload
    const consolidatedLines = this.consolidateSaleLines(input.items);
    const sizeIds = consolidatedLines.map((line) => line.sizeId);
    const variantsMap = await this.invoiceRepo.getSizeVariantsByIds(sizeIds);

    let subtotalPaise = 0;
    const preparedItems: Array<{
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
    }> = [];

    for (const line of consolidatedLines) {
      const variant = variantsMap.get(line.sizeId);
      if (!variant || variant.article_id !== line.articleId) {
        throw notFoundError('One or more selected footwear variants do not exist.');
      }

      if (variant.stock_qty < line.quantity) {
        throw new AppError(
          409,
          'INSUFFICIENT_STOCK',
          `Insufficient stock for ${variant.article_name} (${variant.display_label}). Available: ${variant.stock_qty}, requested: ${line.quantity}.`,
        );
      }

      const unitPricePaise =
        line.unitPricePaise !== undefined
          ? line.unitPricePaise
          : variant.selling_price_paise;
      const lineGrossPaise = unitPricePaise * line.quantity;
      const lineDiscountPaise = line.lineDiscountPaise ?? 0;

      if (lineDiscountPaise > lineGrossPaise) {
        throw validationError(
          `Line discount for ${variant.article_name} cannot exceed line subtotal.`,
        );
      }

      const lineTotalPaise = lineGrossPaise - lineDiscountPaise;
      subtotalPaise += lineTotalPaise;

      preparedItems.push({
        id: crypto.randomUUID(),
        articleId: variant.article_id,
        sizeId: variant.size_id,
        articleCodeSnapshot: variant.article_code,
        articleNameSnapshot: variant.article_name,
        sizeLabelSnapshot: variant.display_label,
        quantity: line.quantity,
        unitPricePaise,
        lineDiscountPaise,
        lineTotalPaise,
      });
    }

    const billDiscountPaise = input.discountPaise ?? 0;
    if (billDiscountPaise > subtotalPaise) {
      throw validationError('Invoice discount cannot exceed item subtotal.');
    }

    const totalPaise = subtotalPaise - billDiscountPaise;
    const commissionPctSnapshot = salesperson.currentCommissionPct;
    const commissionAmountPaise = Math.round(
      (totalPaise * commissionPctSnapshot) / 100,
    );

    const monthTag = input.invoiceDate.slice(0, 7).replace('-', '');
    const prefix = `INV-${monthTag}-`;
    const seq = await this.invoiceRepo.getNextInvoiceSequence(prefix);
    const randomSuffix = crypto.randomUUID().slice(0, 4).toUpperCase();
    const invoiceNumber = `${prefix}${String(seq).padStart(4, '0')}-${randomSuffix}`;

    try {
      return await this.invoiceRepo.createSaleInvoiceAtomic({
        invoiceId: crypto.randomUUID(),
        invoiceNumber,
        invoiceDate: input.invoiceDate,
        customerName: input.customerName?.trim() || null,
        customerPhone: input.customerPhone?.trim() || null,
        salespersonId: salesperson.id,
        commissionPctSnapshot,
        subtotalPaise,
        discountPaise: billDiscountPaise,
        totalPaise,
        commissionAmountPaise,
        paymentMethod: input.paymentMethod,
        notes: input.notes?.trim() || null,
        createdBy: adminUserId,
        items: preparedItems,
      });
    } catch (err) {
      // Catch D1 CHECK (stock_qty >= 0) failure on concurrent checkout race
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('CHECK constraint failed') && msg.includes('stock_qty')) {
        throw new AppError(
          409,
          'INSUFFICIENT_STOCK',
          'Stock changed concurrently before checkout completed. Please refresh inventory and retry.',
        );
      }
      throw err;
    }
  }

  /**
   * Processes a RETURN invoice referencing an original SALE invoice:
   * - Verifies remaining returnable quantity per item (preventing over-returns).
   * - Restocks returned quantities back into `footwear_sizes`.
   * - Uses the original invoice's `commission_pct_snapshot` and allocates bill-level
   *   discount proportionally so returned net value & negative commission are exact.
   * - Deducts the negative commission from `daily_commission_payouts` on `input.invoiceDate`.
   */
  async createReturnInvoice(
    originalInvoiceId: string,
    input: CreateReturnInvoiceInput,
    adminUserId: string | null,
  ): Promise<Invoice> {
    const original = await this.invoiceRepo.getInvoiceById(originalInvoiceId);
    if (!original) {
      throw notFoundError('Original sale invoice not found.');
    }

    if (original.invoiceType !== 'SALE') {
      throw validationError('Returns can only be created against a SALE invoice.');
    }

    if (input.invoiceDate < original.invoiceDate) {
      throw validationError(
        `Return date (${input.invoiceDate}) cannot be earlier than original invoice date (${original.invoiceDate}).`,
      );
    }

    const alreadyReturnedBySize =
      await this.invoiceRepo.getAlreadyReturnedQtyBySize(original.id);

    const originalBySize = new Map(original.items.map((item) => [item.sizeId, item]));

    // Consolidate duplicate lines in return request
    const qtyBySize = new Map<string, { articleId: string; quantity: number }>();
    for (const line of input.items) {
      const existing = qtyBySize.get(line.sizeId);
      if (existing) {
        existing.quantity += line.quantity;
      } else {
        qtyBySize.set(line.sizeId, {
          articleId: line.articleId,
          quantity: line.quantity,
        });
      }
    }

    let returnSubtotalPaise = 0;
    const preparedItems: Array<{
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
    }> = [];

    for (const [sizeId, reqLine] of qtyBySize.entries()) {
      const origItem = originalBySize.get(sizeId);
      if (!origItem || origItem.articleId !== reqLine.articleId) {
        throw validationError(
          'Returned item does not belong to the referenced original invoice.',
        );
      }

      const alreadyReturned = alreadyReturnedBySize.get(sizeId) ?? 0;
      const remainingReturnable = origItem.quantity - alreadyReturned;

      if (reqLine.quantity > remainingReturnable) {
        throw validationError(
          `Cannot return ${reqLine.quantity} of ${origItem.articleNameSnapshot} (${origItem.sizeLabelSnapshot}). Remaining returnable quantity: ${remainingReturnable}.`,
        );
      }

      // Proportional line net value from original item
      const lineNetPaise = Math.round(
        (origItem.lineTotalPaise * reqLine.quantity) / origItem.quantity,
      );
      const lineDiscPaise = Math.round(
        (origItem.lineDiscountPaise * reqLine.quantity) / origItem.quantity,
      );
      returnSubtotalPaise += lineNetPaise;

      preparedItems.push({
        id: crypto.randomUUID(),
        articleId: origItem.articleId,
        sizeId: origItem.sizeId,
        articleCodeSnapshot: origItem.articleCodeSnapshot,
        articleNameSnapshot: origItem.articleNameSnapshot,
        sizeLabelSnapshot: origItem.sizeLabelSnapshot,
        quantity: reqLine.quantity,
        unitPricePaise: origItem.unitPricePaise,
        lineDiscountPaise: lineDiscPaise,
        lineTotalPaise: lineNetPaise,
      });
    }

    // Proportionally allocate any invoice-level discount from original bill
    const proportionalDiscountPaise =
      original.subtotalPaise > 0 && original.discountPaise > 0
        ? Math.round((original.discountPaise * returnSubtotalPaise) / original.subtotalPaise)
        : 0;

    const returnTotalPaise = Math.max(0, returnSubtotalPaise - proportionalDiscountPaise);
    const commissionPctSnapshot = original.commissionPctSnapshot;
    const negativeCommissionPaise = -Math.round(
      (returnTotalPaise * commissionPctSnapshot) / 100,
    );

    const salespersonId = input.salespersonId || original.salespersonId;
    const monthTag = input.invoiceDate.slice(0, 7).replace('-', '');
    const prefix = `RET-${monthTag}-`;
    const seq = await this.invoiceRepo.getNextInvoiceSequence(prefix);
    const randomSuffix = crypto.randomUUID().slice(0, 4).toUpperCase();
    const invoiceNumber = `${prefix}${String(seq).padStart(4, '0')}-${randomSuffix}`;

    return this.invoiceRepo.createReturnInvoiceAtomic({
      invoiceId: crypto.randomUUID(),
      invoiceNumber,
      originalInvoiceId: original.id,
      invoiceDate: input.invoiceDate,
      customerName:
        input.customerName !== undefined
          ? input.customerName?.trim() || null
          : original.customerName,
      customerPhone:
        input.customerPhone !== undefined
          ? input.customerPhone?.trim() || null
          : original.customerPhone,
      salespersonId,
      commissionPctSnapshot,
      subtotalPaise: returnSubtotalPaise,
      discountPaise: proportionalDiscountPaise,
      totalPaise: returnTotalPaise,
      negativeCommissionPaise,
      paymentMethod: input.paymentMethod,
      notes: input.notes?.trim() || `Return against ${original.invoiceNumber}`,
      createdBy: adminUserId,
      items: preparedItems,
    });
  }

  async getCommissionReport(
    startDate: string,
    endDate: string,
    rangePreset: CommissionRangePreset = 'CUSTOM',
  ): Promise<CommissionReportResponse> {
    if (startDate > endDate) {
      throw validationError('startDate cannot be after endDate.');
    }
    return this.invoiceRepo.getCommissionReport(startDate, endDate, rangePreset);
  }

  async markCommissionPayoutPaid(
    input: MarkCommissionPayoutInput,
    adminUserId: string | null,
  ): Promise<{ updatedCount: number; paidAt: string }> {
    const start = input.payoutDate || input.startDate;
    const end = input.payoutDate || input.endDate;

    if (start > end) {
      throw validationError('Invalid payout date range.');
    }

    await this.employeeRepo.getEmployeeById(input.employeeId).then((emp) => {
      if (!emp) throw notFoundError('Employee not found.');
    });

    return this.invoiceRepo.markCommissionPayoutPaid({
      employeeId: input.employeeId,
      startDate: start,
      endDate: end,
      paidBy: adminUserId,
    });
  }

  private consolidateSaleLines(items: CreateSaleInvoiceInput['items']) {
    const bySize = new Map<string, CreateSaleInvoiceInput['items'][number]>();
    for (const item of items) {
      const existing = bySize.get(item.sizeId);
      if (existing) {
        if (existing.articleId !== item.articleId) {
          throw validationError('Mismatched articleId for identical sizeId.');
        }
        existing.quantity += item.quantity;
        existing.lineDiscountPaise =
          (existing.lineDiscountPaise ?? 0) + (item.lineDiscountPaise ?? 0);
      } else {
        bySize.set(item.sizeId, { ...item });
      }
    }
    return Array.from(bySize.values());
  }
}
