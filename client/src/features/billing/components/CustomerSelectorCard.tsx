import { useMemo, useState } from 'react';
import type { PosCustomer } from '../types';
import { formatPaiseToINR } from '../utils/billingCalculations';

interface CustomerSelectorCardProps {
  customers: readonly PosCustomer[];
  walkInCustomer: PosCustomer;
  selectedCustomer: PosCustomer;
  onSelectCustomer: (customer: PosCustomer) => void;
}

const TYPE_BADGE_CLASSES = {
  Wholesale: 'bg-info-container text-on-info-container',
  Retail: 'bg-light-secondary-container text-light-on-secondary-container',
  'Walk-in': 'bg-light-primary-tint text-light-on-primary-tint',
} as const;

export function CustomerSelectorCard({
  customers,
  walkInCustomer,
  selectedCustomer,
  onSelectCustomer,
}: CustomerSelectorCardProps) {
  const [isSelecting, setIsSelecting] = useState(false);
  const [query, setQuery] = useState('');

  const filteredCustomers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q),
    );
  }, [customers, query]);

  const handleChoose = (customer: PosCustomer) => {
    onSelectCustomer(customer);
    setIsSelecting(false);
    setQuery('');
  };

  return (
    <section
      aria-labelledby="customer-selection-heading"
      className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-md min-w-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <h2
          id="customer-selection-heading"
          className="font-headline text-headline-sm text-light-on-surface"
        >
          Customer Selection
        </h2>
        <div className="flex items-center gap-gutter-sm">
          {selectedCustomer.id !== walkInCustomer.id && (
            <button
              type="button"
              onClick={() => handleChoose(walkInCustomer)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface text-light-on-surface-variant hover:bg-light-surface-container-low font-label text-label-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              Walk-in Customer
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsSelecting((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface text-light-primary hover:bg-light-primary-tint font-label text-label-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              {isSelecting ? 'close' : 'swap_horiz'}
            </span>
            <span>{isSelecting ? 'Cancel' : 'Change Customer'}</span>
          </button>
        </div>
      </div>

      {/* Selected Customer Card */}
      <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm">
        <div className="flex flex-col gap-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-gutter-xs">
            <span className="font-headline text-title-md text-light-on-surface truncate">
              {selectedCustomer.name}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full font-label text-label-sm ${TYPE_BADGE_CLASSES[selectedCustomer.type]}`}
            >
              {selectedCustomer.type}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-mono-sm text-light-on-surface-variant">
            <span>{selectedCustomer.code}</span>
            <span>{selectedCustomer.phone}</span>
          </div>
          {selectedCustomer.address && (
            <span className="font-body text-body-sm text-light-on-surface-variant truncate">
              {selectedCustomer.address}
            </span>
          )}
        </div>

        {selectedCustomer.previousOutstandingPaise > 0 && (
          <div className="px-gutter-sm py-1.5 rounded bg-warning-container border border-light-outline-variant flex items-center gap-gutter-xs shrink-0">
            <span
              className="material-symbols-outlined text-[18px] text-on-warning-container"
              aria-hidden="true"
            >
              account_balance
            </span>
            <div className="flex flex-col leading-tight">
              <span className="font-label text-label-sm text-on-warning-container">
                Previous Outstanding
              </span>
              <span className="font-headline text-title-md text-on-warning-container tabular-nums">
                {formatPaiseToINR(selectedCustomer.previousOutstandingPaise)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Expandable Search & Picker */}
      {isSelecting && (
        <div className="flex flex-col gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant">
          <div className="relative flex items-center">
            <span
              className="material-symbols-outlined text-[18px] text-light-outline absolute left-3 pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              id="pos-customer-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search customer by name, phone, or code..."
              aria-label="Search customer by name, phone, or code"
              className="w-full pl-9 pr-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            />
          </div>

          <div className="max-h-56 overflow-y-auto border border-light-outline-variant rounded divide-y divide-light-outline-variant">
            {filteredCustomers.length === 0 ? (
              <div className="p-gutter-md text-center font-body text-body-sm text-light-on-surface-variant">
                No customers match &ldquo;{query}&rdquo;.
              </div>
            ) : (
              filteredCustomers.map((customer) => {
                const isSelected = customer.id === selectedCustomer.id;
                return (
                  <button
                    key={customer.id}
                    type="button"
                    onClick={() => handleChoose(customer)}
                    className={`w-full px-gutter-sm py-2.5 flex items-center justify-between gap-gutter-sm text-left transition-colors duration-state-change focus-visible:outline-none focus-visible:bg-light-primary-tint ${
                      isSelected
                        ? 'bg-light-primary-tint/70'
                        : 'hover:bg-light-surface-container-low'
                    }`}
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="font-label text-label-md text-light-on-surface truncate">
                        {customer.name}
                      </span>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">
                        {customer.code} • {customer.phone}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full font-label text-label-sm shrink-0 ${TYPE_BADGE_CLASSES[customer.type]}`}
                    >
                      {customer.type}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </section>
  );
}
