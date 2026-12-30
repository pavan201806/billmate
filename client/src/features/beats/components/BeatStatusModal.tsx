import { useEffect, useState } from 'react';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { beatsApi } from '../api/beatsApi';
import type { Beat } from '../types';

interface BeatStatusModalProps {
  beat: Beat | null;
  onClose: () => void;
  onUpdated: (beat: Beat, warning?: string) => void;
}

export function BeatStatusModal({ beat, onClose, onUpdated }: BeatStatusModalProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!beat) return;
    setErrorMessage(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [beat, isSubmitting, onClose]);

  if (!beat) return null;

  const isDeactivating = beat.status === 'Active';

  const handleConfirm = async () => {
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const nextStatus = isDeactivating ? 'Inactive' : 'Active';
      const result = await beatsApi.setBeatStatus(beat.id, nextStatus);
      onUpdated(result.beat, result.warning);
      onClose();
    } catch (err) {
      setErrorMessage(extractApiError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-light-on-surface/50"
      onClick={() => !isSubmitting && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="beat-status-title"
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
              {isDeactivating ? 'route' : 'check_circle'}
            </span>
          </span>
          <div className="flex flex-col gap-1">
            <h2
              id="beat-status-title"
              className="font-headline text-headline-sm text-light-on-surface"
            >
              {isDeactivating ? `Deactivate ${beat.name}?` : `Reactivate ${beat.name}?`}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {isDeactivating
                ? beat.customerCount > 0
                  ? `${beat.customerCount} customer(s) are currently assigned to this beat. Deactivating keeps all existing customer links and historical reports intact, while preventing new assignments.`
                  : 'Deactivating hides this beat from new customer assignments while preserving historical records.'
                : 'Reactivating allows this beat to be assigned to new and existing customers again.'}
            </p>
          </div>
        </div>

        {errorMessage && (
          <AlertBanner id="beat-status-error" variant="error">
            {errorMessage}
          </AlertBanner>
        )}

        <div className="flex items-center justify-end gap-gutter-sm border-t border-light-outline-variant pt-gutter-md">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void handleConfirm()}
            className={`px-gutter-md py-2 rounded font-label text-label-md disabled:opacity-60 ${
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
                ? 'Deactivate Beat'
                : 'Reactivate Beat'}
          </button>
        </div>
      </div>
    </div>
  );
}
