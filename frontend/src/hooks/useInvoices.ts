import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CommissionRangePreset,
  CreateReturnInvoiceInput,
  CreateSaleInvoiceInput,
  InvoiceType,
  MarkCommissionPayoutInput,
} from '../../../shared/types';
import {
  createReturnInvoice,
  createSaleInvoice,
  fetchCommissionReport,
  fetchInvoices,
  markCommissionPayoutPaid,
} from '../services/api/invoiceApi';

export function useInvoices(options: {
  startDate?: string;
  endDate?: string;
  invoiceType?: InvoiceType;
  search?: string;
  limit?: number;
} = {}) {
  return useQuery({
    queryKey: ['admin', 'invoices', options],
    queryFn: () => fetchInvoices(options),
    staleTime: 10_000,
  });
}

export function useCreateSaleInvoiceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSaleInvoiceInput) => createSaleInvoice(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'commissions'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'articles'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
    },
  });
}

export function useCreateReturnInvoiceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      originalInvoiceId,
      input,
    }: {
      originalInvoiceId: string;
      input: CreateReturnInvoiceInput;
    }) => createReturnInvoice(originalInvoiceId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'commissions'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'articles'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
    },
  });
}

export function useCommissionReport(options: {
  startDate: string;
  endDate: string;
  rangePreset: CommissionRangePreset;
}) {
  return useQuery({
    queryKey: ['admin', 'commissions', options],
    queryFn: () => fetchCommissionReport(options),
    enabled:
      /^\d{4}-\d{2}-\d{2}$/.test(options.startDate) &&
      /^\d{4}-\d{2}-\d{2}$/.test(options.endDate) &&
      options.startDate <= options.endDate,
    staleTime: 10_000,
  });
}

export function useMarkCommissionPayoutMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: MarkCommissionPayoutInput) => markCommissionPayoutPaid(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'commissions'] });
    },
  });
}
