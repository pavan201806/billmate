import type { PermissionCode, RoleKey } from '../../types/auth';

export const ROLE_KEYS: readonly RoleKey[] = ['OWNER', 'BILLING', 'INVENTORY'] as const;

export const ROLE_LABELS: Record<RoleKey, string> = {
  OWNER: 'Owner / Administrator',
  BILLING: 'Billing Staff',
  INVENTORY: 'Inventory Staff',
};

export const ALL_PERMISSIONS: readonly PermissionCode[] = [
  'app:full_access',
  'reports:export',
  'admin:staff_settings',
  'billing:cancel_adjust',
  'billing:create',
  'payments:record',
  'billing:view_history',
  'pos:edit_wholesale_rate',
  'inventory:manage_products',
  'inventory:update_stock',
  'inventory:view_reports',
  'inventory:approve_writeoff',
] as const;

export const ROLE_DEFAULT_PERMISSIONS: Record<RoleKey, readonly PermissionCode[]> = {
  OWNER: ['app:full_access', 'reports:export', 'admin:staff_settings', 'billing:cancel_adjust'],
  BILLING: ['billing:create', 'payments:record', 'billing:view_history'],
  INVENTORY: ['inventory:manage_products', 'inventory:update_stock', 'inventory:view_reports'],
};

export const resolveEffectivePermissions = (
  rolePermissions: readonly PermissionCode[],
  grantedPermissions: readonly PermissionCode[] = [],
  revokedPermissions: readonly PermissionCode[] = [],
): PermissionCode[] => {
  const effective = new Set<PermissionCode>([...rolePermissions, ...grantedPermissions]);
  for (const perm of revokedPermissions) {
    effective.delete(perm);
  }
  return Array.from(effective);
};

export const hasPermission = (
  effectivePermissions: readonly PermissionCode[],
  required: PermissionCode,
): boolean => {
  if (effectivePermissions.includes('app:full_access')) {
    return true;
  }
  return effectivePermissions.includes(required);
};
