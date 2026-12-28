import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AuthCenteredLayout } from '../../../components/layout/AuthCenteredLayout';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { BrandHeader } from '../../../components/ui/BrandHeader';
import { extractApiError } from '../../../lib/apiClient';
import { authApi } from '../api/authApi';
import { forgotPasswordFormSchema } from '../schemas/authSchemas';

export function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const parsed = forgotPasswordFormSchema.safeParse({ identifier });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Please enter your username or email.');
      return;
    }

    setIsSubmitting(true);
    try {
      const data = await authApi.forgotPassword(parsed.data);
      setSuccessMessage(data.message);
    } catch (err) {
      setErrorMessage(extractApiError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthCenteredLayout>
      <BrandHeader />

      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-lg text-light-on-surface">Forgot Password</h1>
        <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
          Enter your registered staff username or email address to receive a password reset link.
        </p>
      </div>

      {errorMessage && (
        <AlertBanner id="forgot-error" variant="error">
          {errorMessage}
        </AlertBanner>
      )}

      {successMessage && (
        <AlertBanner id="forgot-success" variant="success">
          {successMessage}
        </AlertBanner>
      )}

      <form
        id="forgot-form"
        className="flex flex-col gap-gutter-md"
        onSubmit={handleSubmit}
        noValidate
      >
        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="forgot-email" className="font-label text-label-md text-light-on-surface">
            Staff Username or Email
          </label>
          <input
            id="forgot-email"
            name="identifier"
            type="text"
            autoComplete="username"
            required
            disabled={isSubmitting}
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="Enter your staff email or username"
            className="w-full px-3 py-2.5 rounded bg-light-surface border border-light-outline-variant font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant"
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {isSubmitting && (
            <span className="material-symbols-outlined text-[18px] animate-spin" aria-hidden="true">
              progress_activity
            </span>
          )}
          <span>{isSubmitting ? 'Sending...' : 'Send Reset Link'}</span>
        </button>
      </form>

      <div className="pt-gutter-md border-t border-light-outline-variant flex items-center justify-between gap-gutter-sm">
        <Link
          to="/login"
          className="inline-flex items-center gap-1 font-label text-label-md text-light-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
            arrow_back
          </span>
          <span>Back to Sign In</span>
        </Link>
        <Link
          to="/reset-password"
          className="font-label text-label-sm text-light-on-surface-variant hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
        >
          Have a reset token?
        </Link>
      </div>
    </AuthCenteredLayout>
  );
}
