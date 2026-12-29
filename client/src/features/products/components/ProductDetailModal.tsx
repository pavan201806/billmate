import { useEffect } from 'react';
import { formatPaiseToINR, getStockStatus } from '../../billing/utils/billingCalculations';
import type { Product } from '../types';

interface ProductDetailModalProps {
  product: Product | null;
  canManage: boolean;
  onClose: () => void;
  onEdit: (product: Product) => void;
}

const STOCK_BADGE = {
  'In Stock': 'bg-success-container text-on-success-container',
  'Low Stock': 'bg-warning-container text-on-warning-container',
  'Out of Stock': 'bg-light-error-container text-light-on-error-container',
} as const;

export function ProductDetailModal({
  product,
  canManage,
  onClose,
  onEdit,
}: ProductDetailModalProps) {
  useEffect(() => {
    if (!product) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const stockStatus = getStockStatus(product);
  const marginPaise = product.sellingPricePaise - product.purchasePricePaise;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-light-on-surface/50"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-detail-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-light-surface border border-light-outline-variant rounded-lg shadow-lg p-gutter-lg flex flex-col gap-gutter-md"
      >
        <div className="flex items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
          <div className="flex flex-col gap-1 min-w-0">
            <h2
              id="product-detail-title"
              className="font-headline text-headline-md text-light-on-surface"
            >
              {product.name}
            </h2>
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <span className="px-2 py-0.5 rounded-sm bg-light-secondary-container font-mono text-mono-sm text-light-on-surface">
                {product.sku}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                  product.status === 'Active'
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-light-secondary-container text-light-on-surface-variant'
                }`}
              >
                {product.status}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full font-label text-label-sm ${STOCK_BADGE[stockStatus]}`}
              >
                {stockStatus}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product details"
            className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {product.description && (
          <p className="font-body text-body-sm text-light-on-surface-variant">
            {product.description}
          </p>
        )}

        <div className="grid grid-cols-2 gap-gutter-sm">
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Category
            </span>
            <span className="font-label text-label-md text-light-on-surface">
              {product.category}
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Barcode
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface">
              {product.barcode || '—'}
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Purchase Price
            </span>
            <span className="font-headline text-title-md text-light-on-surface tabular-nums">
              {formatPaiseToINR(product.purchasePricePaise)}
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Sale Price (Excl. Tax) (Margin: {formatPaiseToINR(marginPaise)})
            </span>
            <span className="font-headline text-title-md text-light-primary tabular-nums">
              {formatPaiseToINR(product.sellingPricePaise)}
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Available Stock
            </span>
            <span className="font-headline text-title-md text-light-on-surface tabular-nums">
              {product.availableStock} {product.unit}
              {product.availableStock === 1 ? '' : 's'}
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Min Stock Threshold
            </span>
            <span className="font-headline text-title-md text-light-on-surface tabular-nums">
              {product.lowStockThreshold} {product.unit}
              {product.lowStockThreshold === 1 ? '' : 's'}
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              GST Rate
            </span>
            <span className="font-label text-label-md text-light-on-surface tabular-nums">
              {product.taxRatePercent}%
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Created Date
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface">
              {product.createdAt}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md"
          >
            Close
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => onEdit(product)}
              className="inline-flex items-center gap-1 px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                edit
              </span>
              <span>Edit Item</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
