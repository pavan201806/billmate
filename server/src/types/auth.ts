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

export type BusinessStatus = 'ACTIVE' | 'SUSPENDED';
export type StaffStatus = 'ACTIVE' | 'INACTIVE';

export type SessionRevokeReason =
  | 'USER_LOGOUT'
  | 'IDLE_TIMEOUT'
  | 'ADMIN_REVOKED'
  | 'PASSWORD_CHANGED'
  | 'PASSWORD_RESET'
  | 'ACCOUNT_DEACTIVATED'
  | 'TOKEN_REUSE';

export type AuditCategory = 'AUTH' | 'STAFF' | 'BILLING' | 'PAYMENT' | 'INVENTORY' | 'SETTINGS';

export interface AuthContext {
  userId: string;
  businessId: string;
  sessionId: string;
  roleKey: RoleKey;
  permissions: PermissionCode[];
}
