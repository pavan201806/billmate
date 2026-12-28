import { useEffect, useState } from 'react';
import { extractApiError } from '../../../lib/apiClient';
import { staffApi } from '../api/staffApi';
import { isLastActiveOwner, isSameActor } from '../utils/staffHelpers';
import type { CurrentActorContext, StaffAccountStatus, StaffMember } from '../types';

interface StaffStatusModalProps {
  member: StaffMember;
  staffList: readonly StaffMember[];
  nextStatus: StaffAccountStatus;
  currentActor: CurrentActorContext | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function StaffStatusModal({
  member,
  staffList,
  nextStatus,
  currentActor,
  onClose,
  onSuccess,
}: StaffStatusModalProps) {
  const staff = staffList;
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isDeactivating = nextStatus === 'Inactive';
  const blockedSelf = isDeactivating && isSameActor(member, currentActor);
  const blockedLastOwner = isDeactivating && isLastActiveOwner(staff, member);
  const isBlocked = blockedSelf || blockedLastOwner;

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const handleConfirm = async () => {
    if (isSubmitting) return;
    setError(null);
    setIsSubmitting(true);
    try {
      await staffApi.setStaffStatus(member.id, nextStatus === 'Active' ? 'ACTIVE' : 'INACTIVE');
      onSuccess(
        `${member.name} has been ${nextStatus === 'Active' ? 'reactivated' : 'deactivated'}.`,
      );
      onClose();
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-light-inverse-surface/40 flex items-center justify-center p-gutter-md"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="staff-status-title"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-lg max-w-md w-full p-gutter-lg flex flex-col gap-gutter-md"
      >
        <div className="flex items-start justify-between gap-gutter-sm">
          <h2
            id="staff-status-title"
            className="font-headline text-headline-sm text-light-on-surface"
          >
            {isDeactivating ? 'Deactivate Staff Account' : 'Reactivate Staff Account'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close confirmation"
            className="w-8 h-8 rounded inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {(error || isBlocked) && (
          <div
            role="alert"
            className="px-gutter-md py-gutter-sm rounded bg-light-error-container border border-light-outline-variant text-light-on-error-container font-body text-body-sm"
          >
            {error ??
              (blockedSelf
                ? 'You cannot deactivate your own account.'
                : 'The last active Owner account cannot be deactivated.')}
          </div>
        )}

        <p className="font-body text-body-sm text-light-on-surface-variant">
          {isDeactivating ? (
            <>
              Are you sure you want to deactivate <strong>{member.name}</strong> (
              <code className="font-mono text-mono-sm">@{member.username}</code>)? Their record will
              be preserved for audit history and will never be permanently deleted.
            </>
          ) : (
            <>
              Reactivate <strong>{member.name}</strong> (
              <code className="font-mono text-mono-sm">@{member.username}</code>) so they can sign
              in again?
            </>
          )}
        </p>

        <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-md py-2 rounded bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isBlocked}
            onClick={handleConfirm}
            className={`px-gutter-md py-2 rounded font-label text-label-lg disabled:opacity-50 disabled:cursor-not-allowed ${
              isDeactivating
                ? 'bg-light-error text-light-on-error hover:opacity-90'
                : 'bg-light-primary-container text-light-on-primary-container hover:bg-light-primary'
            }`}
          >
            {isDeactivating ? 'Confirm Deactivate' : 'Confirm Reactivate'}
          </button>
        </div>
      </div>
    </div>
  );
}
