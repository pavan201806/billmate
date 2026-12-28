import { useEffect, useState, type FormEvent } from 'react';
import type { RoleKey } from '../../../types/auth';
import { ROLE_KEYS, ROLE_LABELS } from '../constants/rolePermissions';
import { staffFormSchema } from '../schemas/staffSchemas';
import { isLastActiveOwner, isSameActor, useStaffStore } from '../store/useStaffStore';
import type { CurrentActorContext, StaffAccountStatus, StaffMember } from '../types';

interface StaffFormModalProps {
  mode: 'add' | 'edit';
  member?: StaffMember;
  currentActor: CurrentActorContext | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function StaffFormModal({
  mode,
  member,
  currentActor,
  onClose,
  onSuccess,
}: StaffFormModalProps) {
  const staff = useStaffStore((s) => s.staff);
  const addStaff = useStaffStore((s) => s.addStaff);
  const updateStaff = useStaffStore((s) => s.updateStaff);

  const [name, setName] = useState(member?.name ?? '');
  const [username, setUsername] = useState(member?.username ?? '');
  const [email, setEmail] = useState(member?.email ?? '');
  const [phone, setPhone] = useState(member?.phone ?? '');
  const [role, setRole] = useState<RoleKey>(member?.role ?? 'BILLING');
  const [status, setStatus] = useState<StaffAccountStatus>(member?.status ?? 'Active');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const editingSelf = mode === 'edit' && member ? isSameActor(member, currentActor) : false;
  const editingLastOwner = mode === 'edit' && member ? isLastActiveOwner(staff, member) : false;
  const roleLocked = editingLastOwner || (editingSelf && member?.role === 'OWNER');
  const statusLocked = editingSelf || editingLastOwner;

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const parsed = staffFormSchema.safeParse({
      name,
      username,
      email,
      phone,
      role,
      status: mode === 'edit' ? status : 'Active',
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setFormError(parsed.error.issues[0]?.message ?? 'Please check the form fields.');
      return;
    }

    if (mode === 'add') {
      const result = addStaff(
        {
          name: parsed.data.name,
          username: parsed.data.username,
          email: parsed.data.email,
          phone: parsed.data.phone,
          role: parsed.data.role,
        },
        currentActor,
      );

      if (!result.ok) {
        if (result.field) {
          setFieldErrors({ [result.field]: result.error ?? 'Invalid value.' });
        }
        setFormError(result.error ?? 'Could not add staff member.');
        return;
      }

      onSuccess(`Added "${result.member?.name}" (mock directory only — no account created yet).`);
      onClose();
      return;
    }

    if (!member) return;

    const result = updateStaff(
      member.id,
      {
        name: parsed.data.name,
        username: parsed.data.username,
        email: parsed.data.email,
        phone: parsed.data.phone,
        role: parsed.data.role,
        status: parsed.data.status,
      },
      currentActor,
    );

    if (!result.ok) {
      if (result.field) {
        setFieldErrors({ [result.field]: result.error ?? 'Invalid value.' });
      }
      setFormError(result.error ?? 'Could not update staff member.');
      return;
    }

    onSuccess(`Updated "${result.member?.name}" in the local staff directory.`);
    onClose();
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
        aria-labelledby="staff-form-modal-title"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-lg max-w-lg w-full max-h-[92vh] overflow-y-auto flex flex-col"
      >
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div>
            <h2
              id="staff-form-modal-title"
              className="font-headline text-headline-sm text-light-on-surface"
            >
              {mode === 'add' ? 'Add New Staff Member' : `Edit Staff — ${member?.name}`}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {mode === 'add'
                ? 'Add a staff profile to the frontend mock directory.'
                : 'Update staff contact details and assigned role.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close staff form"
            className="w-8 h-8 rounded inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="p-gutter-lg flex flex-col gap-gutter-md"
        >
          {formError && (
            <div
              role="alert"
              className="px-gutter-md py-gutter-sm rounded bg-light-error-container border border-light-outline-variant text-light-on-error-container font-body text-body-sm"
            >
              {formError}
            </div>
          )}

          <div className="px-gutter-sm py-2 rounded bg-info-container border border-light-outline-variant text-on-info-container font-body text-body-sm flex items-start gap-2">
            <span
              className="material-symbols-outlined text-[16px] shrink-0 mt-0.5"
              aria-hidden="true"
            >
              info
            </span>
            <span>
              Passwords are <strong>not</strong> collected or stored here. Invite emails and
              temporary password setup require backend staff-provisioning APIs (deferred).
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="staff-name" className="font-label text-label-md text-light-on-surface">
              Full Name <span className="text-light-error">*</span>
            </label>
            <input
              id="staff-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Kiran Patel"
              aria-invalid={Boolean(fieldErrors.name)}
              className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            />
            {fieldErrors.name && (
              <span className="font-body text-body-sm text-light-error">{fieldErrors.name}</span>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="staff-username"
              className="font-label text-label-md text-light-on-surface"
            >
              Username <span className="text-light-error">*</span>
            </label>
            <input
              id="staff-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. kiran.pos4"
              aria-invalid={Boolean(fieldErrors.username)}
              className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-mono text-mono-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            />
            {fieldErrors.username && (
              <span className="font-body text-body-sm text-light-error">
                {fieldErrors.username}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="staff-email"
                className="font-label text-label-md text-light-on-surface"
              >
                Email <span className="text-light-on-surface-variant font-normal">(optional)</span>
              </label>
              <input
                id="staff-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@example.com"
                aria-invalid={Boolean(fieldErrors.email)}
                className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
              />
              {fieldErrors.email && (
                <span className="font-body text-body-sm text-light-error">{fieldErrors.email}</span>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="staff-phone"
                className="font-label text-label-md text-light-on-surface"
              >
                Phone <span className="text-light-on-surface-variant font-normal">(optional)</span>
              </label>
              <input
                id="staff-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9876543210"
                aria-invalid={Boolean(fieldErrors.phone)}
                className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-mono text-mono-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
              />
              {fieldErrors.phone && (
                <span className="font-body text-body-sm text-light-error">{fieldErrors.phone}</span>
              )}
            </div>
          </div>

          <div
            className={`grid grid-cols-1 ${mode === 'edit' ? 'sm:grid-cols-2' : ''} gap-gutter-md`}
          >
            <div className="flex flex-col gap-1">
              <label
                htmlFor="staff-role"
                className="font-label text-label-md text-light-on-surface"
              >
                Role <span className="text-light-error">*</span>
              </label>
              <select
                id="staff-role"
                value={role}
                disabled={roleLocked}
                onChange={(e) => setRole(e.target.value as RoleKey)}
                className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant disabled:cursor-not-allowed"
              >
                {ROLE_KEYS.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              {roleLocked && (
                <span className="font-body text-body-sm text-on-warning-container">
                  {editingLastOwner
                    ? 'Cannot change role of the last active Owner.'
                    : 'You cannot remove your own OWNER role.'}
                </span>
              )}
              {fieldErrors.role && (
                <span className="font-body text-body-sm text-light-error">{fieldErrors.role}</span>
              )}
            </div>

            {mode === 'edit' && (
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="staff-status"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Account Status
                </label>
                <select
                  id="staff-status"
                  value={status}
                  disabled={statusLocked}
                  onChange={(e) => setStatus(e.target.value as StaffAccountStatus)}
                  className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant disabled:cursor-not-allowed"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
                {statusLocked && (
                  <span className="font-body text-body-sm text-on-warning-container">
                    {editingSelf
                      ? 'You cannot deactivate your own account.'
                      : 'Cannot deactivate the last active Owner.'}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
            <button
              type="button"
              onClick={onClose}
              className="px-gutter-md py-2 rounded bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              {mode === 'add' ? 'Create Staff' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
