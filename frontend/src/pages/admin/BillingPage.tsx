import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Minus,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AdminFootwearArticle,
  AdminFootwearSize,
  Invoice,
  PaymentMethod,
} from '../../../../shared/types';
import { FootwearImage } from '../../components/common/FootwearImage';
import { useEmployees } from '../../hooks/useEmployees';
import { useAdminArticles } from '../../hooks/useInventory';
import {
  useCreateReturnInvoiceMutation,
  useCreateSaleInvoiceMutation,
  useInvoices,
} from '../../hooks/useInvoices';
import { ApiClientError } from '../../services/api/client';
import { formatInr, rupeesToPaise } from '../../utils/currency';

interface CartLine {
  articleId: string;
  sizeId: string;
  articleCode: string;
  articleName: string;
  sizeLabel: string;
  unitPricePaise: number;
  maxStockQty: number;
  quantity: number;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function BillingPage() {
  const [articleSearch, setArticleSearch] = useState('');
  const [debouncedArticleSearch, setDebouncedArticleSearch] = useState('');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [debouncedInvoiceSearch, setDebouncedInvoiceSearch] = useState('');

  const [cart, setCart] = useState<CartLine[]>([]);
  const [invoiceDate, setInvoiceDate] = useState<string>(todayIso);
  const [salespersonId, setSalespersonId] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [discountRupees, setDiscountRupees] = useState<string>('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [notes, setNotes] = useState<string>('');

  const [billError, setBillError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const [receiptInvoice, setReceiptInvoice] = useState<Invoice | null>(null);
  const [returnTargetInvoice, setReturnTargetInvoice] = useState<Invoice | null>(null);
  const [returnQuantities, setReturnQuantities] = useState<Record<string, number>>({});
  const [returnDate, setReturnDate] = useState<string>(todayIso);
  const [returnPaymentMethod, setReturnPaymentMethod] = useState<PaymentMethod>('CASH');
  const [returnNotes, setReturnNotes] = useState<string>('');
  const [returnError, setReturnError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedArticleSearch(articleSearch.trim());
    }, 200);
    return () => window.clearTimeout(timer);
  }, [articleSearch]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedInvoiceSearch(invoiceSearch.trim());
    }, 200);
    return () => window.clearTimeout(timer);
  }, [invoiceSearch]);

  const articlesQuery = useAdminArticles(debouncedArticleSearch);
  const employeesQuery = useEmployees({ includeInactive: false });
  const invoicesQuery = useInvoices({
    search: debouncedInvoiceSearch || undefined,
    limit: 50,
  });

  const createSaleMutation = useCreateSaleInvoiceMutation();
  const createReturnMutation = useCreateReturnInvoiceMutation();

  const activeArticles = useMemo(
    () => (articlesQuery.data?.items ?? []).filter((a) => a.isActive),
    [articlesQuery.data],
  );
  const activeEmployees = employeesQuery.data?.items ?? [];
  const invoices = invoicesQuery.data?.items ?? [];

  useEffect(() => {
    if (!salespersonId && activeEmployees.length > 0) {
      setSalespersonId(activeEmployees[0].id);
    }
  }, [activeEmployees, salespersonId]);

  const selectedSalesperson = useMemo(
    () => activeEmployees.find((e) => e.id === salespersonId) ?? null,
    [activeEmployees, salespersonId],
  );

  const subtotalPaise = useMemo(
    () => cart.reduce((sum, line) => sum + line.unitPricePaise * line.quantity, 0),
    [cart],
  );

  const discountPaise = rupeesToPaise(discountRupees);
  const netTotalPaise = Math.max(0, subtotalPaise - discountPaise);

  const estimatedCommissionPaise = selectedSalesperson
    ? Math.round((netTotalPaise * selectedSalesperson.currentCommissionPct) / 100)
    : 0;

  // Map of originalInvoiceId -> sizeId -> already returned qty across listed RETURN invoices
  const returnedQtyByOrigInvoice = useMemo(() => {
    const map = new Map<string, Map<string, number>>();
    for (const inv of invoices) {
      if (inv.invoiceType !== 'RETURN' || !inv.originalInvoiceId) continue;
      let sizeMap = map.get(inv.originalInvoiceId);
      if (!sizeMap) {
        sizeMap = new Map<string, number>();
        map.set(inv.originalInvoiceId, sizeMap);
      }
      for (const item of inv.items) {
        sizeMap.set(item.sizeId, (sizeMap.get(item.sizeId) ?? 0) + item.quantity);
      }
    }
    return map;
  }, [invoices]);

  const addSizeToCart = (article: AdminFootwearArticle, size: AdminFootwearSize) => {
    setBillError(null);
    if (size.stockQty <= 0) return;

    setCart((prev) => {
      const existing = prev.find((line) => line.sizeId === size.id);
      if (existing) {
        if (existing.quantity >= size.stockQty) {
          setBillError(
            `Only ${size.stockQty} pair(s) of ${article.name} (${size.displayLabel}) available in stock.`,
          );
          return prev;
        }
        return prev.map((line) =>
          line.sizeId === size.id
            ? { ...line, quantity: line.quantity + 1, maxStockQty: size.stockQty }
            : line,
        );
      }

      return [
        ...prev,
        {
          articleId: article.id,
          sizeId: size.id,
          articleCode: article.articleCode,
          articleName: article.name,
          sizeLabel: size.displayLabel,
          unitPricePaise: article.sellingPricePaise,
          maxStockQty: size.stockQty,
          quantity: 1,
        },
      ];
    });
  };

  const updateCartQuantity = (sizeId: string, nextQty: number) => {
    setBillError(null);
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((l) => l.sizeId !== sizeId));
      return;
    }
    setCart((prev) =>
      prev.map((line) => {
        if (line.sizeId !== sizeId) return line;
        const capped = Math.min(nextQty, line.maxStockQty);
        return { ...line, quantity: capped };
      }),
    );
  };

  const handleCheckout = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBillError(null);
    setFeedbackBanner(null);

    if (cart.length === 0) {
      setBillError('Add at least one footwear pair to generate a bill.');
      return;
    }
    if (!salespersonId) {
      setBillError('Select a salesperson for commission attribution.');
      return;
    }
    if (discountPaise > subtotalPaise) {
      setBillError('Discount cannot exceed bill subtotal.');
      return;
    }

    try {
      const created = await createSaleMutation.mutateAsync({
        invoiceDate,
        salespersonId,
        customerName: customerName.trim() || null,
        customerPhone: customerPhone.trim() || null,
        discountPaise,
        paymentMethod,
        notes: notes.trim() || null,
        items: cart.map((line) => ({
          articleId: line.articleId,
          sizeId: line.sizeId,
          quantity: line.quantity,
        })),
      });

      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setDiscountRupees('0');
      setNotes('');
      setReceiptInvoice(created);
      setFeedbackBanner(
        `Generated ${created.invoiceNumber} (${formatInr(created.totalPaise)}) · Commission logged: ${formatInr(created.commissionAmountPaise)}.`,
      );
    } catch (err) {
      setBillError(
        err instanceof ApiClientError ? err.message : 'Unable to generate invoice.',
      );
    }
  };

  const openReturnModal = (invoice: Invoice) => {
    setReturnTargetInvoice(invoice);
    setReturnDate(todayIso());
    setReturnPaymentMethod(invoice.paymentMethod);
    setReturnNotes('');
    setReturnError(null);

    const returnedMap = returnedQtyByOrigInvoice.get(invoice.id);
    const initialQtys: Record<string, number> = {};
    for (const item of invoice.items) {
      const already = returnedMap?.get(item.sizeId) ?? 0;
      const remaining = Math.max(0, item.quantity - already);
      initialQtys[item.sizeId] = remaining > 0 ? 1 : 0;
    }
    setReturnQuantities(initialQtys);
  };

  const handleSubmitReturn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!returnTargetInvoice) return;
    setReturnError(null);

    const selectedItems = returnTargetInvoice.items
      .map((item) => ({
        articleId: item.articleId,
        sizeId: item.sizeId,
        quantity: returnQuantities[item.sizeId] ?? 0,
      }))
      .filter((item) => item.quantity > 0);

    if (selectedItems.length === 0) {
      setReturnError('Select at least 1 pair to return.');
      return;
    }

    try {
      const createdReturn = await createReturnMutation.mutateAsync({
        originalInvoiceId: returnTargetInvoice.id,
        input: {
          invoiceDate: returnDate,
          paymentMethod: returnPaymentMethod,
          notes: returnNotes.trim() || null,
          items: selectedItems,
        },
      });
      setReturnTargetInvoice(null);
      setReceiptInvoice(createdReturn);
      setFeedbackBanner(
        `Return ${createdReturn.invoiceNumber} processed. Stock restored and commission adjusted by ${formatInr(createdReturn.commissionAmountPaise)}.`,
      );
    } catch (err) {
      setReturnError(
        err instanceof ApiClientError ? err.message : 'Unable to process return.',
      );
    }
  };

  // Preview refund & negative commission inside return modal
  const returnPreview = useMemo(() => {
    if (!returnTargetInvoice) return { refundPaise: 0, negativeCommissionPaise: 0 };
    let subtotal = 0;
    for (const item of returnTargetInvoice.items) {
      const qty = returnQuantities[item.sizeId] ?? 0;
      if (qty > 0) {
        subtotal += Math.round((item.lineTotalPaise * qty) / item.quantity);
      }
    }
    const propDiscount =
      returnTargetInvoice.subtotalPaise > 0 && returnTargetInvoice.discountPaise > 0
        ? Math.round(
            (returnTargetInvoice.discountPaise * subtotal) /
              returnTargetInvoice.subtotalPaise,
          )
        : 0;
    const refundPaise = Math.max(0, subtotal - propDiscount);
    const negativeCommissionPaise = -Math.round(
      (refundPaise * returnTargetInvoice.commissionPctSnapshot) / 100,
    );
    return { refundPaise, negativeCommissionPaise };
  }, [returnTargetInvoice, returnQuantities]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          POS Billing &amp; Returns
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Generate customer bills (decrements stock atomically), lock salesperson commission snapshots, and process returns.
        </p>
      </div>

      {feedbackBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>{feedbackBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            aria-label="Dismiss notification"
            className="p-1 text-emerald-700 hover:text-emerald-950"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* POS Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Footwear Selector */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={articleSearch}
                onChange={(e) => setArticleSearch(e.target.value)}
                placeholder="Search footwear by code, name, brand, or color..."
                aria-label="Search footwear for billing"
                className="w-full min-h-[42px] pl-10 pr-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-900"
              />
            </div>
            <span className="text-xs text-slate-500 whitespace-nowrap tabular-nums">
              Tap size to add
            </span>
          </div>

          {articlesQuery.isLoading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-20 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : activeArticles.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No active footwear articles match your search.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[580px] overflow-y-auto">
              {activeArticles.map((article) => (
                <div
                  key={article.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-14 h-14 rounded-lg border border-slate-200 overflow-hidden shrink-0">
                      <FootwearImage
                        src={article.imageUrl}
                        alt={article.name}
                        compact
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-slate-900 truncate">
                        {article.name}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        <span className="font-mono text-slate-700">{article.articleCode}</span>
                        {' · '}
                        {article.brand}
                        {' · '}
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatInr(article.sellingPricePaise)}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 sm:justify-end">
                    {article.sizes.map((size) => {
                      const inCartQty =
                        cart.find((c) => c.sizeId === size.id)?.quantity ?? 0;
                      const disabled = size.stockQty <= 0 || inCartQty >= size.stockQty;
                      return (
                        <button
                          key={size.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => addSizeToCart(article, size)}
                          className={`min-h-[36px] px-2.5 py-1 rounded-md text-xs font-mono tabular-nums border transition-colors ${
                            size.stockQty <= 0
                              ? 'bg-slate-50 border-slate-200 text-slate-400 line-through cursor-not-allowed'
                              : inCartQty > 0
                                ? 'bg-slate-900 border-slate-900 text-white font-semibold'
                                : 'bg-white border-slate-300 text-slate-800 hover:border-slate-900 hover:bg-slate-50'
                          }`}
                        >
                          {size.displayLabel} ({size.stockQty})
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: Current Bill & Commission Preview */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-200">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Current Bill
            </h2>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-xs font-medium text-slate-500 hover:text-red-600"
              >
                Clear Items
              </button>
            )}
          </div>

          {billError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" aria-hidden="true" />
              <span>{billError}</span>
            </div>
          )}

          <form onSubmit={handleCheckout} className="mt-4 space-y-5">
            {cart.length === 0 ? (
              <div className="py-8 text-center border border-dashed border-slate-200 rounded-lg text-sm text-slate-500">
                Select an available footwear size on the left to start billing.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {cart.map((line) => (
                  <div
                    key={line.sizeId}
                    className="p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {line.articleName}
                      </p>
                      <p className="text-xs text-slate-500 font-mono">
                        {line.sizeLabel} · {formatInr(line.unitPricePaise)} each
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="inline-flex items-center border border-slate-300 rounded-md">
                        <button
                          type="button"
                          onClick={() =>
                            updateCartQuantity(line.sizeId, line.quantity - 1)
                          }
                          aria-label={`Decrease quantity for ${line.articleName}`}
                          className="p-1.5 text-slate-600 hover:text-slate-900"
                        >
                          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <span className="px-2.5 text-xs font-mono font-semibold tabular-nums">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={line.quantity >= line.maxStockQty}
                          onClick={() =>
                            updateCartQuantity(line.sizeId, line.quantity + 1)
                          }
                          aria-label={`Increase quantity for ${line.articleName}`}
                          className="p-1.5 text-slate-600 hover:text-slate-900 disabled:opacity-30"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <span className="w-20 text-right font-mono text-sm font-semibold tabular-nums text-slate-900">
                        {formatInr(line.unitPricePaise * line.quantity)}
                      </span>

                      <button
                        type="button"
                        onClick={() => updateCartQuantity(line.sizeId, 0)}
                        aria-label={`Remove ${line.articleName}`}
                        className="p-1 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="pos-salesperson"
                  className="block text-xs font-medium text-slate-700"
                >
                  Salesperson
                </label>
                <select
                  id="pos-salesperson"
                  required
                  value={salespersonId}
                  onChange={(e) => setSalespersonId(e.target.value)}
                  className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                >
                  <option value="" disabled>
                    Select staff...
                  </option>
                  {activeEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} ({emp.currentCommissionPct}%)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pos-date"
                  className="block text-xs font-medium text-slate-700"
                >
                  Bill Date
                </label>
                <input
                  id="pos-date"
                  type="date"
                  required
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm font-mono text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="pos-cust-name"
                  className="block text-xs font-medium text-slate-700"
                >
                  Customer Name (Optional)
                </label>
                <input
                  id="pos-cust-name"
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Walk-in Customer"
                  className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="pos-cust-phone"
                  className="block text-xs font-medium text-slate-700"
                >
                  Phone (Optional)
                </label>
                <input
                  id="pos-cust-phone"
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+91 ..."
                  className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="pos-discount"
                  className="block text-xs font-medium text-slate-700"
                >
                  Discount (₹)
                </label>
                <input
                  id="pos-discount"
                  type="number"
                  min="0"
                  step="1"
                  value={discountRupees}
                  onChange={(e) => setDiscountRupees(e.target.value)}
                  className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="pos-payment"
                  className="block text-xs font-medium text-slate-700"
                >
                  Payment Method
                </label>
                <select
                  id="pos-payment"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card</option>
                  <option value="MIXED">Mixed</option>
                </select>
              </div>
            </div>

            {/* Totals & Live Commission Preview */}
            <div className="pt-4 border-t border-slate-200 space-y-2 text-sm">
              <div className="flex justify-between text-slate-600 tabular-nums">
                <span>Subtotal</span>
                <span className="font-mono">{formatInr(subtotalPaise)}</span>
              </div>
              <div className="flex justify-between text-slate-600 tabular-nums">
                <span>Discount</span>
                <span className="font-mono">- {formatInr(discountPaise)}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-100 tabular-nums">
                <span>Net Payable</span>
                <span className="font-mono">{formatInr(netTotalPaise)}</span>
              </div>
              {selectedSalesperson && (
                <div className="flex justify-between text-xs text-slate-600 pt-1 tabular-nums">
                  <span>
                    Salesperson Commission ({selectedSalesperson.fullName} @{' '}
                    {selectedSalesperson.currentCommissionPct}%)
                  </span>
                  <span className="font-mono font-semibold text-emerald-700">
                    +{formatInr(estimatedCommissionPaise)}
                  </span>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={createSaleMutation.isPending || cart.length === 0}
              className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              {createSaleMutation.isPending
                ? 'Generating Invoice...'
                : 'Generate Bill & Deduct Stock'}
            </button>
          </form>
        </section>
      </div>

      {/* Recent Invoices & Returns History */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Recent Invoices &amp; Returns
            </h2>
            <p className="text-xs text-slate-500">
              View printable receipts or initiate a return against any sale bill.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={invoiceSearch}
              onChange={(e) => setInvoiceSearch(e.target.value)}
              placeholder="Search invoice #, customer, staff..."
              aria-label="Search recent invoices"
              className="w-full min-h-[40px] pl-10 pr-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900"
            />
          </div>
        </div>

        {invoicesQuery.isLoading ? (
          <div className="p-6 space-y-3">
            <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
          </div>
        ) : invoices.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No invoices recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Invoice</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Salesperson</th>
                  <th className="py-3 px-4">Items</th>
                  <th className="py-3 px-4 text-right">Net Amount</th>
                  <th className="py-3 px-4 text-right">Commission</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {invoices.map((inv) => {
                  const isReturn = inv.invoiceType === 'RETURN';
                  const returnedMap = returnedQtyByOrigInvoice.get(inv.id);
                  const hasRemainingReturnable =
                    !isReturn &&
                    inv.items.some(
                      (item) => item.quantity - (returnedMap?.get(item.sizeId) ?? 0) > 0,
                    );

                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="font-mono font-semibold text-slate-900">
                          {inv.invoiceNumber}
                        </p>
                        <p className="text-xs text-slate-500">
                          {isReturn ? 'Return Credit' : inv.paymentMethod}
                          {inv.customerName ? ` · ${inv.customerName}` : ''}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {inv.invoiceDate}
                      </td>
                      <td className="py-3.5 px-4 text-slate-800 whitespace-nowrap">
                        {inv.salespersonName ?? '—'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 max-w-xs">
                        {inv.items
                          .map(
                            (it) =>
                              `${it.articleCodeSnapshot} (${it.sizeLabelSnapshot}) ×${it.quantity}`,
                          )
                          .join(', ')}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          isReturn ? 'text-red-700' : 'text-slate-900'
                        }`}
                      >
                        {isReturn ? `- ${formatInr(inv.totalPaise)}` : formatInr(inv.totalPaise)}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                          inv.commissionAmountPaise < 0
                            ? 'text-red-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {inv.commissionAmountPaise >= 0
                          ? `+${formatInr(inv.commissionAmountPaise)}`
                          : formatInr(inv.commissionAmountPaise)}{' '}
                        ({inv.commissionPctSnapshot}%)
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setReceiptInvoice(inv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                          >
                            <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Receipt</span>
                          </button>
                          {hasRemainingReturnable && (
                            <button
                              type="button"
                              onClick={() => openReturnModal(inv)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100"
                            >
                              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Return</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Printable Receipt Modal */}
      {receiptInvoice && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-modal-title"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between pb-4 border-b border-slate-200">
              <div>
                <h2
                  id="receipt-modal-title"
                  className="font-display text-lg font-bold text-slate-900"
                >
                  SoleCraft Retail
                </h2>
                <p className="text-xs font-mono text-slate-600">
                  {receiptInvoice.invoiceNumber} ·{' '}
                  {receiptInvoice.invoiceType === 'RETURN' ? 'RETURN RECEIPT' : 'TAX INVOICE'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptInvoice(null)}
                aria-label="Close receipt"
                className="p-1.5 text-slate-500 hover:text-slate-900 print:hidden"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-1 text-xs text-slate-600">
              <p>
                Date: <span className="font-mono text-slate-900">{receiptInvoice.invoiceDate}</span>
              </p>
              <p>
                Salesperson:{' '}
                <span className="text-slate-900">{receiptInvoice.salespersonName ?? 'Staff'}</span>
              </p>
              {receiptInvoice.customerName && (
                <p>
                  Customer: <span className="text-slate-900">{receiptInvoice.customerName}</span>
                  {receiptInvoice.customerPhone ? ` (${receiptInvoice.customerPhone})` : ''}
                </p>
              )}
              <p>
                Payment: <span className="text-slate-900">{receiptInvoice.paymentMethod}</span>
              </p>
            </div>

            <div className="mt-4 border-t border-b border-slate-200 py-3 space-y-2 text-xs">
              {receiptInvoice.items.map((item) => (
                <div key={item.id} className="flex justify-between gap-2">
                  <div>
                    <p className="font-medium text-slate-900">{item.articleNameSnapshot}</p>
                    <p className="font-mono text-slate-500">
                      {item.articleCodeSnapshot} · {item.sizeLabelSnapshot} × {item.quantity} @{' '}
                      {formatInr(item.unitPricePaise)}
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatInr(item.lineTotalPaise)}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-1.5 text-sm tabular-nums">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono">{formatInr(receiptInvoice.subtotalPaise)}</span>
              </div>
              {receiptInvoice.discountPaise > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Discount</span>
                  <span className="font-mono">- {formatInr(receiptInvoice.discountPaise)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-slate-900 pt-2 border-t border-slate-200">
                <span>
                  {receiptInvoice.invoiceType === 'RETURN' ? 'Total Refunded' : 'Grand Total'}
                </span>
                <span className="font-mono">{formatInr(receiptInvoice.totalPaise)}</span>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
              >
                <Printer className="w-4 h-4" aria-hidden="true" />
                <span>Print Receipt</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Return / Exchange Modal */}
      {returnTargetInvoice && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="return-modal-title"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div>
                <h2
                  id="return-modal-title"
                  className="font-display text-lg font-semibold text-slate-900"
                >
                  Process Return · {returnTargetInvoice.invoiceNumber}
                </h2>
                <p className="text-xs text-slate-500">
                  Restocks returned pairs and deducts commission using original{' '}
                  {returnTargetInvoice.commissionPctSnapshot}% snapshot.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReturnTargetInvoice(null)}
                aria-label="Close return modal"
                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {returnError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" aria-hidden="true" />
                <span>{returnError}</span>
              </div>
            )}

            <form onSubmit={handleSubmitReturn} className="mt-5 space-y-4">
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {returnTargetInvoice.items.map((item) => {
                  const already =
                    returnedQtyByOrigInvoice.get(returnTargetInvoice.id)?.get(item.sizeId) ?? 0;
                  const maxReturnable = Math.max(0, item.quantity - already);
                  const qty = returnQuantities[item.sizeId] ?? 0;

                  return (
                    <div
                      key={item.id}
                      className="p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {item.articleNameSnapshot}
                        </p>
                        <p className="text-xs text-slate-500 font-mono">
                          {item.sizeLabelSnapshot} · Max returnable: {maxReturnable}
                        </p>
                      </div>
                      <input
                        type="number"
                        min={0}
                        max={maxReturnable}
                        disabled={maxReturnable === 0}
                        value={qty}
                        onChange={(e) => {
                          const val = Math.min(
                            maxReturnable,
                            Math.max(0, Number(e.target.value) || 0),
                          );
                          setReturnQuantities((prev) => ({
                            ...prev,
                            [item.sizeId]: val,
                          }));
                        }}
                        aria-label={`Return quantity for ${item.articleNameSnapshot}`}
                        className="w-20 min-h-[38px] px-2.5 py-1.5 text-sm font-mono tabular-nums text-slate-900 border border-slate-300 rounded-md"
                      />
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ret-date" className="block text-xs font-medium text-slate-700">
                    Return Date
                  </label>
                  <input
                    id="ret-date"
                    type="date"
                    required
                    value={returnDate}
                    onChange={(e) => setReturnDate(e.target.value)}
                    className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="ret-pay" className="block text-xs font-medium text-slate-700">
                    Refund Method
                  </label>
                  <select
                    id="ret-pay"
                    value={returnPaymentMethod}
                    onChange={(e) =>
                      setReturnPaymentMethod(e.target.value as PaymentMethod)
                    }
                    className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="CARD">Card</option>
                    <option value="MIXED">Mixed</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="ret-notes" className="block text-xs font-medium text-slate-700">
                  Return Reason (Optional)
                </label>
                <input
                  id="ret-notes"
                  type="text"
                  value={returnNotes}
                  onChange={(e) => setReturnNotes(e.target.value)}
                  placeholder="Size exchange / Customer return"
                  className="mt-1 w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-1 text-sm tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-600">Estimated Refund</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatInr(returnPreview.refundPaise)}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600">Commission Deduction</span>
                  <span className="font-mono font-semibold text-red-700">
                    {formatInr(returnPreview.negativeCommissionPaise)}
                  </span>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setReturnTargetInvoice(null)}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createReturnMutation.isPending}
                  className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
                >
                  {createReturnMutation.isPending ? 'Processing...' : 'Confirm Return & Restock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
