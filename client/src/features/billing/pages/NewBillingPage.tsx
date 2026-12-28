import { useEffect, useMemo, useState } from 'react';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { BillingCartPanel } from '../components/BillingCartPanel';
import { CheckoutPreviewModal } from '../components/CheckoutPreviewModal';
import { CustomerSelectorCard } from '../components/CustomerSelectorCard';
import { ProductBrowserCard } from '../components/ProductBrowserCard';
import { WALK_IN_CUSTOMER } from '../../customers/data/mockCustomers';
import { useCustomerStore } from '../../customers/store/useCustomerStore';
import { toPosCustomer } from '../../customers/types';
import { useProductStore } from '../../products/store/useProductStore';
import type { CartItem, PaymentMethod, PosProduct } from '../types';
import {
  calculateBillTotals,
  formatPaiseToINR,
  parseRupeesToPaise,
  validateCheckout,
} from '../utils/billingCalculations';

export function NewBillingPage() {
  const allProducts = useProductStore((s) => s.products);
  const categories = useProductStore((s) => s.categories);
  const isProductsLoading = useProductStore((s) => s.isLoading);
  const productsError = useProductStore((s) => s.error);
  const fetchProducts = useProductStore((s) => s.fetchProducts);
  const fetchCategories = useProductStore((s) => s.fetchCategories);
  const allCustomers = useCustomerStore((s) => s.customers);
  const fetchCustomers = useCustomerStore((s) => s.fetchCustomers);

  useEffect(() => {
    void fetchCategories('ACTIVE');
    void fetchProducts({ status: 'ACTIVE', page: 1, limit: 100, sortBy: 'name', sortOrder: 'asc' });
    void fetchCustomers({
      status: 'ACTIVE',
      page: 1,
      limit: 100,
      sortBy: 'name',
      sortOrder: 'asc',
    });
  }, [fetchCategories, fetchProducts, fetchCustomers]);

  const activeCategoryNames = useMemo(
    () => categories.filter((c) => c.isActive).map((c) => c.name),
    [categories],
  );

  const activeProducts = useMemo(
    () => allProducts.filter((product) => product.status === 'Active'),
    [allProducts],
  );

  const selectableCustomers = useMemo(
    () => [
      WALK_IN_CUSTOMER,
      ...allCustomers.filter((customer) => customer.status === 'Active').map(toPosCustomer),
    ],
    [allCustomers],
  );

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(WALK_IN_CUSTOMER.id);

  // Fall back safely to Walk-in if the previously selected customer is deactivated.
  const selectedCustomer = useMemo(
    () =>
      selectableCustomers.find((customer) => customer.id === selectedCustomerId) ??
      WALK_IN_CUSTOMER,
    [selectableCustomers, selectedCustomerId],
  );

  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [discountInput, setDiscountInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>('Cash');
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  const parsedDiscountPaise = useMemo(() => parseRupeesToPaise(discountInput), [discountInput]);

  const totals = useMemo(
    () => calculateBillTotals(cartItems, parsedDiscountPaise ?? 0),
    [cartItems, parsedDiscountPaise],
  );

  const discountError = useMemo(() => {
    if (parsedDiscountPaise === null) {
      return 'Enter a valid non-negative amount (max 2 decimals).';
    }
    if (totals.subtotalPaise > 0 && parsedDiscountPaise > totals.subtotalPaise) {
      return 'Discount cannot exceed the subtotal.';
    }
    return null;
  }, [parsedDiscountPaise, totals.subtotalPaise]);

  const handleAddProduct = (product: PosProduct) => {
    if (product.availableStock <= 0) return;
    setCheckoutError(null);
    setCartItems((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (!existing) {
        return [...prev, { product, quantity: 1 }];
      }
      if (existing.quantity >= product.availableStock) {
        return prev;
      }
      return prev.map((item) =>
        item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item,
      );
    });
  };

  const handleUpdateQuantity = (productId: string, nextQty: number) => {
    setCheckoutError(null);
    if (nextQty <= 0) {
      setCartItems((prev) => prev.filter((item) => item.product.id !== productId));
      return;
    }
    setCartItems((prev) =>
      prev.map((item) => {
        if (item.product.id !== productId) return item;
        const capped = Math.min(nextQty, item.product.availableStock);
        return { ...item, quantity: capped };
      }),
    );
  };

  const handleRemoveItem = (productId: string) => {
    setCheckoutError(null);
    setCartItems((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handleClearCart = () => {
    setCartItems([]);
    setDiscountInput('');
    setCheckoutError(null);
    setIsPreviewOpen(false);
  };

  const handleCheckout = () => {
    if (discountError) {
      setCheckoutError(discountError);
      return;
    }
    const validationErr = validateCheckout(
      cartItems,
      paymentMethod,
      parsedDiscountPaise ?? 0,
      totals.subtotalPaise,
    );
    if (validationErr) {
      setCheckoutError(validationErr);
      return;
    }
    setCheckoutError(null);
    setIsPreviewOpen(true);
  };

  const scrollToCart = () => {
    document.getElementById('pos-cart-panel')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <PageContainer>
      <PageHeader
        title="New Billing (POS)"
        subtitle="Select customer, browse products, and review the draft bill before saving"
        actions={
          <span className="px-3 py-1 rounded-full bg-light-primary-tint text-light-on-primary-tint font-label text-label-sm whitespace-nowrap">
            Draft Preview — Not Saved
          </span>
        }
      />

      {/* Explicit client-side preview notice */}
      <div
        role="note"
        className="px-gutter-md py-gutter-sm rounded bg-info-container border border-light-outline-variant text-on-info-container flex items-center gap-gutter-sm"
      >
        <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
          info
        </span>
        <span className="font-body text-body-sm">
          <strong>Preview notice:</strong> Product catalog and customers load from the database.
          Checkout displays a review modal only and does not persist invoices or deduct stock yet.
        </span>
      </div>

      {/* Main 2-column POS Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md lg:gap-gutter-lg pb-20 xl:pb-0 items-start">
        <div className="xl:col-span-7 flex flex-col gap-gutter-md lg:gap-gutter-lg min-w-0">
          <CustomerSelectorCard
            customers={selectableCustomers}
            walkInCustomer={WALK_IN_CUSTOMER}
            selectedCustomer={selectedCustomer}
            onSelectCustomer={(customer) => setSelectedCustomerId(customer.id)}
          />
          <ProductBrowserCard
            products={activeProducts}
            cartItems={cartItems}
            categories={activeCategoryNames}
            isLoading={isProductsLoading && activeProducts.length === 0}
            error={productsError}
            onRetry={() => {
              void fetchCategories('ACTIVE');
              void fetchProducts({
                status: 'ACTIVE',
                page: 1,
                limit: 100,
                sortBy: 'name',
                sortOrder: 'asc',
              });
            }}
            onAddProduct={handleAddProduct}
          />
        </div>

        <div className="xl:col-span-5 min-w-0">
          <BillingCartPanel
            selectedCustomer={selectedCustomer}
            cartItems={cartItems}
            totals={totals}
            discountInput={discountInput}
            discountError={discountError}
            paymentMethod={paymentMethod}
            checkoutError={checkoutError}
            onUpdateQuantity={handleUpdateQuantity}
            onRemoveItem={handleRemoveItem}
            onClearCart={handleClearCart}
            onDiscountChange={setDiscountInput}
            onSelectPaymentMethod={(method) => {
              setPaymentMethod(method);
              setCheckoutError(null);
            }}
            onCheckout={handleCheckout}
          />
        </div>
      </div>

      {/* Mobile / Tablet Sticky Quick Cart Bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 xl:hidden bg-light-surface border-t border-light-outline-variant px-gutter-md py-3 shadow-lg flex items-center justify-between gap-gutter-md">
        <div className="flex flex-col leading-tight min-w-0">
          <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
            {totals.totalQuantity} {totals.totalQuantity === 1 ? 'Item' : 'Items'} in cart
          </span>
          <span className="font-headline text-headline-sm text-light-primary tabular-nums">
            {formatPaiseToINR(totals.grandTotalPaise)}
          </span>
        </div>
        <button
          type="button"
          onClick={scrollToCart}
          className="inline-flex items-center gap-1.5 px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md whitespace-nowrap shrink-0"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            shopping_cart
          </span>
          <span>View Cart</span>
        </button>
      </div>

      {paymentMethod && (
        <CheckoutPreviewModal
          isOpen={isPreviewOpen}
          customer={selectedCustomer}
          items={cartItems}
          totals={totals}
          paymentMethod={paymentMethod}
          onClose={() => setIsPreviewOpen(false)}
        />
      )}
    </PageContainer>
  );
}
