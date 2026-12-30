import { useEffect } from 'react';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import type { Customer } from '../types';

interface CustomerDetailModalProps {
  customer: Customer | null;
  canManage: boolean;
  onClose: () => void;
  onEdit: (customer: Customer) => void;
}

const getInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

export function CustomerDetailModal({
  customer,
  canManage,
  onClose,
  onEdit,
}: CustomerDetailModalProps) {
  useEffect(() => {
    if (!customer) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [customer, onClose]);

  if (!customer) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-light-on-surface/50"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-detail-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-light-surface border border-light-outline-variant rounded-lg shadow-lg p-gutter-lg flex flex-col gap-gutter-md"
      >
        <div className="flex items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <span className="w-11 h-11 rounded-full bg-light-primary-tint text-light-on-primary-tint font-label text-label-lg inline-flex items-center justify-center shrink-0">
              {getInitials(customer.name)}
            </span>
            <div className="flex flex-col gap-1 min-w-0">
              <h2
                id="customer-detail-title"
                className="font-headline text-headline-md text-light-on-surface truncate"
              >
                {customer.name}
              </h2>
              <div className="flex flex-wrap items-center gap-gutter-xs">
                <span className="px-2 py-0.5 rounded-sm bg-light-secondary-container font-mono text-mono-sm text-light-on-surface">
                  {customer.customerCode}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                    customer.customerType === 'Wholesale'
                      ? 'bg-info-container text-on-info-container'
                      : 'bg-light-secondary-container text-light-on-secondary-container'
                  }`}
                >
                  {customer.customerType}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                    customer.status === 'Active'
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-light-secondary-container text-light-on-surface-variant'
                  }`}
                >
                  {customer.status}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close customer details"
            className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Phone Number
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface">{customer.phone}</span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Email
            </span>
            <span className="font-body text-body-sm text-light-on-surface break-all">
              {customer.email || '—'}
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              GSTIN
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface">
              {customer.gstin || '—'}
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Credit Limit
            </span>
            <span className="font-headline text-title-md text-light-on-surface tabular-nums">
              {customer.creditLimitPaise !== undefined
                ? formatPaiseToINR(customer.creditLimitPaise)
                : 'Not set'}
            </span>
          </div>
          <div className="sm:col-span-2 p-gutter-sm rounded bg-warning-container/60 border border-light-outline-variant flex items-center justify-between gap-2">
            <div className="flex flex-col">
              <span className="font-label text-label-sm text-on-warning-container">
                Current Outstanding Balance
              </span>
              {customer.openingBalancePaise !== undefined && (
                <span className="font-body text-label-sm text-on-warning-container/80 tabular-nums">
                  Opening balance: {formatPaiseToINR(customer.openingBalancePaise)}
                </span>
              )}
            </div>
            <span className="font-headline text-headline-sm text-on-warning-container tabular-nums">
              {formatPaiseToINR(customer.outstandingBalancePaise)}
            </span>
          </div>
          <div className="sm:col-span-2 p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Assigned Beat
            </span>
            {customer.beat ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
                <span className="font-title text-title-md text-light-on-surface">
                  {customer.beat.name}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-light-secondary-container font-mono text-mono-sm text-light-on-surface">
                  {customer.beat.beatCode}
                </span>
                {customer.beat.status === 'Inactive' && (
                  <span className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
                    Inactive Beat
                  </span>
                )}
                {customer.beat.area && (
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Area: {customer.beat.area}
                  </span>
                )}
                {customer.beat.assignedSalespersonName && (
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Salesperson: {customer.beat.assignedSalespersonName}
                  </span>
                )}
              </div>
            ) : (
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Unassigned
              </span>
            )}
          </div>
          <div className="sm:col-span-2 p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Address
            </span>
            <span className="font-body text-body-sm text-light-on-surface">
              {customer.address || '—'}
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Created Date
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface">
              {customer.createdAt}
            </span>
          </div>
          <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
            <span className="block font-label text-label-sm text-light-on-surface-variant">
              Last Updated
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface">
              {customer.updatedAt}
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
              onClick={() => onEdit(customer)}
              className="inline-flex items-center gap-1 px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                edit
              </span>
              <span>Edit Customer</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
