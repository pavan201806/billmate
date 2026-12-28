import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AuthCenteredLayout } from '../../../components/layout/AuthCenteredLayout';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { BrandHeader } from '../../../components/ui/BrandHeader';
import { PasswordField } from '../../../components/ui/PasswordField';
import { extractApiError } from '../../../lib/apiClient';
import { authApi } from '../api/authApi';
import { resetPasswordFormSchema } from '../schemas/authSchemas';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const initialToken = searchParams.get('token')?.trim() ?? '';

  const [token, setToken] = useState(initialToken);
  const [showTokenInput, setShowTokenInput] = useState(!initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [tokenExpiredError, setTokenExpiredError] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Strip raw reset token from address bar once captured in memory.
  useEffect(() => {
    if (initialToken && typeof window !== 'undefined') {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, [initialToken]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setTokenExpiredError(false);
    setSuccessMessage(null);

    const parsed = resetPasswordFormSchema.safeParse({
      token,
      newPassword,
      confirmPassword,
    });

    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Please check the form fields.');
      return;
    }

    setIsSubmitting(true);
    try {
      const data = await authApi.resetPassword(parsed.data);
      setSuccessMessage(data.message);
      setNewPassword('');
      setConfirmPassword('');
      setToken('');
    } catch (err) {
      const apiErr = extractApiError(err);
      if (apiErr.code === 'INVALID_OR_EXPIRED_TOKEN') {
        setTokenExpiredError(true);
      }
      setErrorMessage(apiErr.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthCenteredLayout>
      <BrandHeader />

      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-lg text-light-on-surface">Reset Password</h1>
        <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
          Create a new strong password for your BillMate staff account.
        </p>
      </div>

      {errorMessage && (
        <AlertBanner id="reset-error" variant="error">
          {errorMessage}{' '}
          {tokenExpiredError && (
            <Link to="/forgot-password" className="underline font-label">
              Request a new link
            </Link>
          )}
        </AlertBanner>
      )}

      {successMessage && (
        <AlertBanner id="reset-success" variant="success">
          {successMessage}
        </AlertBanner>
      )}

      {!successMessage && (
        <form
          id="reset-form"
          className="flex flex-col gap-gutter-md"
          onSubmit={handleSubmit}
          noValidate
        >
          {showTokenInput && (
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="reset-token"
                className="font-label text-label-md text-light-on-surface"
              >
                Reset Token
              </label>
              <input
                id="reset-token"
                name="token"
                type="text"
                required
                disabled={isSubmitting}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste the reset token from your email"
                className="w-full px-3 py-2.5 rounded bg-light-surface border border-light-outline-variant font-mono text-mono-sm text-light-on-surface placeholder:font-body placeholder:text-body-md placeholder:text-light-outline focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none disabled:bg-light-surface-container-low"
              />
            </div>
          )}

          <PasswordField
            id="reset-new-pwd"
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
            id="reset-confirm-pwd"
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

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isSubmitting && (
              <span
                className="material-symbols-outlined text-[18px] animate-spin"
                aria-hidden="true"
              >
                progress_activity
              </span>
            )}
            <span>{isSubmitting ? 'Resetting...' : 'Reset Password'}</span>
          </button>

          {!showTokenInput && (
            <button
              type="button"
              onClick={() => setShowTokenInput(true)}
              className="self-start font-label text-label-sm text-light-on-surface-variant hover:underline"
            >
              Enter token manually
            </button>
          )}
        </form>
      )}

      <div className="pt-gutter-md border-t border-light-outline-variant">
        <Link
          to="/login"
          className="inline-flex items-center gap-1 font-label text-label-md text-light-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
            arrow_back
          </span>
          <span>Back to Sign In</span>
        </Link>
      </div>
    </AuthCenteredLayout>
  );
}
