import { useEffect } from 'react';
import { formatInvoiceDateTime } from '../../billing-history/utils/billingHistoryUtils';
import {
  getRoleDefaultPermissions,
  PERMISSION_LABELS,
  ROLE_BADGE_CLASSES,
  ROLE_LABELS,
} from '../constants/rolePermissions';
import type { StaffMember } from '../types';

interface StaffDetailModalProps {
  member: StaffMember;
  isCurrentUser: boolean;
  onClose: () => void;
}

export function StaffDetailModal({ member, isCurrentUser, onClose }: StaffDetailModalProps) {
  const effectivePermissions = getRoleDefaultPermissions(member.role);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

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
        aria-labelledby="staff-detail-title"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-lg max-w-lg w-full max-h-[92vh] overflow-y-auto flex flex-col"
      >
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div className="flex flex-col">
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                id="staff-detail-title"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                {member.name}
              </h2>
              {isCurrentUser && (
                <span className="px-2 py-0.5 rounded-full bg-light-primary-tint text-light-on-primary-tint font-label text-label-sm">
                  You
                </span>
              )}
            </div>
            <span className="font-mono text-mono-sm text-light-on-surface-variant">
              @{member.username}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close staff details"
            className="w-8 h-8 rounded inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <div className="p-gutter-lg flex flex-col gap-gutter-md">
          <div className="grid grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-on-surface-variant">Role</span>
              <span
                className={`self-start px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${ROLE_BADGE_CLASSES[member.role]}`}
              >
                {ROLE_LABELS[member.role]}
              </span>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-on-surface-variant">Status</span>
              <span
                className={`self-start px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${
                  member.status === 'Active'
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-light-surface-container text-light-on-surface-variant'
                }`}
              >
                {member.status}
              </span>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-on-surface-variant">Email</span>
              <span className="font-body text-body-sm text-light-on-surface break-all">
                {member.email ?? '—'}
              </span>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-on-surface-variant">Phone</span>
              <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                {member.phone ?? '—'}
              </span>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Last Login
              </span>
              <span className="font-body text-body-sm text-light-on-surface tabular-nums">
                {member.lastLoginAt ? formatInvoiceDateTime(member.lastLoginAt) : 'Never logged in'}
              </span>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Created / Updated
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                {member.createdAt} / {member.updatedAt}
              </span>
            </div>
          </div>

          <div className="pt-gutter-sm border-t border-light-outline-variant flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface">
              Default Role Capabilities ({member.role})
            </span>
            <ul className="flex flex-col gap-1">
              {effectivePermissions.map((code) => (
                <li
                  key={code}
                  className="flex items-center justify-between gap-2 px-gutter-sm py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant"
                >
                  <span className="font-body text-body-sm text-light-on-surface">
                    {PERMISSION_LABELS[code]}
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant">
                    {code}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="px-gutter-sm py-2 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface-variant">
            Security fields (passwords, hashes, refresh tokens, and session secrets) are never
            stored or displayed in the Staff Directory.
          </div>
        </div>

        <div className="px-gutter-lg py-gutter-md border-t border-light-outline-variant flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-md py-2 rounded bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
