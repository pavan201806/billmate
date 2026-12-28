import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { BrandHeader } from '../../../components/ui/BrandHeader';
import { PasswordField } from '../../../components/ui/PasswordField';
import { extractApiError } from '../../../lib/apiClient';
import { getSafeNextPath } from '../../../lib/safeRedirect';
import { loginFormSchema } from '../schemas/authSchemas';
import { useAuthStore } from '../store/useAuthStore';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const login = useAuthStore((s) => s.login);
  const isLoading = useAuthStore((s) => s.isLoading);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [businessCode, setBusinessCode] = useState('');
  const [showBusinessCode, setShowBusinessCode] = useState(false);
  const [rememberTerminal, setRememberTerminal] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    const parsed = loginFormSchema.safeParse({
      identifier,
      password,
      businessCode: showBusinessCode && businessCode.trim() ? businessCode.trim() : undefined,
      rememberTerminal,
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
      setErrorMessage(Object.values(nextErrors)[0] ?? 'Please check your login details.');
      return;
    }

    try {
      await login(parsed.data);
      const params = new URLSearchParams(location.search);
      navigate(getSafeNextPath(params.get('next')), { replace: true });
    } catch (err) {
      const apiErr = extractApiError(err);
      if (apiErr.code === 'BUSINESS_CODE_REQUIRED') {
        setShowBusinessCode(true);
      }
      setErrorMessage(apiErr.message);
    }
  };

  return (
    <main className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-light-background text-light-on-surface">
      {/* Left Section: Business Visual & Value Proposition */}
      <section
        aria-label="BillMate overview"
        className="lg:col-span-6 bg-light-surface border-b lg:border-b-0 lg:border-r border-light-outline-variant p-gutter-lg lg:p-gutter-xl flex flex-col justify-between gap-gutter-lg"
      >
        <BrandHeader size="md" subtitle="Wholesale & Retail" />

        <div className="max-w-lg mx-auto w-full flex flex-col gap-gutter-lg py-gutter-md">
          <div className="bg-light-surface-container-low border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <span className="w-2.5 h-2.5 rounded-full bg-success" aria-hidden="true" />
                <span className="font-label text-label-md text-light-on-surface">
                  Main Depot • BLR
                </span>
              </div>
              <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                4 Counters Active
              </span>
            </div>

            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="p-gutter-sm rounded bg-light-surface border border-light-outline-variant flex flex-col gap-0.5 min-w-0">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Wholesale &amp; Retail
                </span>
                <span className="font-headline text-headline-sm text-light-on-surface tabular-nums truncate">
                  Case + Unit POS
                </span>
              </div>
              <div className="p-gutter-sm rounded bg-light-surface border border-light-outline-variant flex flex-col gap-0.5 min-w-0">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  UPI &amp; Cash Ledger
                </span>
                <span className="font-headline text-headline-sm text-on-success-container tabular-nums truncate">
                  Live Collections
                </span>
              </div>
            </div>

            <div
              className="p-gutter-sm rounded bg-light-surface border border-light-outline-variant flex items-end justify-between gap-2 h-24 pt-4"
              aria-hidden="true"
            >
              <div className="w-full bg-light-primary-tint rounded-t h-[48%]" />
              <div className="w-full bg-light-primary-tint rounded-t h-[65%]" />
              <div className="w-full bg-light-primary-tint rounded-t h-[54%]" />
              <div className="w-full bg-light-primary-tint rounded-t h-[78%]" />
              <div className="w-full bg-light-primary-tint rounded-t h-[70%]" />
              <div className="w-full bg-light-primary-container rounded-t h-[92%]" />
            </div>
          </div>

          <div className="flex flex-col gap-gutter-sm">
            <h1 className="font-headline text-headline-lg text-light-on-surface text-balance">
              Manage Your Business Smarter
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
              Unified wholesale and retail billing, real-time inventory tracking, customer credit
              ledgers, and daily Cash &amp; PhonePe collection reconciliation in one workspace.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-gutter-sm text-light-on-surface-variant border-t border-light-outline-variant pt-gutter-md">
          <span className="font-label text-label-sm">Authorized Staff Access Only</span>
          <span className="font-mono text-mono-sm tabular-nums">v2.4 Enterprise</span>
        </div>
      </section>

      {/* Right Section: Clean Login Form */}
      <section
        aria-label="Staff sign in"
        className="lg:col-span-6 p-gutter-lg lg:p-gutter-xl flex items-center justify-center"
      >
        <div className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-lg p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-lg text-light-on-surface">Welcome Back</h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Sign in to manage your business operations.
            </p>
          </div>

          {errorMessage && (
            <AlertBanner id="login-error-alert" variant="error">
              {errorMessage}
            </AlertBanner>
          )}

          <form
            id="login-form"
            className="flex flex-col gap-gutter-md"
            onSubmit={handleSubmit}
            noValidate
          >
            {/* Username / Email */}
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="login-username"
                className="font-label text-label-md text-light-on-surface"
              >
                Username or Email
              </label>
              <div className="relative flex items-center">
                <span
                  className="material-symbols-outlined text-[18px] text-light-outline absolute left-3 pointer-events-none"
                  aria-hidden="true"
                >
                  person
                </span>
                <input
                  id="login-username"
                  name="identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter your staff username or email"
                  required
                  disabled={isLoading}
                  aria-invalid={Boolean(fieldErrors.identifier)}
                  className={`w-full pl-9 pr-3 py-2.5 rounded bg-light-surface border ${
                    fieldErrors.identifier
                      ? 'border-light-error focus:border-light-error focus:ring-light-error'
                      : 'border-light-outline-variant focus:border-light-primary-container focus:ring-light-primary-container'
                  } font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:ring-1 focus:outline-none disabled:bg-light-surface-container-low disabled:text-light-on-surface-variant`}
                />
              </div>
            </div>

            {/* Optional Business Code (shown on multi-business username collision) */}
            {showBusinessCode && (
              <div className="flex flex-col gap-gutter-xs">
                <label
                  htmlFor="login-business-code"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Business Code
                </label>
                <div className="relative flex items-center">
                  <span
                    className="material-symbols-outlined text-[18px] text-light-outline absolute left-3 pointer-events-none"
                    aria-hidden="true"
                  >
                    business
                  </span>
                  <input
                    id="login-business-code"
                    name="businessCode"
                    type="text"
                    value={businessCode}
                    onChange={(e) => setBusinessCode(e.target.value.toUpperCase())}
                    placeholder="e.g. SBM01"
                    disabled={isLoading}
                    className="w-full pl-9 pr-3 py-2.5 rounded bg-light-surface border border-light-outline-variant font-mono text-mono-sm text-light-on-surface placeholder:font-body placeholder:text-body-md placeholder:text-light-outline focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none uppercase disabled:bg-light-surface-container-low"
                  />
                </div>
              </div>
            )}

            {/* Password */}
            <PasswordField
              id="login-password"
              name="password"
              label="Password"
              labelRight={
                <Link
                  to="/forgot-password"
                  className="font-label text-label-md text-light-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
                >
                  Forgot password?
                </Link>
              }
              value={password}
              onChange={setPassword}
              placeholder="Enter your staff password"
              autoComplete="current-password"
              required
              disabled={isLoading}
              showLeadingIcon
              error={fieldErrors.password}
            />

            {/* Remember Terminal */}
            <div className="flex items-center justify-between gap-gutter-sm">
              <label className="inline-flex items-center gap-gutter-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberTerminal}
                  onChange={(e) => setRememberTerminal(e.target.checked)}
                  disabled={isLoading}
                  className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary-container"
                />
                <span className="font-body text-body-sm text-light-on-surface">
                  Remember this terminal for 12 hours
                </span>
              </label>
            </div>

            {/* Sign In Button */}
            <button
              id="sign-in-btn"
              type="submit"
              disabled={isLoading}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isLoading && (
                <span
                  className="material-symbols-outlined text-[18px] animate-spin"
                  aria-hidden="true"
                >
                  progress_activity
                </span>
              )}
              <span>{isLoading ? 'Signing in...' : 'Sign In'}</span>
            </button>
          </form>

          <div className="pt-gutter-md border-t border-light-outline-variant text-center">
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Access is restricted to authorized staff. Contact your business administrator for
              account provisioning.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
