import { create } from 'zustand';

export type DashboardViewMode = 'admin' | 'accountant' | 'sales';

export interface DashboardViewOption {
  value: DashboardViewMode;
  label: string;
  shortLabel: string;
  icon: string;
  description: string;
}

export const DASHBOARD_VIEW_OPTIONS: readonly DashboardViewOption[] = [
  {
    value: 'admin',
    label: 'Admin',
    shortLabel: 'Admin',
    icon: 'admin_panel_settings',
    description: 'Full business overview & all modules',
  },
  {
    value: 'accountant',
    label: 'Accountant',
    shortLabel: 'Accountant',
    icon: 'account_balance',
    description: 'Invoices, collections & financials',
  },
  {
    value: 'sales',
    label: 'Normal Sales',
    shortLabel: 'Sales',
    icon: 'point_of_sale',
    description: 'Billing, customers, beats & collections',
  },
] as const;

export const DASHBOARD_VIEW_STORAGE_KEY = 'billmate.dashboardViewMode';

const isValidViewMode = (value: unknown): value is DashboardViewMode =>
  value === 'admin' || value === 'accountant' || value === 'sales';

export const readSavedDashboardViewMode = (): DashboardViewMode => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return 'admin';
    }
    const raw = window.localStorage.getItem(DASHBOARD_VIEW_STORAGE_KEY);
    return isValidViewMode(raw) ? raw : 'admin';
  } catch {
    return 'admin';
  }
};

const persistDashboardViewMode = (mode: DashboardViewMode): void => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DASHBOARD_VIEW_STORAGE_KEY, mode);
    }
  } catch {
    // Ignore storage quota or private-mode errors cleanly.
  }
};

export const getDashboardViewOption = (mode: DashboardViewMode): DashboardViewOption =>
  DASHBOARD_VIEW_OPTIONS.find((opt) => opt.value === mode) ?? DASHBOARD_VIEW_OPTIONS[0];

interface DashboardViewState {
  viewMode: DashboardViewMode;
  setViewMode: (mode: DashboardViewMode) => void;
  hydrateViewMode: () => void;
}

export const useDashboardViewStore = create<DashboardViewState>((set) => ({
  viewMode: readSavedDashboardViewMode(),
  setViewMode: (mode) => {
    persistDashboardViewMode(mode);
    set({ viewMode: mode });
  },
  hydrateViewMode: () => {
    set({ viewMode: readSavedDashboardViewMode() });
  },
}));

export const resetDashboardViewStoreForTests = (): void => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(DASHBOARD_VIEW_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
  useDashboardViewStore.setState({ viewMode: 'admin' });
};
