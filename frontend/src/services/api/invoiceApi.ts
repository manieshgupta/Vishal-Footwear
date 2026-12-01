import type {
  CommissionRangePreset,
  CommissionReportResponse,
  CreateReturnInvoiceInput,
  CreateSaleInvoiceInput,
  Invoice,
  InvoiceType,
  MarkCommissionPayoutInput,
} from '../../../../shared/types';
import { apiRequest } from './client';

export function fetchInvoices(options: {
  startDate?: string;
  endDate?: string;
  invoiceType?: InvoiceType;
  search?: string;
  limit?: number;
} = {}): Promise<{ items: Invoice[]; total: number }> {
  const params = new URLSearchParams();
  if (options.startDate) params.set('startDate', options.startDate);
  if (options.endDate) params.set('endDate', options.endDate);
  if (options.invoiceType) params.set('invoiceType', options.invoiceType);
  if (options.search?.trim()) params.set('search', options.search.trim());
  if (options.limit) params.set('limit', String(options.limit));
  const query = params.toString();

  return apiRequest<{ items: Invoice[]; total: number }>(
    `/admin/invoices${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
}

export function createSaleInvoice(input: CreateSaleInvoiceInput): Promise<Invoice> {
  return apiRequest<Invoice>('/admin/invoices', {
    method: 'POST',
    body: input,
  });
}

export function createReturnInvoice(
  originalInvoiceId: string,
  input: CreateReturnInvoiceInput,
): Promise<Invoice> {
  return apiRequest<Invoice>(
    `/admin/invoices/${encodeURIComponent(originalInvoiceId)}/return`,
    {
      method: 'POST',
      body: input,
    },
  );
}

export function fetchCommissionReport(options: {
  startDate: string;
  endDate: string;
  rangePreset: CommissionRangePreset;
}): Promise<CommissionReportResponse> {
  const params = new URLSearchParams({
    startDate: options.startDate,
    endDate: options.endDate,
    rangePreset: options.rangePreset,
  });

  return apiRequest<CommissionReportResponse>(
    `/admin/commissions?${params.toString()}`,
    { method: 'GET' },
  );
}

export function markCommissionPayoutPaid(
  input: MarkCommissionPayoutInput,
): Promise<{ updatedCount: number; paidAt: string }> {
  return apiRequest<{ updatedCount: number; paidAt: string }>(
    '/admin/commissions/payout',
    {
      method: 'PATCH',
      body: input,
    },
  );
}
