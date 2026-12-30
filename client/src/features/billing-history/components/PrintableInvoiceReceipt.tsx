import type { AuthBusiness } from '../../../types/auth';
import type { PaymentMethod } from '../../billing/types';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import type { BillingHistoryInvoice } from '../types';
import { formatInvoiceDateTime } from '../utils/billingHistoryUtils';

const PAYMENT_STATUS_LABEL = {
  Paid: 'Paid',
  Partial: 'Partial',
  Pending: 'Unpaid',
} as const;

interface PrintableInvoiceReceiptProps {
  invoice: BillingHistoryInvoice;
  business: AuthBusiness | null;
  receiptReference?: string;
  receiptPaymentMethod?: PaymentMethod;
}

interface TaxBreakdownRow {
  ratePercent: number;
  taxPaise: number;
}

const buildTaxBreakdown = (invoice: BillingHistoryInvoice): TaxBreakdownRow[] => {
  if (invoice.taxPaise <= 0) return [];
  const byRate = new Map<number, number>();
  for (const item of invoice.items) {
    if (item.taxRatePercent > 0 && item.lineTaxPaise > 0) {
      byRate.set(item.taxRatePercent, (byRate.get(item.taxRatePercent) ?? 0) + item.lineTaxPaise);
    }
  }
  return Array.from(byRate.entries())
    .sort(([a], [b]) => a - b)
    .map(([ratePercent, taxPaise]) => ({ ratePercent, taxPaise }));
};

const getPaperWidthClass = (paperWidth?: '58mm' | '80mm' | 'A4'): string => {
  switch (paperWidth) {
    case '58mm':
      return 'max-w-[54mm] text-[10px]';
    case '80mm':
      return 'max-w-[74mm] text-[11px]';
    case 'A4':
    default:
      return 'max-w-[148mm] text-[12px]';
  }
};

/**
 * Minimal black-and-white business receipt rendered only during print (`hidden print:block`).
 * Shared by InvoiceDetailModal and CheckoutPreviewModal to avoid duplicate templates.
 * Uses only real persisted business profile and saved invoice snapshot data.
 */
export function PrintableInvoiceReceipt({
  invoice,
  business,
  receiptReference,
  receiptPaymentMethod,
}: PrintableInvoiceReceiptProps) {
  const displayName = (business?.legalName?.trim() || business?.name?.trim() || 'BillMate').trim();
  const businessGstin = business?.gstin?.trim();
  const businessAddress = business?.address?.trim();
  const businessPhone = business?.phone?.trim();
  const customerGstin = invoice.customerGstin?.trim();
  const effectivePaymentMethod = receiptPaymentMethod ?? invoice.paymentMethod;
  const taxBreakdown = buildTaxBreakdown(invoice);
  const paperWidthClass = getPaperWidthClass(business?.printerPaperWidth);

  return (
    <section
      data-testid="printable-invoice-receipt"
      aria-label={`Printable receipt for ${invoice.invoiceNumber}`}
      className={`hidden print:block print:w-full print:mx-auto print:bg-white print:text-black print:font-sans print:leading-snug ${paperWidthClass} receipt-print-root`}
    >
      {/* 1. Receipt Header */}
      <header className="text-center pb-2 border-b border-black">
        <h1 className="text-[1.45em] font-bold tracking-tight text-black break-words">
          {displayName}
        </h1>
        {businessGstin && (
          <p className="mt-0.5 text-[0.95em] font-semibold text-black">GSTIN: {businessGstin}</p>
        )}
        {businessAddress && (
          <p className="mt-0.5 text-[0.88em] text-black whitespace-pre-line">{businessAddress}</p>
        )}
        {businessPhone && <p className="mt-0.5 text-[0.88em] text-black">Ph: {businessPhone}</p>}
      </header>

      {/* 2. Invoice Information */}
      <div className="py-2 border-b border-dashed border-black flex flex-col gap-0.5 text-[0.92em]">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-semibold">Invoice #:</span>
          <span className="font-mono">{invoice.invoiceNumber}</span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-semibold">Date:</span>
          <span>{formatInvoiceDateTime(invoice.invoiceDate)}</span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-semibold">Customer:</span>
          <span className="text-right break-words">{invoice.customerName}</span>
        </div>
        {customerGstin && (
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-semibold">Customer GSTIN:</span>
            <span className="font-mono">{customerGstin}</span>
          </div>
        )}
        {invoice.invoiceStatus === 'Cancelled' && (
          <div className="mt-1 text-center font-bold uppercase tracking-wider border border-black py-0.5">
            Cancelled Invoice
          </div>
        )}
      </div>

      {/* 3. Product Table */}
      <table className="w-full border-collapse my-1.5 text-[0.92em]">
        <thead>
          <tr className="border-b border-black">
            <th className="py-1 pr-1 text-left font-bold">Product</th>
            <th className="py-1 px-1 text-right font-bold whitespace-nowrap">Qty</th>
            <th className="py-1 px-1 text-right font-bold whitespace-nowrap">Rate</th>
            <th className="py-1 pl-1 text-right font-bold whitespace-nowrap">Total</th>
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((item) => (
            <tr key={item.productId} className="align-top border-b border-dotted border-black/40">
              <td className="py-1 pr-1 text-left break-words">{item.productName}</td>
              <td className="py-1 px-1 text-right tabular-nums whitespace-nowrap">
                {item.quantity}
              </td>
              <td className="py-1 px-1 text-right tabular-nums whitespace-nowrap">
                {formatPaiseToINR(item.unitPricePaise, true)}
              </td>
              <td className="py-1 pl-1 text-right tabular-nums whitespace-nowrap">
                {formatPaiseToINR(item.lineSubtotalPaise, true)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* 4. Totals & Payment Summary */}
      <div className="pt-1.5 pb-2 border-t border-black flex flex-col gap-0.5 text-[0.92em] receipt-totals">
        <div className="flex items-baseline justify-between gap-2">
          <span>Subtotal</span>
          <span className="tabular-nums">{formatPaiseToINR(invoice.subtotalPaise, true)}</span>
        </div>
        {invoice.discountPaise > 0 && (
          <div className="flex items-baseline justify-between gap-2">
            <span>Discount</span>
            <span className="tabular-nums">-{formatPaiseToINR(invoice.discountPaise, true)}</span>
          </div>
        )}
        {invoice.taxPaise > 0 && (
          <>
            {taxBreakdown.length === 1 ? (
              <div className="flex items-baseline justify-between gap-2">
                <span>GST ({taxBreakdown[0].ratePercent}%)</span>
                <span className="tabular-nums">{formatPaiseToINR(invoice.taxPaise, true)}</span>
              </div>
            ) : (
              <>
                {taxBreakdown.map((row) => (
                  <div key={row.ratePercent} className="flex items-baseline justify-between gap-2">
                    <span>GST ({row.ratePercent}%)</span>
                    <span className="tabular-nums">{formatPaiseToINR(row.taxPaise, true)}</span>
                  </div>
                ))}
                <div className="flex items-baseline justify-between gap-2">
                  <span>GST / Tax Total</span>
                  <span className="tabular-nums">{formatPaiseToINR(invoice.taxPaise, true)}</span>
                </div>
              </>
            )}
          </>
        )}

        <div className="flex items-baseline justify-between gap-2 my-1 py-1 border-y border-black font-bold text-[1.2em]">
          <span>Grand Total</span>
          <span className="tabular-nums">{formatPaiseToINR(invoice.grandTotalPaise, true)}</span>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <span>Amount Paid</span>
          <span className="tabular-nums">{formatPaiseToINR(invoice.amountPaidPaise, true)}</span>
        </div>
        <div className="flex items-baseline justify-between gap-2 font-semibold">
          <span>Balance Due</span>
          <span className="tabular-nums">{formatPaiseToINR(invoice.balanceDuePaise, true)}</span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span>Payment Status</span>
          <span className="font-semibold">{PAYMENT_STATUS_LABEL[invoice.paymentStatus]}</span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span>Payment Method</span>
          <span>{effectivePaymentMethod}</span>
        </div>
        {receiptReference && (
          <div className="flex items-baseline justify-between gap-2">
            <span>Receipt #</span>
            <span className="font-mono">{receiptReference}</span>
          </div>
        )}
      </div>

      {/* Footer */}
      <footer className="pt-2 border-t border-dashed border-black text-center text-[0.88em]">
        <p>Thank you for your business!</p>
      </footer>
    </section>
  );
}
