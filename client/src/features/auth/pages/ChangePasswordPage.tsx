import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AuthCenteredLayout } from '../../../components/layout/AuthCenteredLayout';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { BrandHeader } from '../../../components/ui/BrandHeader';
import { PasswordField } from '../../../components/ui/PasswordField';
import { extractApiError } from '../../../lib/apiClient';
import { authApi } from '../api/authApi';
import { changePasswordFormSchema } from '../schemas/authSchemas';
import { useAuthStore } from '../store/useAuthStore';

export function ChangePasswordPage() {
  const user = useAuthStore((s) => s.user);
  const business = useAuthStore((s) => s.business);
  const applyPasswordChange = useAuthStore((s) => s.applyPasswordChange);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const parsed = changePasswordFormSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });

    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Please check the form fields.');
      return;
    }

    setIsSubmitting(true);
    try {
      const data = await authApi.changePassword(parsed.data);
      applyPasswordChange(data);
      setSuccessMessage(data.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setErrorMessage(extractApiError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthCenteredLayout>
      <BrandHeader
        subtitle={business?.name ?? 'Billing & Inventory Suite'}
        rightSlot={
          user ? (
            <span className="px-gutter-sm py-0.5 rounded-full bg-light-primary-tint text-light-on-primary-tint font-label text-label-sm">
              {user.username}
            </span>
          ) : undefined
        }
      />

      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-lg text-light-on-surface">Change Password</h1>
        <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
          Update your staff account password to keep store operations secure.
        </p>
      </div>

      {errorMessage && (
        <AlertBanner id="change-error" variant="error">
          {errorMessage}
        </AlertBanner>
      )}

      {successMessage && (
        <AlertBanner id="change-success" variant="success">
          {successMessage}
        </AlertBanner>
      )}

      <form
        id="change-form"
        className="flex flex-col gap-gutter-md"
        onSubmit={handleSubmit}
        noValidate
      >
        <PasswordField
          id="chg-current"
          name="currentPassword"
          label="Current Password"
          value={currentPassword}
          onChange={setCurrentPassword}
          placeholder="Enter current password"
          autoComplete="current-password"
          required
          disabled={isSubmitting}
          showLabel="Show current password"
          hideLabel="Hide current password"
        />

        <PasswordField
          id="chg-new"
          name="newPassword"
          label="New Password"
          value={newPassword}
          onChange={setNewPassword}
          placeholder="Minimum 8 characters"
          autoComplete="new-password"
          required
          disabled={isSubmitting}
          showLabel="Show new password"
          hideLabel="Hide new password"
        />

        <PasswordField
          id="chg-confirm"
          name="confirmPassword"
          label="Confirm New Password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          placeholder="Re-enter new password"
          autoComplete="new-password"
          required
          disabled={isSubmitting}
          showLabel="Show confirm password"
          hideLabel="Hide confirm password"
        />

        <div className="grid grid-cols-2 gap-gutter-sm pt-gutter-xs">
          <Link
            to="/dashboard"
            className="inline-flex items-center justify-center px-gutter-md py-2.5 rounded bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2.5 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isSubmitting && (
              <span
                className="material-symbols-outlined text-[18px] animate-spin"
                aria-hidden="true"
              >
                progress_activity
              </span>
            )}
            <span>{isSubmitting ? 'Updating...' : 'Update Password'}</span>
          </button>
        </div>
      </form>
    </AuthCenteredLayout>
  );
}
