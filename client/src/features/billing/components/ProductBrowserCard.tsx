import { useMemo, useState } from 'react';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { PRODUCT_CATEGORY_FILTERS } from '../../products/data/mockProducts';
import type { CartItem, PosProduct, ProductCategory } from '../types';
import { formatPaiseToINR, getStockStatus } from '../utils/billingCalculations';

interface ProductBrowserCardProps {
  products: readonly PosProduct[];
  cartItems: readonly CartItem[];
  onAddProduct: (product: PosProduct) => void;
  /** Optional dynamic category tab names loaded from the backend catalog API. */
  categories?: readonly string[];
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

const STOCK_BADGE_CLASSES = {
  'In Stock': 'bg-success-container text-on-success-container',
  'Low Stock': 'bg-warning-container text-on-warning-container',
  'Out of Stock': 'bg-light-error-container text-light-on-error-container',
} as const;

export function ProductBrowserCard({
  products,
  cartItems,
  onAddProduct,
  categories,
  isLoading = false,
  error = null,
  onRetry,
}: ProductBrowserCardProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All Products' | ProductCategory>(
    'All Products',
  );

  const categoryTabs = useMemo(() => {
    if (categories && categories.length > 0) {
      return ['All Products', ...categories];
    }
    return [...PRODUCT_CATEGORY_FILTERS];
  }, [categories]);

  const qtyByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cartItems) {
      map.set(item.product.id, item.quantity);
    }
    return map;
  }, [cartItems]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory =
        selectedCategory === 'All Products' || product.category === selectedCategory;
      if (!matchesCategory) return false;
      if (!q) return true;
      return (
        product.name.toLowerCase().includes(q) ||
        product.sku.toLowerCase().includes(q) ||
        (product.barcode?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [products, searchQuery, selectedCategory]);

  return (
    <section
      aria-labelledby="product-browser-heading"
      className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-md min-w-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <h2
          id="product-browser-heading"
          className="font-headline text-headline-sm text-light-on-surface"
        >
          Product Search &amp; Selection
        </h2>
        <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
          {filteredProducts.length} product{filteredProducts.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Search Bar */}
      <div className="relative flex items-center">
        <span
          className="material-symbols-outlined text-[20px] text-light-outline absolute left-3 pointer-events-none"
          aria-hidden="true"
        >
          search
        </span>
        <input
          id="pos-product-search"
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search item by name or SKU / Item Code (e.g., Gold Drop, OIL-GD15)..."
          aria-label="Search item by name or SKU / Item Code"
          className="w-full pl-10 pr-3 py-2.5 rounded bg-light-surface border border-light-outline-variant font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
        />
      </div>

      {/* Category Filter Pills */}
      <div
        role="tablist"
        aria-label="Product categories"
        className="flex flex-wrap items-center gap-gutter-xs"
      >
        {categoryTabs.map((category) => {
          const active = selectedCategory === category;
          return (
            <button
              key={category}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedCategory(category)}
              className={`px-3 py-1.5 rounded-full font-label text-label-sm transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap ${
                active
                  ? 'bg-light-primary-tint text-light-on-primary-tint font-semibold border border-light-primary/20'
                  : 'bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant hover:text-light-on-surface'
              }`}
            >
              {category}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex-1 min-w-[200px]">
            <AlertBanner id="pos-catalog-error" variant="error">
              {error}
            </AlertBanner>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-sm hover:bg-light-primary-tint whitespace-nowrap"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Loading / Empty / Product Grid */}
      {isLoading ? (
        <div className="p-gutter-xl rounded border border-dashed border-light-outline-variant text-center font-body text-body-sm text-light-on-surface-variant">
          Loading products...
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="p-gutter-xl rounded border border-dashed border-light-outline-variant text-center flex flex-col items-center gap-gutter-xs">
          <span
            className="material-symbols-outlined text-[28px] text-light-outline"
            aria-hidden="true"
          >
            inventory_2
          </span>
          <span className="font-label text-label-lg text-light-on-surface">No products found</span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Try a different search keyword or select another category.
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm lg:gap-gutter-md">
          {filteredProducts.map((product) => {
            const status = getStockStatus(product);
            const inCartQty = qtyByProductId.get(product.id) ?? 0;
            const isOutOfStock = product.availableStock <= 0;
            const isStockMaxed = inCartQty >= product.availableStock;
            const disableAdd = isOutOfStock || isStockMaxed;

            return (
              <article
                key={product.id}
                className={`p-gutter-sm lg:p-gutter-md rounded-md border border-light-outline-variant bg-light-surface flex flex-col justify-between gap-gutter-sm min-w-0 transition-colors duration-state-change ${
                  isOutOfStock
                    ? 'opacity-70 bg-light-surface-container-low'
                    : 'hover:border-light-primary/40'
                }`}
              >
                <div className="flex items-start gap-gutter-sm min-w-0">
                  {product.imageUrl ? (
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      className="w-11 h-11 rounded object-cover border border-light-outline-variant shrink-0"
                    />
                  ) : (
                    <span
                      className="w-11 h-11 rounded bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant inline-flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      <span className="material-symbols-outlined text-[20px]">inventory_2</span>
                    </span>
                  )}

                  <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                    <h3 className="font-label text-label-lg text-light-on-surface leading-snug line-clamp-2">
                      {product.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">
                        {product.sku}
                      </span>
                      <span className="font-body text-label-sm text-light-on-surface-variant">
                        • {product.category}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-gutter-xs pt-1">
                  <span
                    className={`px-2 py-0.5 rounded-full font-label text-label-sm tabular-nums ${STOCK_BADGE_CLASSES[status]}`}
                  >
                    {isOutOfStock
                      ? 'Out of Stock'
                      : `${status} (${product.availableStock} ${product.unit}${product.availableStock === 1 ? '' : 's'})`}
                  </span>
                  {product.taxRatePercent > 0 && (
                    <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                      GST {product.taxRatePercent}%
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant">
                  <div className="flex flex-col">
                    <span className="font-headline text-title-md text-light-on-surface tabular-nums">
                      {formatPaiseToINR(product.sellingPricePaise)}
                    </span>
                    <span className="font-body text-label-sm text-light-on-surface-variant">
                      per {product.unit} (Excl. Tax)
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={disableAdd}
                    onClick={() => onAddProduct(product)}
                    aria-label={
                      isOutOfStock
                        ? `${product.name} is out of stock`
                        : isStockMaxed
                          ? `Maximum stock reached for ${product.name}`
                          : `Add ${product.name} to cart`
                    }
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap ${
                      disableAdd
                        ? 'bg-light-secondary-container text-light-outline cursor-not-allowed'
                        : 'bg-light-primary-tint text-light-on-primary-tint hover:bg-light-primary-container hover:text-light-on-primary-container'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      {isOutOfStock ? 'block' : isStockMaxed ? 'check' : 'add'}
                    </span>
                    <span>
                      {isOutOfStock
                        ? 'Unavailable'
                        : isStockMaxed
                          ? 'Max Added'
                          : inCartQty > 0
                            ? `Add (${inCartQty})`
                            : 'Add'}
                    </span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
