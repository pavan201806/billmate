export type RoleKey = 'OWNER' | 'BILLING' | 'INVENTORY';

export type PermissionCode =
  | 'app:full_access'
  | 'reports:export'
  | 'admin:staff_settings'
  | 'billing:cancel_adjust'
  | 'billing:create'
  | 'payments:record'
  | 'billing:view_history'
  | 'pos:edit_wholesale_rate'
  | 'inventory:manage_products'
  | 'inventory:update_stock'
  | 'inventory:view_reports'
  | 'inventory:approve_writeoff';

export interface AuthUser {
  id: string;
  fullName: string;
  username: string;
  email?: string;
  phone: string;
  status: string;
  lastLoginAt: string | null;
}

export interface AuthBusiness {
  id: string;
  name: string;
  code: string;
  status: 'ACTIVE' | 'SUSPENDED';
  phone?: string;
  legalName?: string;
  gstin?: string;
  address?: string;
  printerPaperWidth?: '58mm' | '80mm' | 'A4';
}

export interface AuthRole {
  key: RoleKey;
  name: string;
}

export interface AuthSession {
  id: string;
  deviceLabel: string;
  ipAddress?: string;
  rememberTerminal: boolean;
  lastActiveAt: string;
  expiresAt: string;
  createdAt?: string;
  isCurrent?: boolean;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, string[]>;
  };
}

export interface LoginPayload {
  identifier: string;
  password: string;
  businessCode?: string;
  rememberTerminal?: boolean;
  counterLabel?: string;
}

export interface LoginResponseData {
  accessToken: string;
  csrfToken: string;
  user: AuthUser;
  business: AuthBusiness;
  role: AuthRole;
  permissions: PermissionCode[];
  session: AuthSession;
}

export interface RefreshResponseData {
  accessToken: string;
  csrfToken?: string;
  user: AuthUser;
  business: AuthBusiness;
  role: AuthRole;
  permissions: PermissionCode[];
}

export interface MeResponseData {
  user: AuthUser;
  business: AuthBusiness;
  role: AuthRole;
  permissions: PermissionCode[];
  session: AuthSession;
}

export interface ForgotPasswordPayload {
  identifier: string;
  businessCode?: string;
}

export interface ResetPasswordPayload {
  token: string;
  newPassword: string;
  confirmPassword: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export interface ChangePasswordResponseData {
  message: string;
  accessToken: string;
  csrfToken: string;
}

export type SessionExpiredReason = 'idle' | 'expired' | 'revoked';

export interface ParsedApiError {
  status: number;
  code: string;
  message: string;
  details?: Record<string, string[]>;
}
