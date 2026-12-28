import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { extractApiError } from '../../../lib/apiClient';
import { formatPaiseToINR, parseRupeesToPaise } from '../../billing/utils/billingCalculations';
import { useProductStore } from '../../products/store/useProductStore';
import { getTodayDateKey } from '../../reports/utils/dateRangeUtils';
import { purchasesApi } from '../api/purchasesApi';
import { createPurchaseFormSchema } from '../schemas/purchaseSchemas';
import { calculatePurchaseTotals } from '../utils/purchaseCalculations';

interface DraftLine {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  currentStock: number;
  quantity: string;
  unitPriceRupees: string;
  taxRatePercent: number;
}

interface CreatePurchaseModalProps {
  createdBy: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

const paiseToInputString = (paise: number): string =>
  (Math.round(paise) / 100).toFixed(2).replace(/\.00$/, '');

export function CreatePurchaseModal({ onClose, onSuccess }: CreatePurchaseModalProps) {
  const products = useProductStore((s) => s.products);
  const fetchProducts = useProductStore((s) => s.fetchProducts);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    void fetchProducts({ status: 'ACTIVE', page: 1, limit: 100, sortBy: 'name', sortOrder: 'asc' });
  }, [fetchProducts]);

  const activeProducts = useMemo(() => products.filter((p) => p.status === 'Active'), [products]);

  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [supplierEmail, setSupplierEmail] = useState('');
  const [supplierInvoiceRef, setSupplierInvoiceRef] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(getTodayDateKey());
  const [discountInput, setDiscountInput] = useState('');
  const [amountPaidInput, setAmountPaidInput] = useState('');
  const [initialStatus, setInitialStatus] = useState<'Pending' | 'Draft'>('Pending');
  const [notes, setNotes] = useState('');

  const [productSearch, setProductSearch] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [lineNotice, setLineNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const matchingProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return activeProducts
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
      .slice(0, 6);
  }, [activeProducts, productSearch]);

  const parsedLines = useMemo(
    () =>
      lines.map((line) => {
        const qty = Number(line.quantity);
        const unitPaise = parseRupeesToPaise(line.unitPriceRupees);
        return {
          ...line,
          parsedQty: Number.isInteger(qty) && qty > 0 ? qty : 0,
          parsedUnitPaise: unitPaise !== null && unitPaise >= 0 ? unitPaise : 0,
        };
      }),
    [lines],
  );

  const parsedDiscountPaise = useMemo(
    () => parseRupeesToPaise(discountInput) ?? 0,
    [discountInput],
  );
  const parsedAmountPaidPaise = useMemo(
    () => parseRupeesToPaise(amountPaidInput) ?? 0,
    [amountPaidInput],
  );

  const totals = useMemo(
    () =>
      calculatePurchaseTotals(
        parsedLines.map((l) => ({
          quantityOrdered: l.parsedQty,
          unitPurchasePricePaise: l.parsedUnitPaise,
          taxRatePercent: l.taxRatePercent,
        })),
        parsedDiscountPaise,
      ),
    [parsedLines, parsedDiscountPaise],
  );

  const handleAddProduct = (productId: string) => {
    const product = activeProducts.find((p) => p.id === productId);
    if (!product) return;
    setErrorMessage(null);

    const existingIndex = lines.findIndex((l) => l.productId === productId);
    if (existingIndex >= 0) {
      setLines((prev) =>
        prev.map((l, idx) =>
          idx === existingIndex
            ? { ...l, quantity: String((Math.max(0, Number(l.quantity)) || 0) + 1) }
            : l,
        ),
      );
      setLineNotice(`Merged +1 ${product.unit} into existing line for "${product.name}".`);
      return;
    }

    setLineNotice(null);
    setLines((prev) => [
      ...prev,
      {
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        unit: product.unit,
        currentStock: product.availableStock,
        quantity: '1',
        unitPriceRupees: paiseToInputString(product.purchasePricePaise),
        taxRatePercent: product.taxRatePercent,
      },
    ]);
  };

  const handleUpdateLine = (
    productId: string,
    patch: Partial<Pick<DraftLine, 'quantity' | 'unitPriceRupees'>>,
  ) => {
    setErrorMessage(null);
    setLines((prev) => prev.map((l) => (l.productId === productId ? { ...l, ...patch } : l)));
  };

  const handleRemoveLine = (productId: string) => {
    setLines((prev) => prev.filter((l) => l.productId !== productId));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFieldErrors({});
    setErrorMessage(null);

    const parsed = createPurchaseFormSchema.safeParse({
      supplierName,
      supplierPhone,
      supplierEmail,
      supplierInvoiceRef,
      purchaseDate,
      discount: discountInput,
      amountPaid: amountPaidInput,
      initialStatus,
      notes,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Please check the purchase form.');
      return;
    }

    if (lines.length === 0) {
      setErrorMessage('Add at least one product line item before creating the purchase.');
      return;
    }

    const validatedLines = [];
    for (const line of lines) {
      const qtyNum = Number(line.quantity);
      if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
        setErrorMessage(`Quantity for "${line.productName}" must be a positive whole number.`);
        return;
      }
      const pricePaise = parseRupeesToPaise(line.unitPriceRupees);
      if (pricePaise === null || pricePaise < 0) {
        setErrorMessage(`Enter a valid non-negative purchase price for "${line.productName}".`);
        return;
      }
      validatedLines.push({
        productId: line.productId,
        productName: line.productName,
        sku: line.sku,
        unit: line.unit,
        quantityOrdered: qtyNum,
        unitPurchasePricePaise: pricePaise,
        taxRatePercent: line.taxRatePercent,
      });
    }

    const discountPaise = parseRupeesToPaise(parsed.data.discount) ?? 0;
    const amountPaidPaise = parseRupeesToPaise(parsed.data.amountPaid) ?? 0;
    const checkTotals = calculatePurchaseTotals(validatedLines, discountPaise);

    if (discountPaise > checkTotals.subtotalPaise) {
      setErrorMessage('Discount cannot exceed the purchase subtotal.');
      return;
    }
    if (amountPaidPaise > checkTotals.grandTotalPaise) {
      setErrorMessage('Amount paid cannot exceed the purchase grand total.');
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await purchasesApi.createPurchase({
        supplierName: parsed.data.supplierName,
        supplierPhone: parsed.data.supplierPhone,
        supplierEmail: parsed.data.supplierEmail,
        supplierInvoiceRef: parsed.data.supplierInvoiceRef,
        purchaseDate: parsed.data.purchaseDate,
        discountPaise,
        amountPaidPaise,
        initialStatus: parsed.data.initialStatus,
        notes: parsed.data.notes,
        items: validatedLines.map((l) => ({
          productId: l.productId,
          quantityOrdered: l.quantityOrdered,
          unitPurchasePricePaise: l.unitPurchasePricePaise,
        })),
      });

      onSuccess(
        `Created ${created.purchaseReference} (${created.stockStatus}). Stock will increase only when received.`,
      );
      onClose();
    } catch (err) {
      setErrorMessage(extractApiError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-light-inverse-surface/40 flex items-center justify-center p-gutter-md"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-purchase-title"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-lg max-w-4xl w-full max-h-[92vh] overflow-y-auto flex flex-col"
      >
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-sm sticky top-0 bg-light-surface z-10">
          <div>
            <h2
              id="create-purchase-title"
              className="font-headline text-headline-sm text-light-on-surface"
            >
              Create Purchase / Stock Inward Order
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Stock is added to inventory only when quantities are explicitly received.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close purchase modal"
            className="w-8 h-8 rounded inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="p-gutter-lg flex flex-col gap-gutter-lg"
        >
          {errorMessage && (
            <div
              role="alert"
              className="px-gutter-md py-gutter-sm rounded bg-light-error-container border border-light-outline-variant text-light-on-error-container font-body text-body-sm"
            >
              {errorMessage}
            </div>
          )}

          {/* Supplier Information */}
          <fieldset className="flex flex-col gap-gutter-sm">
            <legend className="font-title text-title-md text-light-on-surface mb-1">
              Supplier Details
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="po-supplier-name"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Supplier Name <span className="text-light-error">*</span>
                </label>
                <input
                  id="po-supplier-name"
                  type="text"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="e.g. Sri Venkateshwara Oil Mills"
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                />
                {fieldErrors.supplierName && (
                  <span className="font-body text-body-sm text-light-error">
                    {fieldErrors.supplierName}
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="po-supplier-phone"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Supplier Phone <span className="text-light-error">*</span>
                </label>
                <input
                  id="po-supplier-phone"
                  type="tel"
                  value={supplierPhone}
                  onChange={(e) => setSupplierPhone(e.target.value)}
                  placeholder="9845099881"
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-mono text-mono-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                />
                {fieldErrors.supplierPhone && (
                  <span className="font-body text-body-sm text-light-error">
                    {fieldErrors.supplierPhone}
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="po-supplier-email"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Supplier Email{' '}
                  <span className="text-light-on-surface-variant font-normal">(optional)</span>
                </label>
                <input
                  id="po-supplier-email"
                  type="email"
                  value={supplierEmail}
                  onChange={(e) => setSupplierEmail(e.target.value)}
                  placeholder="billing@supplier.example.com"
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                />
                {fieldErrors.supplierEmail && (
                  <span className="font-body text-body-sm text-light-error">
                    {fieldErrors.supplierEmail}
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="po-invoice-ref"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Supplier Invoice Ref{' '}
                  <span className="text-light-on-surface-variant font-normal">(optional)</span>
                </label>
                <input
                  id="po-invoice-ref"
                  type="text"
                  value={supplierInvoiceRef}
                  onChange={(e) => setSupplierInvoiceRef(e.target.value)}
                  placeholder="e.g. INV/26-27/510"
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-mono text-mono-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="po-purchase-date"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Purchase Date <span className="text-light-error">*</span>
                </label>
                <input
                  id="po-purchase-date"
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                />
                {fieldErrors.purchaseDate && (
                  <span className="font-body text-body-sm text-light-error">
                    {fieldErrors.purchaseDate}
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="po-initial-status"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Initial Order Status
                </label>
                <select
                  id="po-initial-status"
                  value={initialStatus}
                  onChange={(e) => setInitialStatus(e.target.value as 'Draft' | 'Pending')}
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                >
                  <option value="Pending">Pending (Awaiting Delivery)</option>
                  <option value="Draft">Draft</option>
                </select>
              </div>
            </div>
          </fieldset>

          {/* Product Picker from Canonical Product Store */}
          <section className="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-title text-title-md text-light-on-surface">
                Add Products from Catalog
              </span>
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Duplicate selections merge automatically
              </span>
            </div>

            <div className="relative">
              <span
                className="material-symbols-outlined text-[18px] text-light-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                aria-label="Search catalog products to add"
                placeholder="Search product by name or SKU..."
                className="w-full pl-9 pr-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:bg-light-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-sm">
              {matchingProducts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleAddProduct(p.id)}
                  className="text-left p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low hover:bg-light-primary-tint/60 hover:border-light-primary/40 transition-colors duration-state-change flex flex-col gap-0.5"
                >
                  <span className="font-label text-label-md text-light-on-surface truncate">
                    {p.name}
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant">
                    {p.sku} • Stock: {p.availableStock} {p.unit}
                  </span>
                  <span className="font-label text-label-sm text-light-primary tabular-nums">
                    + Add • Cost {formatPaiseToINR(p.purchasePricePaise)} • GST {p.taxRatePercent}%
                  </span>
                </button>
              ))}
            </div>

            {lineNotice && (
              <p className="font-body text-body-sm text-on-info-container">{lineNotice}</p>
            )}
          </section>

          {/* Selected Purchase Lines */}
          <section className="flex flex-col gap-gutter-sm">
            <span className="font-title text-title-md text-light-on-surface">
              Purchase Line Items ({lines.length})
            </span>

            {lines.length === 0 ? (
              <div className="p-gutter-lg rounded border border-dashed border-light-outline-variant text-center font-body text-body-sm text-light-on-surface-variant">
                Select products above to add purchase lines.
              </div>
            ) : (
              <div className="overflow-x-auto border border-light-outline-variant rounded-md">
                <table
                  className="w-full text-left border-collapse"
                  aria-label="Purchase line items"
                >
                  <thead>
                    <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant">
                        Product
                      </th>
                      <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant">
                        Qty
                      </th>
                      <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant">
                        Unit Price (₹)
                      </th>
                      <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant">
                        GST
                      </th>
                      <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                        Line Total
                      </th>
                      <th className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant text-right">
                        Remove
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {parsedLines.map((line, idx) => {
                      const lineTotalPaise =
                        (totals.lineSubtotalsPaise[idx] ?? 0) + (totals.lineTaxesPaise[idx] ?? 0);
                      return (
                        <tr key={line.productId}>
                          <td className="py-2 px-3">
                            <div className="flex flex-col">
                              <span className="font-label text-label-md text-light-on-surface">
                                {line.productName}
                              </span>
                              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                                {line.sku} • In stock: {line.currentStock} {line.unit}
                              </span>
                            </div>
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="number"
                              min={1}
                              step={1}
                              aria-label={`Quantity for ${line.productName}`}
                              value={line.quantity}
                              onChange={(e) =>
                                handleUpdateLine(line.productId, { quantity: e.target.value })
                              }
                              className="w-20 px-2 py-1 rounded border border-light-outline-variant font-mono text-mono-sm text-light-on-surface tabular-nums"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label={`Unit purchase price for ${line.productName}`}
                              value={line.unitPriceRupees}
                              onChange={(e) =>
                                handleUpdateLine(line.productId, {
                                  unitPriceRupees: e.target.value,
                                })
                              }
                              className="w-28 px-2 py-1 rounded border border-light-outline-variant font-mono text-mono-sm text-light-on-surface tabular-nums"
                            />
                          </td>
                          <td className="py-2 px-3 font-label text-label-sm text-light-on-surface-variant tabular-nums">
                            {line.taxRatePercent}%
                          </td>
                          <td className="py-2 px-3 font-label text-label-md text-light-on-surface text-right tabular-nums whitespace-nowrap">
                            {formatPaiseToINR(lineTotalPaise)}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              aria-label={`Remove ${line.productName}`}
                              onClick={() => handleRemoveLine(line.productId)}
                              className="text-light-error hover:bg-light-error-container p-1 rounded"
                            >
                              <span
                                className="material-symbols-outlined text-[18px]"
                                aria-hidden="true"
                              >
                                delete
                              </span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Summary, Discount, Payment Status (separate from stock status) & Notes */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg pt-gutter-sm border-t border-light-outline-variant">
            <div className="lg:col-span-7 flex flex-col gap-gutter-md">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="po-discount"
                    className="font-label text-label-md text-light-on-surface"
                  >
                    Additional Discount (₹)
                  </label>
                  <input
                    id="po-discount"
                    type="text"
                    inputMode="decimal"
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    placeholder="0.00"
                    className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-mono text-mono-sm text-light-on-surface tabular-nums"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="po-amount-paid"
                    className="font-label text-label-md text-light-on-surface"
                  >
                    Supplier Amount Paid (₹){' '}
                    <span className="text-light-on-surface-variant font-normal">(info only)</span>
                  </label>
                  <input
                    id="po-amount-paid"
                    type="text"
                    inputMode="decimal"
                    value={amountPaidInput}
                    onChange={(e) => setAmountPaidInput(e.target.value)}
                    placeholder="0.00"
                    className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-mono text-mono-sm text-light-on-surface tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="po-notes"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Notes{' '}
                  <span className="text-light-on-surface-variant font-normal">(optional)</span>
                </label>
                <textarea
                  id="po-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Delivery instructions or supplier remarks..."
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface"
                />
              </div>
            </div>

            <div className="lg:col-span-5 bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-md flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-body-sm">
                <span className="text-light-on-surface-variant">Subtotal</span>
                <span data-testid="po-summary-subtotal" className="tabular-nums">
                  {formatPaiseToINR(totals.subtotalPaise)}
                </span>
              </div>
              <div className="flex items-center justify-between text-body-sm">
                <span className="text-light-on-surface-variant">Discount</span>
                <span className="tabular-nums text-on-success-container">
                  −{formatPaiseToINR(totals.discountPaise)}
                </span>
              </div>
              <div className="flex items-center justify-between text-body-sm">
                <span className="text-light-on-surface-variant">GST Tax</span>
                <span data-testid="po-summary-tax" className="tabular-nums">
                  {formatPaiseToINR(totals.taxPaise)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant">
                <span className="font-title text-title-md text-light-on-surface">Grand Total</span>
                <span
                  data-testid="po-summary-total"
                  className="font-headline text-headline-sm text-light-primary tabular-nums"
                >
                  {formatPaiseToINR(totals.grandTotalPaise)}
                </span>
              </div>
              <div className="flex items-center justify-between text-body-sm pt-1">
                <span className="text-light-on-surface-variant">Outstanding Supplier Balance</span>
                <span className="tabular-nums text-on-warning-container">
                  {formatPaiseToINR(Math.max(0, totals.grandTotalPaise - parsedAmountPaidPaise))}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
            <button
              type="button"
              onClick={onClose}
              className="px-gutter-md py-2 rounded bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg"
            >
              Save Purchase Order
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
