import { Link } from 'react-router-dom';
import { MOCK_RECENT_MOVEMENTS } from '../data/mockDashboardData';

const MOVEMENT_BADGE_CLASS = {
  success: 'bg-success-container text-on-success-container',
  info: 'bg-info-container text-on-info-container',
  warning: 'bg-warning-container text-on-warning-container',
} as const;

export function InventoryOverviewCard() {
  return (
    <section
      aria-labelledby="inventory-overview-heading"
      className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md min-w-0"
    >
      <div className="flex items-start justify-between gap-gutter-sm">
        <div className="flex flex-col gap-0.5">
          <h2
            id="inventory-overview-heading"
            className="font-headline text-headline-sm text-light-on-surface"
          >
            Inventory Overview
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Stock health across supermarket aisles &amp; godown
          </p>
        </div>
        <Link
          to="/inventory/products"
          className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap shrink-0"
        >
          Manage Stock
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
        <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-0.5">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Total Products
          </span>
          <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
            1,842
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">Active SKUs</span>
        </div>

        <div className="p-gutter-sm rounded bg-warning-container/60 border border-light-outline-variant flex flex-col gap-0.5">
          <span className="font-label text-label-sm text-on-warning-container">
            Low Stock Products
          </span>
          <span className="font-headline text-headline-md text-on-warning-container tabular-nums">
            18
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Below reorder level
          </span>
        </div>

        <div className="p-gutter-sm rounded bg-light-error-container/60 border border-light-outline-variant flex flex-col gap-0.5">
          <span className="font-label text-label-sm text-light-on-error-container">
            Out-of-Stock Products
          </span>
          <span className="font-headline text-headline-md text-light-on-error-container tabular-nums">
            5
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Immediate restock needed
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-gutter-sm">
        <h3 className="font-label text-label-md text-light-on-surface-variant">
          Recent Stock Movements
        </h3>
        <div className="border border-light-outline-variant rounded divide-y divide-light-outline-variant">
          {MOCK_RECENT_MOVEMENTS.map((movement) => (
            <div
              key={movement.id}
              className="px-gutter-sm py-2.5 flex items-center justify-between gap-gutter-sm"
            >
              <div className="flex items-center gap-gutter-sm min-w-0">
                <span
                  className="material-symbols-outlined text-[18px] text-light-on-surface-variant shrink-0"
                  aria-hidden="true"
                >
                  {movement.icon}
                </span>
                <div className="flex flex-col min-w-0">
                  <span className="font-label text-label-md text-light-on-surface truncate">
                    {movement.title}
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                    {movement.subtitle}
                  </span>
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-sm font-label text-label-sm tabular-nums whitespace-nowrap shrink-0 ${MOVEMENT_BADGE_CLASS[movement.tone]}`}
              >
                {movement.badge}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
