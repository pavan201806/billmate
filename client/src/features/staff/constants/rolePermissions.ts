import type { PermissionCode, RoleKey } from '../../../types/auth';

/**
 * Canonical role & permission catalog mirrored directly from backend auth.constants.ts.
 * Do not add arbitrary permission codes here.
 */
export const ROLE_KEYS: readonly RoleKey[] = ['OWNER', 'BILLING', 'INVENTORY'] as const;

export const ROLE_LABELS: Record<RoleKey, string> = {
  OWNER: 'Owner / Administrator',
  BILLING: 'Billing Staff',
  INVENTORY: 'Inventory Staff',
};

export const ROLE_TAGLINES: Record<RoleKey, string> = {
  OWNER: 'Full Access',
  BILLING: 'POS Counter',
  INVENTORY: 'Warehouse',
};

export const ROLE_BADGE_CLASSES: Record<RoleKey, string> = {
  OWNER: 'bg-light-primary-tint text-light-on-primary-tint',
  BILLING: 'bg-info-container text-on-info-container',
  INVENTORY: 'bg-warning-container text-on-warning-container',
};

export const ROLE_DEFAULT_PERMISSIONS: Record<RoleKey, readonly PermissionCode[]> = {
  OWNER: ['app:full_access', 'reports:export', 'admin:staff_settings', 'billing:cancel_adjust'],
  BILLING: ['billing:create', 'payments:record', 'billing:view_history'],
  INVENTORY: ['inventory:manage_products', 'inventory:update_stock', 'inventory:view_reports'],
};

export const PERMISSION_LABELS: Record<PermissionCode, string> = {
  'app:full_access': 'Full application access',
  'reports:export': 'Financial reports & exports',
  'admin:staff_settings': 'Staff management & settings',
  'billing:cancel_adjust': 'Bill cancellation & adjustments',
  'billing:create': 'Create bills & search customers',
  'payments:record': 'Record payments & print slips',
  'billing:view_history': 'View billing history',
  'pos:edit_wholesale_rate': 'Edit wholesale rate on POS',
  'inventory:manage_products': 'Manage products & SKUs',
  'inventory:update_stock': 'Update stock & record movements',
  'inventory:view_reports': 'View inventory reports',
  'inventory:approve_writeoff': 'Approve stock mismatch write-off',
};

export interface RoleMatrixCard {
  role: RoleKey;
  permissions: readonly PermissionCode[];
}

export const ROLE_MATRIX_CARDS: readonly RoleMatrixCard[] = [
  {
    role: 'OWNER',
    permissions: [
      'app:full_access',
      'reports:export',
      'admin:staff_settings',
      'billing:cancel_adjust',
    ],
  },
  {
    role: 'BILLING',
    permissions: [
      'billing:create',
      'payments:record',
      'billing:view_history',
      'pos:edit_wholesale_rate',
    ],
  },
  {
    role: 'INVENTORY',
    permissions: [
      'inventory:manage_products',
      'inventory:update_stock',
      'inventory:view_reports',
      'inventory:approve_writeoff',
    ],
  },
] as const;

export const getRoleDefaultPermissions = (role: RoleKey): readonly PermissionCode[] =>
  ROLE_DEFAULT_PERMISSIONS[role];

export const roleHasDefaultPermission = (role: RoleKey, permission: PermissionCode): boolean =>
  ROLE_DEFAULT_PERMISSIONS[role].includes(permission);
