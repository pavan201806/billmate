import type { DashboardViewMode } from '../features/dashboard/store/useDashboardViewStore';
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
    id: 'daily-stock-register',
    label: 'Daily Stock Register',
    path: '/inventory/daily-register',
    icon: 'table_chart',
    requiredAnyPermissions: [
      'inventory:view_reports',
      'reports:export',
      'billing:view_history',
      'billing:create',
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
    id: 'beats',
    label: 'Beat Management',
    path: '/beats',
    icon: 'route',
    requiredAnyPermissions: [
      'billing:create',
      'payments:record',
      'billing:view_history',
      'reports:export',
    ],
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

/**
 * Navigation item IDs displayed for each dashboard view mode.
 * `admin` returns null so every RBAC-accessible module remains visible.
 * Note: This is a presentation-only workspace switcher, NOT an authorization boundary.
 */
export const VIEW_MODE_NAV_IDS: Record<DashboardViewMode, readonly string[] | null> = {
  admin: null,
  accountant: [
    'dashboard',
    'billing-history',
    'sales-returns',
    'customers',
    'payment-collections',
    'reports-analytics',
  ],
  sales: [
    'dashboard',
    'new-billing',
    'billing-history',
    'customers',
    'beats',
    'payment-collections',
  ],
};

export const getVisibleNavItems = (
  permissions: readonly PermissionCode[],
  viewMode: DashboardViewMode = 'admin',
): NavItemConfig[] => {
  const allowedIds = VIEW_MODE_NAV_IDS[viewMode];
  return APP_NAV_ITEMS.filter(
    (item) =>
      canAccessNavItem(permissions, item) && (allowedIds === null || allowedIds.includes(item.id)),
  );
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
  if (pathname.startsWith('/inventory/daily-register')) return 'Daily Stock & Sales Register';
  if (pathname.startsWith('/inventory')) return 'Items & Inventory';
  if (pathname.startsWith('/customers')) return 'Customers';
  if (pathname.startsWith('/beats/')) return 'Beat Details';
  if (pathname.startsWith('/beats')) return 'Beat Management';
  if (pathname.startsWith('/collections')) return 'Payment-In';
  if (pathname.startsWith('/reports')) return 'Reports & Analytics';
  if (pathname.startsWith('/staff')) return 'Staff Management';
  if (pathname.startsWith('/settings')) return 'Settings';
  return 'BillMate';
};
