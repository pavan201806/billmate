import { useEffect } from 'react';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import type { Customer } from '../types';

interface CustomerStatusModalProps {
  customer: Customer | null;
  isSubmitting?: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: (customer: Customer) => void;
}

export function CustomerStatusModal({
  customer,
  isSubmitting = false,
  error = null,
  onClose,
  onConfirm,
}: CustomerStatusModalProps) {
  useEffect(() => {
    if (!customer) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [customer, onClose, isSubmitting]);

  if (!customer) return null;

  const isDeactivating = customer.status === 'Active';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-light-on-surface/50"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-status-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-lg shadow-lg p-gutter-lg flex flex-col gap-gutter-md"
      >
        <div className="flex items-start gap-gutter-sm">
          <span
            className={`w-10 h-10 rounded-full inline-flex items-center justify-center shrink-0 ${
              isDeactivating
                ? 'bg-warning-container text-on-warning-container'
                : 'bg-success-container text-on-success-container'
            }`}
          >
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              {isDeactivating ? 'person_off' : 'person_check'}
            </span>
          </span>
          <div className="flex flex-col gap-1">
            <h2
              id="customer-status-title"
              className="font-headline text-headline-sm text-light-on-surface"
            >
              {isDeactivating ? `Deactivate ${customer.name}?` : `Reactivate ${customer.name}?`}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {isDeactivating
                ? 'Deactivating this customer preserves their record and balance history, while hiding them from POS customer selection.'
                : 'Reactivating this customer makes them selectable again on the New Billing (POS) screen.'}
            </p>
          </div>
        </div>

        {error && (
          <AlertBanner id="customer-status-error" variant="error">
            {error}
          </AlertBanner>
        )}

        <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => onConfirm(customer)}
            className={`px-gutter-md py-2 rounded font-label text-label-md transition-colors duration-state-change disabled:opacity-60 ${
              isDeactivating
                ? 'bg-light-error text-light-on-error hover:bg-light-error/90'
                : 'bg-light-primary-container text-light-on-primary-container hover:bg-light-primary'
            }`}
          >
            {isSubmitting
              ? isDeactivating
                ? 'Deactivating...'
                : 'Reactivating...'
              : isDeactivating
                ? 'Deactivate Customer'
                : 'Reactivate Customer'}
          </button>
        </div>
      </div>
    </div>
  );
}
