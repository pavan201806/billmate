import { useMemo, useState } from 'react';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { formatPaiseToINR, getStockStatus } from '../../billing/utils/billingCalculations';
import { ArchiveProductModal } from '../components/ArchiveProductModal';
import { ProductDetailModal } from '../components/ProductDetailModal';
import { ProductFormModal } from '../components/ProductFormModal';
import { PRODUCT_CATEGORIES } from '../data/mockProducts';
import { useProductStore } from '../store/useProductStore';
import type { CreateProductInput, Product, StockStatus, UpdateProductInput } from '../types';

type SortOption =
  'name-asc' | 'name-desc' | 'stock-asc' | 'stock-desc' | 'price-asc' | 'price-desc';

const STOCK_BADGE_CLASSES: Record<StockStatus, string> = {
  'In Stock': 'bg-success-container text-on-success-container',
  'Low Stock': 'bg-warning-container text-on-warning-container',
  'Out of Stock': 'bg-light-error-container text-light-on-error-container',
};

export function ProductsInventoryPage() {
  const products = useProductStore((s) => s.products);
  const addProduct = useProductStore((s) => s.addProduct);
  const updateProduct = useProductStore((s) => s.updateProduct);
  const setProductStatus = useProductStore((s) => s.setProductStatus);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canManageProducts = hasPermission('inventory:manage_products');

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [stockFilter, setStockFilter] = useState<'All' | StockStatus>('All');
  const [statusFilter, setStatusFilter] = useState<'Active' | 'Inactive' | 'All'>('Active');
  const [sortBy, setSortBy] = useState<SortOption>('name-asc');
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  const [formState, setFormState] = useState<{ mode: 'add' | 'edit'; product?: Product } | null>(
    null,
  );
  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);
  const [archivingProduct, setArchivingProduct] = useState<Product | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  // KPI counts reflect active inventory catalogue
  const summary = useMemo(() => {
    const active = products.filter((p) => p.status === 'Active');
    const inactiveCount = products.length - active.length;
    let inStock = 0;
    let lowStock = 0;
    let outOfStock = 0;
    for (const p of active) {
      const status = getStockStatus(p);
      if (status === 'In Stock') inStock += 1;
      else if (status === 'Low Stock') lowStock += 1;
      else outOfStock += 1;
    }
    return { total: active.length, inStock, lowStock, outOfStock, inactiveCount };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((product) => {
      if (statusFilter !== 'All' && product.status !== statusFilter) return false;
      if (categoryFilter !== 'All' && product.category !== categoryFilter) return false;
      if (stockFilter !== 'All' && getStockStatus(product) !== stockFilter) return false;
      if (!q) return true;
      return (
        product.name.toLowerCase().includes(q) ||
        product.sku.toLowerCase().includes(q) ||
        (product.barcode?.toLowerCase().includes(q) ?? false)
      );
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'name-asc':
          return a.name.localeCompare(b.name);
        case 'name-desc':
          return b.name.localeCompare(a.name);
        case 'stock-asc':
          return a.availableStock - b.availableStock;
        case 'stock-desc':
          return b.availableStock - a.availableStock;
        case 'price-asc':
          return a.sellingPricePaise - b.sellingPricePaise;
        case 'price-desc':
          return b.sellingPricePaise - a.sellingPricePaise;
        default:
          return 0;
      }
    });
  }, [products, searchQuery, categoryFilter, stockFilter, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedProducts = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredProducts.slice(start, start + pageSize);
  }, [filteredProducts, safePage, pageSize]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    categoryFilter !== 'All' ||
    stockFilter !== 'All' ||
    statusFilter !== 'Active' ||
    sortBy !== 'name-asc';

  const handleClearFilters = () => {
    setSearchQuery('');
    setCategoryFilter('All');
    setStockFilter('All');
    setStatusFilter('Active');
    setSortBy('name-asc');
    setCurrentPage(1);
  };

  const handleAddSubmit = (input: CreateProductInput) => {
    const res = addProduct(input);
    if (res.ok && res.product) {
      setFeedbackMessage(`Added "${res.product.name}" (${res.product.sku}) to the catalog.`);
    }
    return res;
  };

  const handleEditSubmit = (id: string, input: UpdateProductInput) => {
    const res = updateProduct(id, input);
    if (res.ok && res.product) {
      setFeedbackMessage(`Updated "${res.product.name}" (${res.product.sku}).`);
    }
    return res;
  };

  const handleConfirmArchive = (product: Product) => {
    const nextStatus = product.status === 'Active' ? 'Inactive' : 'Active';
    const res = setProductStatus(product.id, nextStatus);
    if (res.ok) {
      setFeedbackMessage(
        nextStatus === 'Inactive'
          ? `Archived "${product.name}". It is now hidden from POS selection.`
          : `Restored "${product.name}". It is now active on POS.`,
      );
    }
    setArchivingProduct(null);
  };

  return (
    <PageContainer>
      <PageHeader
        title="Products & Inventory"
        subtitle="Manage catalog SKUs, pricing, GST rates, thresholds, and stock health"
        actions={
          canManageProducts ? (
            <button
              type="button"
              onClick={() => {
                setFeedbackMessage(null);
                setFormState({ mode: 'add' });
              }}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                add
              </span>
              <span>Add Product</span>
            </button>
          ) : undefined
        }
      />

      <div
        role="note"
        className="px-gutter-md py-gutter-sm rounded bg-info-container border border-light-outline-variant text-on-info-container flex items-center gap-gutter-sm"
      >
        <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
          info
        </span>
        <span className="font-body text-body-sm">
          <strong>Client-side catalog preview:</strong> Changes update the shared local product
          store and sync immediately with New Billing (POS). Database persistence is not connected
          yet.
        </span>
      </div>

      {feedbackMessage && (
        <AlertBanner id="products-feedback" variant="success">
          {feedbackMessage}
        </AlertBanner>
      )}

      {/* KPI Summary Row */}
      <section
        aria-label="Inventory summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md lg:gap-gutter-lg"
      >
        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Total Products
            </span>
            <span className="w-8 h-8 rounded bg-light-primary-tint text-light-primary inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                inventory_2
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-total-products"
            className="font-headline text-headline-lg text-light-on-surface tabular-nums"
          >
            {summary.total}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {summary.inactiveCount > 0
              ? `Active SKUs (${summary.inactiveCount} archived)`
              : 'Active catalog SKUs'}
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">In Stock</span>
            <span className="w-8 h-8 rounded bg-success-container text-on-success-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                check_circle
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-in-stock"
            className="font-headline text-headline-lg text-on-success-container tabular-nums"
          >
            {summary.inStock}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Above reorder threshold
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Low Stock Products
            </span>
            <span className="w-8 h-8 rounded bg-warning-container text-on-warning-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                warning
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-low-stock"
            className="font-headline text-headline-lg text-on-warning-container tabular-nums"
          >
            {summary.lowStock}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            At or below minimum threshold
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Out-of-Stock Products
            </span>
            <span className="w-8 h-8 rounded bg-light-error-container text-light-on-error-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                error
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-out-of-stock"
            className="font-headline text-headline-lg text-light-on-error-container tabular-nums"
          >
            {summary.outOfStock}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Zero units available
          </span>
        </article>
      </section>

      {/* Catalog Card */}
      <section
        aria-labelledby="product-catalog-heading"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm flex flex-col min-w-0 overflow-hidden"
      >
        {/* Toolbar */}
        <div className="p-gutter-md lg:p-gutter-lg border-b border-light-outline-variant flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2
                id="product-catalog-heading"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Product Catalog
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Search by name, SKU, or barcode and filter by category or stock health
              </p>
            </div>
            <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
              Showing {paginatedProducts.length} of {filteredProducts.length} products
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-gutter-sm">
            <div className="sm:col-span-2 lg:col-span-4 relative flex items-center">
              <span
                className="material-symbols-outlined text-[18px] text-light-outline absolute left-3 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                id="inventory-search-input"
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search name, SKU, or barcode..."
                aria-label="Search products by name, SKU, or barcode"
                className="w-full pl-9 pr-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="lg:col-span-2 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            >
              <option value="All">All Categories</option>
              {PRODUCT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by stock status"
              value={stockFilter}
              onChange={(e) => {
                setStockFilter(e.target.value as 'All' | StockStatus);
                setCurrentPage(1);
              }}
              className="lg:col-span-2 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            >
              <option value="All">All Stock Status</option>
              <option value="In Stock">In Stock</option>
              <option value="Low Stock">Low Stock</option>
              <option value="Out of Stock">Out of Stock</option>
            </select>

            <select
              aria-label="Filter by product status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'Active' | 'Inactive' | 'All');
                setCurrentPage(1);
              }}
              className="lg:col-span-2 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            >
              <option value="Active">Active Only</option>
              <option value="Inactive">Archived Only</option>
              <option value="All">All Statuses</option>
            </select>

            <select
              aria-label="Sort products"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="lg:col-span-2 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            >
              <option value="name-asc">Name: A–Z</option>
              <option value="name-desc">Name: Z–A</option>
              <option value="stock-asc">Stock: Low–High</option>
              <option value="stock-desc">Stock: High–Low</option>
              <option value="price-asc">Price: Low–High</option>
              <option value="price-desc">Price: High–Low</option>
            </select>
          </div>

          {hasActiveFilters && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary hover:underline"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  filter_alt_off
                </span>
                <span>Clear Filters</span>
              </button>
            </div>
          )}
        </div>

        {/* Empty State */}
        {paginatedProducts.length === 0 ? (
          <div className="p-gutter-xl text-center flex flex-col items-center gap-gutter-xs">
            <span
              className="material-symbols-outlined text-[30px] text-light-outline"
              aria-hidden="true"
            >
              inventory_2
            </span>
            <span className="font-label text-label-lg text-light-on-surface">
              No matching products
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Adjust your search terms or clear active filters.
            </span>
          </div>
        ) : (
          <>
            {/* Desktop / Tablet Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[980px]">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      Product Name
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      SKU
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      Category
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                      Selling Price
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                      Purchase Price
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                      Available Stock
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      Unit
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                      Min Threshold
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      Stock Status
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right sticky right-0 bg-light-surface-container-low">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {paginatedProducts.map((product) => {
                    const stockStatus = getStockStatus(product);
                    return (
                      <tr
                        key={product.id}
                        className="hover:bg-light-surface-container-low transition-colors duration-state-change"
                      >
                        <td className="px-gutter-md py-3">
                          <div className="flex flex-col">
                            <span className="font-label text-label-md text-light-on-surface">
                              {product.name}
                            </span>
                            <div className="flex items-center gap-2">
                              {product.barcode && (
                                <span className="font-mono text-mono-sm text-light-on-surface-variant">
                                  {product.barcode}
                                </span>
                              )}
                              {product.status === 'Inactive' && (
                                <span className="px-1.5 py-0.5 rounded bg-light-secondary-container font-label text-label-sm text-light-on-surface-variant">
                                  Archived
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-primary whitespace-nowrap">
                          {product.sku}
                        </td>
                        <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface-variant whitespace-nowrap">
                          {product.category}
                        </td>
                        <td className="px-gutter-md py-3 font-label text-label-md text-light-on-surface tabular-nums text-right whitespace-nowrap">
                          {formatPaiseToINR(product.sellingPricePaise)}
                        </td>
                        <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface-variant tabular-nums text-right whitespace-nowrap">
                          {formatPaiseToINR(product.purchasePricePaise)}
                        </td>
                        <td className="px-gutter-md py-3 font-label text-label-md text-light-on-surface tabular-nums text-right whitespace-nowrap">
                          {product.availableStock}
                        </td>
                        <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface-variant whitespace-nowrap">
                          {product.unit}
                        </td>
                        <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface-variant tabular-nums text-right whitespace-nowrap">
                          {product.lowStockThreshold}
                        </td>
                        <td className="px-gutter-md py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full font-label text-label-sm ${STOCK_BADGE_CLASSES[stockStatus]}`}
                          >
                            {stockStatus}
                          </span>
                        </td>
                        <td className="px-gutter-md py-3 text-right whitespace-nowrap sticky right-0 bg-light-surface">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingProduct(product)}
                              aria-label={`View ${product.name}`}
                              className="px-2 py-1 rounded text-light-on-surface-variant hover:bg-light-secondary-container font-label text-label-sm"
                            >
                              View
                            </button>
                            {canManageProducts && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFeedbackMessage(null);
                                    setFormState({ mode: 'edit', product });
                                  }}
                                  aria-label={`Edit ${product.name}`}
                                  className="px-2 py-1 rounded text-light-primary hover:bg-light-primary-tint font-label text-label-sm"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setArchivingProduct(product)}
                                  aria-label={`${product.status === 'Active' ? 'Archive' : 'Restore'} ${product.name}`}
                                  className={`px-2 py-1 rounded font-label text-label-sm ${
                                    product.status === 'Active'
                                      ? 'text-light-error hover:bg-light-error-container'
                                      : 'text-on-success-container hover:bg-success-container'
                                  }`}
                                >
                                  {product.status === 'Active' ? 'Archive' : 'Restore'}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Layout */}
            <div className="md:hidden divide-y divide-light-outline-variant">
              {paginatedProducts.map((product) => {
                const stockStatus = getStockStatus(product);
                return (
                  <article key={product.id} className="p-gutter-md flex flex-col gap-gutter-sm">
                    <div className="flex items-start justify-between gap-gutter-sm">
                      <div className="flex flex-col min-w-0">
                        <h3 className="font-label text-label-lg text-light-on-surface">
                          {product.name}
                        </h3>
                        <span className="font-mono text-mono-sm text-light-primary">
                          {product.sku} • {product.category}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full font-label text-label-sm shrink-0 ${STOCK_BADGE_CLASSES[stockStatus]}`}
                      >
                        {stockStatus}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-gutter-xs text-body-sm">
                      <span className="text-light-on-surface-variant">
                        Selling:{' '}
                        <strong className="text-light-on-surface tabular-nums">
                          {formatPaiseToINR(product.sellingPricePaise)}
                        </strong>
                      </span>
                      <span className="text-light-on-surface-variant">
                        Purchase:{' '}
                        <strong className="text-light-on-surface tabular-nums">
                          {formatPaiseToINR(product.purchasePricePaise)}
                        </strong>
                      </span>
                      <span className="text-light-on-surface-variant">
                        Stock:{' '}
                        <strong className="text-light-on-surface tabular-nums">
                          {product.availableStock} {product.unit}
                        </strong>
                      </span>
                      <span className="text-light-on-surface-variant">
                        Min:{' '}
                        <strong className="text-light-on-surface tabular-nums">
                          {product.lowStockThreshold}
                        </strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-gutter-xs pt-1">
                      <button
                        type="button"
                        onClick={() => setViewingProduct(product)}
                        className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-sm"
                      >
                        View
                      </button>
                      {canManageProducts && (
                        <>
                          <button
                            type="button"
                            onClick={() => setFormState({ mode: 'edit', product })}
                            className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-primary-tint text-light-on-primary-tint font-label text-label-sm"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setArchivingProduct(product)}
                            className={`px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm ${
                              product.status === 'Active'
                                ? 'bg-light-error-container text-light-on-error-container'
                                : 'bg-success-container text-on-success-container'
                            }`}
                          >
                            {product.status === 'Active' ? 'Archive' : 'Restore'}
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}

        {/* Pagination Footer */}
        <div className="px-gutter-md lg:px-gutter-lg py-gutter-sm border-t border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-xs">
            <label
              htmlFor="inventory-page-size"
              className="font-label text-label-sm text-light-on-surface-variant"
            >
              Rows per page:
            </label>
            <select
              id="inventory-page-size"
              value={String(pageSize)}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="px-2 py-1 rounded bg-light-surface border border-light-outline-variant font-label text-label-sm text-light-on-surface"
            >
              <option value="5">5</option>
              <option value="10">10</option>
              <option value="20">20</option>
            </select>
          </div>

          <div className="flex items-center gap-gutter-sm">
            <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
              Page {safePage} of {totalPages}
            </span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </section>

      {formState && (
        <ProductFormModal
          mode={formState.mode}
          initialProduct={formState.product}
          onClose={() => setFormState(null)}
          onSubmitAdd={handleAddSubmit}
          onSubmitEdit={handleEditSubmit}
        />
      )}

      <ProductDetailModal
        product={viewingProduct}
        canManage={canManageProducts}
        onClose={() => setViewingProduct(null)}
        onEdit={(prod) => {
          setViewingProduct(null);
          setFormState({ mode: 'edit', product: prod });
        }}
      />

      <ArchiveProductModal
        product={archivingProduct}
        onClose={() => setArchivingProduct(null)}
        onConfirm={handleConfirmArchive}
      />
    </PageContainer>
  );
}
