import { apiClient, ensureCsrfToken } from '../../../lib/apiClient';
import type {
  ApiSuccess,
  ChangePasswordPayload,
  ChangePasswordResponseData,
  ForgotPasswordPayload,
  LoginPayload,
  LoginResponseData,
  MeResponseData,
  ResetPasswordPayload,
} from '../../../types/auth';

export const authApi = {
  async login(payload: LoginPayload): Promise<LoginResponseData> {
    const csrfToken = await ensureCsrfToken();
    const res = await apiClient.post<ApiSuccess<LoginResponseData>>('/auth/login', payload, {
      headers: { 'X-CSRF-Token': csrfToken },
    });
    return res.data.data;
  },

  async logout(): Promise<void> {
    const csrfToken = await ensureCsrfToken();
    await apiClient.post('/auth/logout', undefined, {
      headers: { 'X-CSRF-Token': csrfToken },
    });
  },

  async getMe(): Promise<MeResponseData> {
    const res = await apiClient.get<ApiSuccess<MeResponseData>>('/auth/me');
    return res.data.data;
  },

  async forgotPassword(payload: ForgotPasswordPayload): Promise<{ message: string }> {
    const res = await apiClient.post<ApiSuccess<{ message: string }>>(
      '/auth/forgot-password',
      payload,
    );
    return res.data.data;
  },

  async resetPassword(payload: ResetPasswordPayload): Promise<{ message: string }> {
    const res = await apiClient.post<ApiSuccess<{ message: string }>>(
      '/auth/reset-password',
      payload,
    );
    return res.data.data;
  },

  async changePassword(payload: ChangePasswordPayload): Promise<ChangePasswordResponseData> {
    const res = await apiClient.post<ApiSuccess<ChangePasswordResponseData>>(
      '/auth/change-password',
      payload,
    );
    return res.data.data;
  },
};
