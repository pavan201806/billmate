import type { BillTotals, CartItem, PaymentMethod, PosCustomer } from '../types';
import { formatPaiseToINR } from '../utils/billingCalculations';

const PAYMENT_METHODS: readonly { value: PaymentMethod; icon: string }[] = [
  { value: 'Cash', icon: 'payments' },
  { value: 'UPI', icon: 'qr_code_2' },
  { value: 'Card', icon: 'credit_card' },
  { value: 'Bank Transfer', icon: 'account_balance' },
];

interface BillingCartPanelProps {
  selectedCustomer: PosCustomer;
  cartItems: readonly CartItem[];
  totals: BillTotals;
  discountInput: string;
  discountError: string | null;
  paymentMethod: PaymentMethod | null;
  checkoutError: string | null;
  onUpdateQuantity: (productId: string, nextQty: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onDiscountChange: (value: string) => void;
  onSelectPaymentMethod: (method: PaymentMethod) => void;
  onCheckout: () => void;
}

export function BillingCartPanel({
  selectedCustomer,
  cartItems,
  totals,
  discountInput,
  discountError,
  paymentMethod,
  checkoutError,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onDiscountChange,
  onSelectPaymentMethod,
  onCheckout,
}: BillingCartPanelProps) {
  return (
    <div id="pos-cart-panel" className="flex flex-col gap-gutter-md xl:sticky xl:top-20 min-w-0">
      {/* Cart Summary Card */}
      <section
        aria-labelledby="bill-summary-heading"
        className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-md min-w-0"
      >
        <div className="flex items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
          <div className="flex items-center gap-gutter-xs min-w-0">
            <h2
              id="bill-summary-heading"
              className="font-headline text-headline-sm text-light-on-surface truncate"
            >
              Current Bill Summary
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-light-primary-tint text-light-on-primary-tint font-label text-label-sm tabular-nums shrink-0">
              {totals.totalQuantity} {totals.totalQuantity === 1 ? 'Item' : 'Items'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between font-body text-body-sm text-light-on-surface-variant">
          <span>Customer</span>
          <span className="font-label text-label-md text-light-on-surface truncate">
            {selectedCustomer.name}
          </span>
        </div>

        {/* Cart Line Items */}
        {cartItems.length === 0 ? (
          <div className="py-gutter-xl px-gutter-md rounded border border-dashed border-light-outline-variant text-center flex flex-col items-center gap-gutter-xs">
            <span
              className="material-symbols-outlined text-[28px] text-light-outline"
              aria-hidden="true"
            >
              shopping_cart
            </span>
            <span className="font-label text-label-md text-light-on-surface">
              Your cart is empty
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Select products from the catalog to build a bill.
            </span>
          </div>
        ) : (
          <ul className="divide-y divide-light-outline-variant border-y border-light-outline-variant max-h-72 overflow-y-auto">
            {cartItems.map(({ product, quantity }) => {
              const line = totals.lines[product.id];
              const atMaxStock = quantity >= product.availableStock;

              return (
                <li key={product.id} className="py-2.5 flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-gutter-sm">
                    <div className="flex flex-col min-w-0">
                      <span className="font-label text-label-md text-light-on-surface leading-snug truncate">
                        {product.name}
                      </span>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                        {formatPaiseToINR(product.sellingPricePaise)} / {product.unit}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(product.id)}
                      aria-label={`Remove ${product.name}`}
                      className="p-1 rounded text-light-outline hover:text-light-error hover:bg-light-error-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-error shrink-0"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        delete
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-gutter-sm">
                    <div className="inline-flex items-center rounded border border-light-outline-variant bg-light-surface">
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(product.id, quantity - 1)}
                        aria-label={`Decrease quantity for ${product.name}`}
                        className="w-8 h-8 inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-l"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          remove
                        </span>
                      </button>
                      <span
                        aria-label={`Quantity for ${product.name}`}
                        className="w-10 text-center font-label text-label-md text-light-on-surface tabular-nums select-none"
                      >
                        {quantity}
                      </span>
                      <button
                        type="button"
                        disabled={atMaxStock}
                        onClick={() => onUpdateQuantity(product.id, quantity + 1)}
                        aria-label={`Increase quantity for ${product.name}`}
                        className="w-8 h-8 inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low disabled:text-light-outline disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-r"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          add
                        </span>
                      </button>
                    </div>

                    <span className="font-label text-label-lg text-light-on-surface tabular-nums">
                      {formatPaiseToINR(line?.lineSubtotalPaise ?? 0)}
                    </span>
                  </div>

                  {atMaxStock && (
                    <span className="font-body text-label-sm text-on-warning-container">
                      Max available stock reached ({product.availableStock})
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {/* Totals Breakdown */}
        <div className="flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between font-body text-body-sm">
            <span className="text-light-on-surface-variant">Subtotal</span>
            <span className="font-label text-label-md text-light-on-surface tabular-nums">
              {formatPaiseToINR(totals.subtotalPaise)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-gutter-sm">
            <label
              htmlFor="pos-discount-input"
              className="font-body text-body-sm text-light-on-surface-variant"
            >
              Discount (₹)
            </label>
            <input
              id="pos-discount-input"
              type="text"
              inputMode="decimal"
              value={discountInput}
              onChange={(e) => onDiscountChange(e.target.value)}
              placeholder="0"
              aria-invalid={Boolean(discountError)}
              className={`w-28 text-right px-2.5 py-1.5 rounded bg-light-surface border ${
                discountError
                  ? 'border-light-error focus:border-light-error focus:ring-light-error'
                  : 'border-light-outline-variant focus:border-light-primary-container focus:ring-light-primary-container'
              } font-label text-label-md text-light-on-surface tabular-nums focus:ring-1 focus:outline-none`}
            />
          </div>
          {discountError && (
            <p role="alert" className="font-body text-label-sm text-light-error text-right">
              {discountError}
            </p>
          )}

          <div className="flex items-center justify-between font-body text-body-sm">
            <span className="text-light-on-surface-variant">Tax (GST)</span>
            <span className="font-label text-label-md text-light-on-surface tabular-nums">
              {formatPaiseToINR(totals.taxPaise)}
            </span>
          </div>

          <div className="pt-gutter-sm border-t border-light-outline-variant flex items-baseline justify-between gap-gutter-sm">
            <span className="font-headline text-headline-sm text-light-on-surface">
              Grand Total
            </span>
            <span
              data-testid="pos-grand-total"
              className="font-headline text-headline-lg text-light-primary tabular-nums"
            >
              {formatPaiseToINR(totals.grandTotalPaise)}
            </span>
          </div>

          {selectedCustomer.previousOutstandingPaise > 0 && (
            <div className="p-gutter-xs rounded bg-warning-container/70 border border-light-outline-variant flex items-center justify-between gap-2 font-label text-label-sm text-on-warning-container">
              <span>Previous Outstanding (info only)</span>
              <span className="tabular-nums">
                {formatPaiseToINR(selectedCustomer.previousOutstandingPaise)}
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Payment Method & Actions Card */}
      <section
        aria-labelledby="payment-method-heading"
        className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-md min-w-0"
      >
        <div className="flex flex-col gap-0.5">
          <h2
            id="payment-method-heading"
            className="font-headline text-headline-sm text-light-on-surface"
          >
            Payment Method
          </h2>
          <span className="font-body text-label-sm text-light-on-surface-variant">
            Preferred method saved on the invoice; payment is collected separately.
          </span>
        </div>

        <div
          className="grid grid-cols-2 gap-gutter-xs"
          role="radiogroup"
          aria-label="Payment method"
        >
          {PAYMENT_METHODS.map(({ value, icon }) => {
            const active = paymentMethod === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onSelectPaymentMethod(value)}
                className={`px-3 py-2 rounded border font-label text-label-md inline-flex items-center justify-center gap-1.5 transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap ${
                  active
                    ? 'bg-light-primary-tint border-light-primary text-light-on-primary-tint font-semibold'
                    : 'bg-light-surface border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  {icon}
                </span>
                <span>{value}</span>
              </button>
            );
          })}
        </div>

        {checkoutError && (
          <div
            role="alert"
            className="p-gutter-sm rounded bg-light-error-container border border-light-outline-variant text-light-on-error-container font-body text-body-sm flex items-start gap-gutter-xs"
          >
            <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
              error
            </span>
            <span>{checkoutError}</span>
          </div>
        )}

        <div className="flex flex-col gap-gutter-xs">
          <button
            type="button"
            onClick={onCheckout}
            className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-2.5 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              fact_check
            </span>
            <span>Checkout</span>
          </button>

          <button
            type="button"
            onClick={onClearCart}
            disabled={cartItems.length === 0}
            className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface-variant hover:bg-light-surface-container-low font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              close
            </span>
            <span>Clear Cart</span>
          </button>
        </div>
      </section>
    </div>
  );
}
