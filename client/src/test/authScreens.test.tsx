import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/router';
import { authApi } from '../features/auth/api/authApi';
import { resetAuthStoreForTests, useAuthStore } from '../features/auth/store/useAuthStore';

const makeApiError = (status: number, code: string, message: string) =>
  new AxiosError(message, String(status), {} as InternalAxiosRequestConfig, undefined, {
    data: { success: false, error: { code, message } },
    status,
    statusText: String(status),
    headers: {},
    config: {} as InternalAxiosRequestConfig,
  });

const renderAt = (initialEntry: string) =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AppRoutes />
    </MemoryRouter>,
  );

const authedUser = {
  id: 'u1',
  fullName: 'Rajesh Sharma',
  username: 'rajesh.owner',
  phone: '9876543210',
  status: 'ACTIVE',
  lastLoginAt: null,
};

const authedBusiness = {
  id: 'b1',
  name: 'Sri Balaji Mart',
  code: 'SBM01',
  status: 'ACTIVE' as const,
};

describe('Authentication Screens & Protected Routing', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthStoreForTests();
    useAuthStore.setState({ isInitialized: true, isAuthenticated: false });
  });

  it('blocks protected content until authentication initialization completes', () => {
    useAuthStore.setState({ isInitialized: false, isAuthenticated: false });
    renderAt('/dashboard');
    expect(screen.getByText(/verifying session/i)).toBeInTheDocument();
    expect(screen.queryByText(/signed in as/i)).not.toBeInTheDocument();
  });

  it('redirects unauthenticated users from protected routes to /login?next=...', async () => {
    renderAt('/account/change-password');
    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
  });

  it('redirects authenticated users away from /login to /dashboard', async () => {
    useAuthStore.setState({
      isInitialized: true,
      isAuthenticated: true,
      user: authedUser,
      business: authedBusiness,
      role: { key: 'OWNER', name: 'Owner' },
      permissions: ['app:full_access'],
    });
    renderAt('/login');
    expect(await screen.findByRole('heading', { name: /business dashboard/i })).toBeInTheDocument();
  });

  it('validates login fields, reveals business code on 409, toggles password visibility, and logs in', async () => {
    const user = userEvent.setup();
    const loginSpy = vi
      .spyOn(authApi, 'login')
      .mockRejectedValueOnce(
        makeApiError(
          409,
          'BUSINESS_CODE_REQUIRED',
          'Multiple businesses match this username. Please provide your business code.',
        ),
      )
      .mockResolvedValueOnce({
        accessToken: 'jwt-1',
        csrfToken: 'csrf-1',
        user: authedUser,
        business: authedBusiness,
        role: { key: 'OWNER', name: 'Owner' },
        permissions: ['app:full_access'],
        session: {
          id: 's1',
          deviceLabel: 'Counter 1',
          rememberTerminal: true,
          lastActiveAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        },
      });

    renderAt('/login');

    // Empty submit validation
    await user.click(await screen.findByRole('button', { name: /sign in/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/enter your username or email/i);

    // Toggle password visibility
    const pwdInput = screen.getByLabelText(/^password$/i) as HTMLInputElement;
    expect(pwdInput.type).toBe('password');
    await user.click(screen.getByRole('button', { name: /show password/i }));
    expect(pwdInput.type).toBe('text');

    await user.type(screen.getByLabelText(/username or email/i), 'rajesh.owner');
    await user.type(pwdInput, 'OwnerPass123');
    await user.click(screen.getByLabelText(/remember this terminal/i));
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    // 409 reveals Business Code input
    expect(await screen.findByLabelText(/business code/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/business code/i), 'sbm01');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /business dashboard/i })).toBeInTheDocument();
    });
    expect(loginSpy).toHaveBeenLastCalledWith({
      identifier: 'rajesh.owner',
      password: 'OwnerPass123',
      businessCode: 'SBM01',
      rememberTerminal: true,
    });
  });

  it('submits forgot password and displays generic confirmation message', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'forgotPassword').mockResolvedValue({
      message: 'If an active staff account matches those details, reset instructions were sent.',
    });

    renderAt('/forgot-password');
    await user.click(await screen.findByRole('button', { name: /send reset link/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/enter your staff username or email/i);

    await user.type(screen.getByLabelText(/staff username or email/i), 'rajesh@sbm.in');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));
    expect(await screen.findByRole('status')).toHaveTextContent(/if an active staff account/i);
  });

  it('reads reset token from URL, validates mismatch, handles expired token, and succeeds', async () => {
    const user = userEvent.setup();
    const rawToken = 't'.repeat(40);
    const resetSpy = vi
      .spyOn(authApi, 'resetPassword')
      .mockRejectedValueOnce(
        makeApiError(400, 'INVALID_OR_EXPIRED_TOKEN', 'Reset token is invalid or expired.'),
      )
      .mockResolvedValueOnce({ message: 'Password updated successfully. You may now sign in.' });

    renderAt(`/reset-password?token=${rawToken}`);

    await user.type(await screen.findByLabelText(/^new password$/i), 'NewPass123');
    await user.type(screen.getByLabelText(/confirm new password/i), 'Mismatch1');
    await user.click(screen.getByRole('button', { name: /reset password/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/do not match/i);

    await user.clear(screen.getByLabelText(/confirm new password/i));
    await user.type(screen.getByLabelText(/confirm new password/i), 'NewPass123');
    await user.click(screen.getByRole('button', { name: /reset password/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/invalid or expired/i);
    expect(screen.getByRole('link', { name: /request a new link/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /reset password/i }));
    expect(await screen.findByRole('status')).toHaveTextContent(/password updated successfully/i);
    expect(resetSpy).toHaveBeenCalledWith({
      token: rawToken,
      newPassword: 'NewPass123',
      confirmPassword: 'NewPass123',
    });
  });

  it('validates and submits change password for authenticated user', async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      isInitialized: true,
      isAuthenticated: true,
      accessToken: 'old-jwt',
      user: authedUser,
      business: authedBusiness,
      role: { key: 'OWNER', name: 'Owner' },
      permissions: ['app:full_access'],
    });
    vi.spyOn(authApi, 'changePassword').mockResolvedValue({
      message: 'Your password has been changed successfully.',
      accessToken: 'new-jwt',
      csrfToken: 'new-csrf',
    });

    renderAt('/account/change-password');
    expect(await screen.findByText('rajesh.owner')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/^current password$/i), 'OldPass123');
    await user.type(screen.getByLabelText(/^new password$/i), 'OldPass123');
    await user.type(screen.getByLabelText(/confirm new password/i), 'OldPass123');
    await user.click(screen.getByRole('button', { name: /update password/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/must be different/i);

    await user.clear(screen.getByLabelText(/^new password$/i));
    await user.clear(screen.getByLabelText(/confirm new password/i));
    await user.type(screen.getByLabelText(/^new password$/i), 'BrandNew123');
    await user.type(screen.getByLabelText(/confirm new password/i), 'BrandNew123');
    await user.click(screen.getByRole('button', { name: /update password/i }));

    expect(await screen.findByRole('status')).toHaveTextContent(/changed successfully/i);
    expect(useAuthStore.getState().accessToken).toBe('new-jwt');
  });

  it('displays session-expired screen with last staff hint and returns to login', async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      isInitialized: true,
      isAuthenticated: false,
      sessionExpired: true,
      sessionExpiredReason: 'idle',
      lastSessionHint: {
        username: 'rajesh.owner',
        deviceLabel: 'Counter 1',
        businessName: 'Sri Balaji Mart',
      },
    });

    renderAt('/session-expired');
    expect(await screen.findByRole('heading', { name: /session expired/i })).toBeInTheDocument();
    expect(screen.getByText(/rajesh\.owner \(Counter 1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/BillMate • Sri Balaji Mart/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /sign in again/i }));
    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
    expect(useAuthStore.getState().sessionExpired).toBe(false);
  });
});
