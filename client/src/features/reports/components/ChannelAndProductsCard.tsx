import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import type { ProductSalesRow, SalesAnalytics } from '../types';

interface ChannelAndProductsCardProps {
  sales: SalesAnalytics;
  productSalesRows: readonly ProductSalesRow[];
}

export function ChannelAndProductsCard({ sales, productSalesRows }: ChannelAndProductsCardProps) {
  const topProducts = productSalesRows.slice(0, 4);
  const topCategories = sales.categoryBreakdown.slice(0, 3);

  return (
    <section
      aria-labelledby="channel-products-heading"
      className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md h-full min-w-0"
    >
      {/* Channel Split */}
      <div className="flex flex-col gap-gutter-sm">
        <h2
          id="channel-products-heading"
          className="font-headline text-headline-sm text-light-on-surface"
        >
          Channel, Category &amp; Top Products
        </h2>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-light-on-surface">
              Wholesale ({sales.wholesaleSharePercent.toFixed(1)}%)
            </span>
            <span className="font-title text-title-md text-light-on-surface tabular-nums">
              {formatPaiseToINR(sales.wholesaleSalesPaise)}
            </span>
          </div>
          <div
            className="w-full h-2 rounded-full bg-light-surface-container overflow-hidden flex"
            role="presentation"
          >
            <div
              className="h-full bg-light-primary-container transition-all duration-surface-enter"
              style={{ width: `${sales.wholesaleSharePercent}%` }}
            />
            <div
              className="h-full bg-info transition-all duration-surface-enter"
              style={{ width: `${sales.retailSharePercent}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Retail &amp; Walk-in ({sales.retailSharePercent.toFixed(1)}%)
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {formatPaiseToINR(sales.retailSalesPaise)}
            </span>
          </div>
        </div>
      </div>

      {/* Category Breakdown */}
      <div className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-light-outline-variant">
        <span className="font-label text-label-md text-light-on-surface-variant">
          Sales by Product Category
        </span>

        {topCategories.length === 0 ? (
          <p className="font-body text-body-sm text-light-on-surface-variant py-2">
            No category sales recorded in this date range.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
            {topCategories.map((cat) => (
              <div
                key={cat.category}
                className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-0.5 min-w-0"
              >
                <span className="font-label text-label-sm text-light-on-surface-variant truncate">
                  {cat.category}
                </span>
                <span className="font-title text-title-md text-light-on-surface tabular-nums">
                  {formatPaiseToINR(cat.revenuePaise)}
                </span>
                <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                  {cat.sharePercent.toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Top-Selling Products */}
      <div className="flex flex-col gap-1 pt-gutter-sm border-t border-light-outline-variant">
        <div className="flex items-center justify-between gap-2">
          <span className="font-label text-label-md text-light-on-surface-variant">
            Top-Selling Products
          </span>
          <span className="font-label text-label-sm text-light-outline">
            From invoice snapshots
          </span>
        </div>

        {topProducts.length === 0 ? (
          <p className="font-body text-body-sm text-light-on-surface-variant py-2">
            No product sales in this date range.
          </p>
        ) : (
          <div className="divide-y divide-light-outline-variant">
            {topProducts.map((item) => (
              <div
                key={item.productId}
                className="flex items-center justify-between gap-gutter-sm py-1.5"
              >
                <div className="flex flex-col min-w-0">
                  <span className="font-body text-body-sm text-light-on-surface truncate">
                    {item.productName}
                  </span>
                  <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                    {item.quantitySold} {item.unit}
                    {item.quantitySold === 1 ? '' : 's'} • {item.sku}
                  </span>
                </div>
                <span className="font-title text-title-md text-light-on-surface tabular-nums shrink-0">
                  {formatPaiseToINR(item.revenuePaise)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
