import type { PermissionCode } from '../types/auth';

export interface NavItemConfig {
  id: string;
  label: string;
  path: string;
  icon: string;
  requiredPermission?: PermissionCode;
  requiredAnyPermissions?: readonly PermissionCode[];
  badge?: string;
}

export const APP_NAV_ITEMS: readonly NavItemConfig[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    path: '/dashboard',
    icon: 'dashboard',
  },
  {
    id: 'new-billing',
    label: '+ Add Sale',
    path: '/billing/new',
    icon: 'receipt_long',
    requiredPermission: 'billing:create',
  },
  {
    id: 'billing-history',
    label: 'Sale Invoices',
    path: '/billing/history',
    icon: 'history',
    requiredPermission: 'billing:view_history',
  },
  {
    id: 'sales-returns',
    label: 'Sales Return / Credit Note',
    path: '/returns',
    icon: 'assignment_return',
    requiredAnyPermissions: ['billing:view_history', 'billing:cancel_adjust'],
  },
  {
    id: 'products-inventory',
    label: 'Items & Inventory',
    path: '/inventory/products',
    icon: 'inventory_2',
    requiredAnyPermissions: [
      'inventory:manage_products',
      'inventory:update_stock',
      'inventory:view_reports',
      'billing:create',
    ],
  },
  {
    id: 'stock-inward',
    label: 'Purchase Bills',
    path: '/inventory/purchases',
    icon: 'local_shipping',
    requiredAnyPermissions: ['inventory:update_stock', 'inventory:manage_products'],
  },
  {
    id: 'stock-audit',
    label: 'Stock Audit',
    path: '/inventory/stock-audit',
    icon: 'fact_check',
    requiredAnyPermissions: [
      'inventory:update_stock',
      'inventory:approve_writeoff',
      'inventory:view_reports',
    ],
  },
  {
    id: 'customers',
    label: 'Customers',
    path: '/customers',
    icon: 'groups',
    requiredAnyPermissions: ['billing:create', 'payments:record', 'billing:view_history'],
  },
  {
    id: 'payment-collections',
    label: 'Payment-In',
    path: '/collections',
    icon: 'account_balance_wallet',
    requiredPermission: 'payments:record',
  },
  {
    id: 'reports-analytics',
    label: 'Reports & Analytics',
    path: '/reports',
    icon: 'bar_chart',
    requiredAnyPermissions: ['reports:export', 'inventory:view_reports'],
  },
  {
    id: 'staff-management',
    label: 'Staff Management',
    path: '/staff',
    icon: 'badge',
    requiredPermission: 'admin:staff_settings',
  },
  {
    id: 'settings',
    label: 'Settings',
    path: '/settings',
    icon: 'settings',
    requiredPermission: 'admin:staff_settings',
  },
] as const;

export const canAccessNavItem = (
  permissions: readonly PermissionCode[],
  item: Pick<NavItemConfig, 'requiredPermission' | 'requiredAnyPermissions'>,
): boolean => {
  if (permissions.includes('app:full_access')) {
    return true;
  }
  if (item.requiredPermission) {
    return permissions.includes(item.requiredPermission);
  }
  if (item.requiredAnyPermissions && item.requiredAnyPermissions.length > 0) {
    return item.requiredAnyPermissions.some((code) => permissions.includes(code));
  }
  return true;
};

export const getVisibleNavItems = (permissions: readonly PermissionCode[]): NavItemConfig[] => {
  return APP_NAV_ITEMS.filter((item) => canAccessNavItem(permissions, item));
};

export const getPageTitleByPath = (pathname: string): string => {
  const exact = APP_NAV_ITEMS.find((item) => item.path === pathname);
  if (exact) {
    return exact.id === 'dashboard' ? 'Business Dashboard' : exact.label;
  }
  if (pathname.startsWith('/billing/new')) return '+ Add Sale';
  if (pathname.startsWith('/billing/history')) return 'Sale Invoices';
  if (pathname.startsWith('/returns')) return 'Sales Return / Credit Note';
  if (pathname.startsWith('/inventory/purchases')) return 'Purchase Bills';
  if (pathname.startsWith('/inventory/stock-audit')) return 'Physical Stock Audit';
  if (pathname.startsWith('/inventory')) return 'Items & Inventory';
  if (pathname.startsWith('/customers')) return 'Customers';
  if (pathname.startsWith('/collections')) return 'Payment-In';
  if (pathname.startsWith('/reports')) return 'Reports & Analytics';
  if (pathname.startsWith('/staff')) return 'Staff Management';
  if (pathname.startsWith('/settings')) return 'Settings';
  return 'BillMate';
};
