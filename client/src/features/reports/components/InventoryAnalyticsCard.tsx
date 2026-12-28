import type { InventoryAnalytics } from '../types';

interface InventoryAnalyticsCardProps {
  inventory: InventoryAnalytics;
}

export function InventoryAnalyticsCard({ inventory }: InventoryAnalyticsCardProps) {
  return (
    <section
      aria-labelledby="inventory-analytics-heading"
      className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md h-full min-w-0"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-gutter-sm">
        <div className="flex flex-col">
          <h2
            id="inventory-analytics-heading"
            className="font-headline text-headline-sm text-light-on-surface"
          >
            Inventory Insights
          </h2>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Live status across active catalog SKUs (preview data)
          </span>
        </div>
        <span className="font-label text-label-md text-light-primary tabular-nums">
          {inventory.totalActiveProducts} Active SKUs
          {inventory.inactiveCount > 0 ? ` • ${inventory.inactiveCount} inactive` : ''}
        </span>
      </div>

      {/* Stock Status KPI Boxes */}
      <div className="grid grid-cols-3 gap-gutter-sm">
        <div className="p-gutter-sm rounded bg-success-container/60 border border-light-outline-variant flex flex-col">
          <span className="font-label text-label-sm text-on-success-container">In Stock</span>
          <span
            data-testid="inventory-instock-count"
            className="font-title text-title-md text-on-success-container tabular-nums"
          >
            {inventory.inStockCount}
          </span>
        </div>
        <div className="p-gutter-sm rounded bg-warning-container/70 border border-light-outline-variant flex flex-col">
          <span className="font-label text-label-sm text-on-warning-container">Low Stock</span>
          <span
            data-testid="inventory-lowstock-count"
            className="font-title text-title-md text-on-warning-container tabular-nums"
          >
            {inventory.lowStockCount}
          </span>
        </div>
        <div className="p-gutter-sm rounded bg-light-error-container/70 border border-light-outline-variant flex flex-col">
          <span className="font-label text-label-sm text-light-on-error-container">
            Out of Stock
          </span>
          <span
            data-testid="inventory-outofstock-count"
            className="font-title text-title-md text-light-on-error-container tabular-nums"
          >
            {inventory.outOfStockCount}
          </span>
        </div>
      </div>

      {/* Attention Lists */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md pt-gutter-sm border-t border-light-outline-variant">
        <div className="flex flex-col gap-1.5 min-w-0">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Low-Stock Attention
          </span>
          {inventory.lowStockProducts.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant py-1">
              No active products below threshold.
            </p>
          ) : (
            <div className="divide-y divide-light-outline-variant">
              {inventory.lowStockProducts.slice(0, 4).map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="font-body text-body-sm text-light-on-surface truncate">
                    {p.name}
                  </span>
                  <span className="font-label text-label-md text-on-warning-container tabular-nums shrink-0">
                    {p.availableStock} {p.unit}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1.5 min-w-0">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Out-of-Stock Items
          </span>
          {inventory.outOfStockProducts.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant py-1">
              All active SKUs currently have stock.
            </p>
          ) : (
            <div className="divide-y divide-light-outline-variant">
              {inventory.outOfStockProducts.slice(0, 4).map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="font-body text-body-sm text-light-on-surface truncate">
                    {p.name}
                  </span>
                  <span className="font-label text-label-md text-light-on-error-container tabular-nums shrink-0">
                    0 {p.unit}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex items-start gap-gutter-sm">
        <span
          className="material-symbols-outlined text-[16px] text-light-outline shrink-0 mt-0.5"
          aria-hidden="true"
        >
          info
        </span>
        <span className="font-body text-body-sm text-light-on-surface-variant">
          Stock movement history and profit/margin calculations are not shown because persisted
          purchase and transaction logs are not connected yet.
        </span>
      </div>
    </section>
  );
}
