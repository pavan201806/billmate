import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { formatPaiseToINR, getStockStatus } from '../../billing/utils/billingCalculations';
import { ArchiveProductModal } from '../components/ArchiveProductModal';
import { ManageCategoriesModal } from '../components/ManageCategoriesModal';
import { ProductDetailModal } from '../components/ProductDetailModal';
import { ProductFormModal } from '../components/ProductFormModal';
import { useProductStore } from '../store/useProductStore';
import type {
  CreateProductInput,
  Product,
  ProductListQuery,
  ProductSortField,
  ProductStockStatusFilter,
  StockStatus,
  UpdateProductInput,
} from '../types';

type SortOption =
  'name-asc' | 'name-desc' | 'stock-asc' | 'stock-desc' | 'price-asc' | 'price-desc';

const STOCK_BADGE_CLASSES: Record<StockStatus, string> = {
  'In Stock': 'bg-success-container text-on-success-container',
  'Low Stock': 'bg-warning-container text-on-warning-container',
  'Out of Stock': 'bg-light-error-container text-light-on-error-container',
};

const STOCK_FILTER_MAP: Record<StockStatus, ProductStockStatusFilter> = {
  'In Stock': 'IN_STOCK',
  'Low Stock': 'LOW_STOCK',
  'Out of Stock': 'OUT_OF_STOCK',
};

const STATUS_FILTER_MAP = {
  Active: 'ACTIVE',
  Inactive: 'INACTIVE',
  All: 'ALL',
} as const;

const parseSortOption = (
  sort: SortOption,
): { sortBy: ProductSortField; sortOrder: 'asc' | 'desc' } => {
  const [field, order] = sort.split('-') as [ProductSortField, 'asc' | 'desc'];
  return { sortBy: field, sortOrder: order };
};

export function ProductsInventoryPage() {
  const products = useProductStore((s) => s.products);
  const categories = useProductStore((s) => s.categories);
  const pagination = useProductStore((s) => s.pagination);
  const summary = useProductStore((s) => s.summary);
  const isLoading = useProductStore((s) => s.isLoading);
  const isCategoriesLoading = useProductStore((s) => s.isCategoriesLoading);
  const isMutating = useProductStore((s) => s.isMutating);
  const error = useProductStore((s) => s.error);

  const fetchCategories = useProductStore((s) => s.fetchCategories);
  const createCategory = useProductStore((s) => s.createCategory);
  const updateCategory = useProductStore((s) => s.updateCategory);
  const setCategoryStatus = useProductStore((s) => s.setCategoryStatus);
  const deleteCategory = useProductStore((s) => s.deleteCategory);

  const fetchProducts = useProductStore((s) => s.fetchProducts);
  const createProductApi = useProductStore((s) => s.createProductApi);
  const updateProductApi = useProductStore((s) => s.updateProductApi);
  const setProductStatusApi = useProductStore((s) => s.setProductStatusApi);

  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canManageProducts = hasPermission('inventory:manage_products');

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [stockFilter, setStockFilter] = useState<'All' | StockStatus>('All');
  const [statusFilter, setStatusFilter] = useState<'Active' | 'Inactive' | 'All'>('Active');
  const [sortBy, setSortBy] = useState<SortOption>('name-asc');
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  const [formState, setFormState] = useState<{ mode: 'add' | 'edit'; product?: Product } | null>(
    null,
  );
  const [isCategoriesModalOpen, setIsCategoriesModalOpen] = useState(false);
  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);
  const [archivingProduct, setArchivingProduct] = useState<Product | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 150);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const currentQuery = useMemo<ProductListQuery>(() => {
    const { sortBy: field, sortOrder } = parseSortOption(sortBy);
    return {
      page: currentPage,
      limit: pageSize,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(categoryFilter !== 'All' ? { categoryId: categoryFilter } : {}),
      ...(stockFilter !== 'All' ? { stockStatus: STOCK_FILTER_MAP[stockFilter] } : {}),
      status: STATUS_FILTER_MAP[statusFilter],
      sortBy: field,
      sortOrder,
    };
  }, [currentPage, pageSize, debouncedSearch, categoryFilter, stockFilter, statusFilter, sortBy]);

  useEffect(() => {
    void fetchCategories('ALL');
  }, [fetchCategories]);

  useEffect(() => {
    void fetchProducts(currentQuery);
  }, [fetchProducts, currentQuery]);

  const reloadAll = useCallback(async () => {
    await Promise.all([fetchCategories('ALL'), fetchProducts(currentQuery)]);
  }, [fetchCategories, fetchProducts, currentQuery]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    categoryFilter !== 'All' ||
    stockFilter !== 'All' ||
    statusFilter !== 'Active' ||
    sortBy !== 'name-asc';

  const handleClearFilters = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setCategoryFilter('All');
    setStockFilter('All');
    setStatusFilter('Active');
    setSortBy('name-asc');
    setCurrentPage(1);
  };

  const handleAddSubmit = async (input: CreateProductInput) => {
    const res = await createProductApi(input);
    if (res.ok && res.product) {
      setFeedbackMessage(`Added "${res.product.name}" (${res.product.sku}) to the catalog.`);
      await reloadAll();
    }
    return res;
  };

  const handleEditSubmit = async (id: string, input: UpdateProductInput) => {
    const res = await updateProductApi(id, input);
    if (res.ok && res.product) {
      setFeedbackMessage(`Updated "${res.product.name}" (${res.product.sku}).`);
      await reloadAll();
    }
    return res;
  };

  const handleConfirmArchive = async (product: Product) => {
    setArchiveError(null);
    const nextStatus = product.status === 'Active' ? 'Inactive' : 'Active';
    const res = await setProductStatusApi(product.id, nextStatus);
    if (!res.ok) {
      setArchiveError(res.error ?? 'Could not update product status.');
      return;
    }
    setFeedbackMessage(
      nextStatus === 'Inactive'
        ? `Archived "${product.name}". It is now hidden from POS selection.`
        : `Restored "${product.name}". It is now active on POS.`,
    );
    setArchivingProduct(null);
    await reloadAll();
  };

  const handleCategoryUpdate = async (id: string, name: string) => {
    const res = await updateCategory(id, name);
    if (res.ok) {
      await fetchProducts(currentQuery);
    }
    return res;
  };

  const totalPages = Math.max(1, pagination.totalPages);
  const safePage = Math.min(currentPage, totalPages);

  return (
    <PageContainer>
      <PageHeader
        title="Items & Inventory"
        subtitle="Manage catalog SKUs / item codes, categories, pricing, GST rates, thresholds, and stock health"
        actions={
          canManageProducts ? (
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <button
                type="button"
                onClick={() => {
                  setFeedbackMessage(null);
                  setIsCategoriesModalOpen(true);
                }}
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  category
                </span>
                <span>Manage Categories</span>
              </button>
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
                <span>Add Item</span>
              </button>
            </div>
          ) : undefined
        }
      />

      {feedbackMessage && (
        <AlertBanner id="products-feedback" variant="success">
          {feedbackMessage}
        </AlertBanner>
      )}

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex-1 min-w-[240px]">
            <AlertBanner id="products-load-error" variant="error">
              {error}
            </AlertBanner>
          </div>
          <button
            type="button"
            onClick={() => void reloadAll()}
            className="px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface text-light-primary hover:bg-light-primary-tint font-label text-label-md whitespace-nowrap"
          >
            Retry
          </button>
        </div>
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
                Items Catalog
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Search by name, SKU / Item Code, or barcode and filter by category or stock health
              </p>
            </div>
            <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
              Showing {products.length} of {pagination.totalItems} items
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
                placeholder="Search name, SKU / Item Code, or barcode..."
                aria-label="Search items by name, SKU / Item Code, or barcode"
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
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.isActive ? cat.name : `${cat.name} (Inactive)`}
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
              onChange={(e) => {
                setSortBy(e.target.value as SortOption);
                setCurrentPage(1);
              }}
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

        {/* Loading / Empty / Table */}
        {isLoading ? (
          <div className="p-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant">
            Loading products...
          </div>
        ) : products.length === 0 ? (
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
                      Item Name
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      SKU / Item Code
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      Category
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                      Sale Price (Excl. Tax)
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
                  {products.map((product) => {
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
                                  onClick={() => {
                                    setArchiveError(null);
                                    setArchivingProduct(product);
                                  }}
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
              {products.map((product) => {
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
                            onClick={() => {
                              setArchiveError(null);
                              setArchivingProduct(product);
                            }}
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
                disabled={safePage <= 1 || isLoading}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages || isLoading}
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
          categories={categories}
          isSubmitting={isMutating}
          onClose={() => setFormState(null)}
          onSubmitAdd={handleAddSubmit}
          onSubmitEdit={handleEditSubmit}
        />
      )}

      <ManageCategoriesModal
        isOpen={isCategoriesModalOpen}
        categories={categories}
        isLoading={isCategoriesLoading}
        isMutating={isMutating}
        onClose={() => setIsCategoriesModalOpen(false)}
        onCreate={createCategory}
        onUpdate={handleCategoryUpdate}
        onToggleStatus={setCategoryStatus}
        onDelete={async (id) => {
          const res = await deleteCategory(id);
          if (res.ok && categoryFilter === id) {
            setCategoryFilter('All');
          }
          return res;
        }}
      />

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
        isSubmitting={isMutating}
        error={archiveError}
        onClose={() => {
          setArchiveError(null);
          setArchivingProduct(null);
        }}
        onConfirm={(prod) => void handleConfirmArchive(prod)}
      />
    </PageContainer>
  );
}
