import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { extractApiError } from '../../../lib/apiClient';
import { useAuthStore } from '../../auth/store/useAuthStore';
import {
  reportsApi,
  type CollectionsReportDTO,
  type CustomerByBeatDTO,
  type CustomerReportItemDTO,
  type InventoryReportItemDTO,
  type OutstandingByBeatDTO,
  type OutstandingReportItemDTO,
  type SalesReportDTO,
} from '../../reports/api/reportsApi';
import type { DateRangePreset, TrendGranularity } from '../../reports/types';
import {
  determineGranularity,
  getTodayDateKey,
  resolveDateRange,
} from '../../reports/utils/dateRangeUtils';

export interface ProductReportItemDTO {
  productId: string;
  sku: string;
  productName: string;
  category: string;
  quantitySold: number;
  quantityReturned: number;
  grossSalesPaise: number;
  returnCreditsPaise: number;
  netSalesPaise: number;
}

export interface DashboardAnalyticsBundle {
  sales: SalesReportDTO | null;
  collections: CollectionsReportDTO | null;
  products: ProductReportItemDTO[] | null;
  customers: { items: CustomerReportItemDTO[]; byBeat?: CustomerByBeatDTO[] } | null;
  outstanding: {
    totalOutstandingPaise: number;
    items: OutstandingReportItemDTO[];
    byBeat?: OutstandingByBeatDTO[];
  } | null;
  inventory: {
    totalActiveSkus: number;
    totalUnitsInStock: number;
    lowStockCount: number;
    outOfStockCount: number;
    items: InventoryReportItemDTO[];
  } | null;
}

interface UseDashboardAnalyticsOptions {
  defaultPreset?: DateRangePreset;
  includeProducts?: boolean;
  includeCustomers?: boolean;
  includeOutstanding?: boolean;
  includeInventory?: boolean;
}

const EMPTY_BUNDLE: DashboardAnalyticsBundle = {
  sales: null,
  collections: null,
  products: null,
  customers: null,
  outstanding: null,
  inventory: null,
};

export function useDashboardAnalytics(options: UseDashboardAnalyticsOptions = {}) {
  const {
    defaultPreset = 'last_30_days',
    includeProducts = false,
    includeCustomers = false,
    includeOutstanding = false,
    includeInventory = false,
  } = options;

  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canViewReports = hasPermission('reports:export');
  const canViewInventory = hasPermission('inventory:view_reports') || canViewReports;

  const [preset, setPreset] = useState<DateRangePreset>(defaultPreset);
  const [customFrom, setCustomFrom] = useState<string>(() => resolveDateRange('this_month').from);
  const [customTo, setCustomTo] = useState<string>(() => getTodayDateKey());
  const [granularityOverride, setGranularityOverride] = useState<TrendGranularity | null>(null);
  const [data, setData] = useState<DashboardAnalyticsBundle>(EMPTY_BUNDLE);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cacheRef = useRef<Map<string, DashboardAnalyticsBundle>>(new Map());

  const resolvedRange = useMemo(
    () => resolveDateRange(preset, customFrom, customTo),
    [preset, customFrom, customTo],
  );

  const granularity: TrendGranularity =
    granularityOverride ?? determineGranularity(resolvedRange.from, resolvedRange.to);

  const isCustomInvalid =
    preset === 'custom' &&
    Boolean(resolvedRange.from && resolvedRange.to && resolvedRange.from > resolvedRange.to);

  const cacheKey = `${resolvedRange.from}__${resolvedRange.to}__p${includeProducts ? 1 : 0}c${includeCustomers ? 1 : 0}o${includeOutstanding ? 1 : 0}i${includeInventory ? 1 : 0}`;

  const fetchData = useCallback(
    async (bypassCache = false) => {
      if (isCustomInvalid) return;
      if (!canViewReports && !(includeInventory && canViewInventory)) {
        setData(EMPTY_BUNDLE);
        return;
      }
      if (!bypassCache) {
        const cached = cacheRef.current.get(cacheKey);
        if (cached) {
          setData(cached);
          setError(null);
          return;
        }
      }

      setIsLoading(true);
      setError(null);
      try {
        const [sales, collections, productsRes, customersRes, outstandingRes, inventoryRes] =
          await Promise.all([
            canViewReports
              ? reportsApi.getSalesReport(resolvedRange.from, resolvedRange.to, 'day')
              : Promise.resolve(null),
            canViewReports
              ? reportsApi.getCollectionsReport(resolvedRange.from, resolvedRange.to)
              : Promise.resolve(null),
            canViewReports && includeProducts
              ? reportsApi.getProductsReport(resolvedRange.from, resolvedRange.to)
              : Promise.resolve(null),
            canViewReports && includeCustomers
              ? reportsApi.getCustomersReport(resolvedRange.from, resolvedRange.to)
              : Promise.resolve(null),
            canViewReports && includeOutstanding
              ? reportsApi.getOutstandingReport()
              : Promise.resolve(null),
            canViewInventory && includeInventory
              ? reportsApi.getInventoryReport()
              : Promise.resolve(null),
          ]);

        const bundle: DashboardAnalyticsBundle = {
          sales,
          collections,
          products: productsRes?.items ?? null,
          customers: customersRes ?? null,
          outstanding: outstandingRes ?? null,
          inventory: inventoryRes ?? null,
        };
        cacheRef.current.set(cacheKey, bundle);
        setData(bundle);
      } catch (err) {
        setError(extractApiError(err).message);
      } finally {
        setIsLoading(false);
      }
    },
    [
      cacheKey,
      canViewInventory,
      canViewReports,
      includeCustomers,
      includeInventory,
      includeOutstanding,
      includeProducts,
      isCustomInvalid,
      resolvedRange.from,
      resolvedRange.to,
    ],
  );

  useEffect(() => {
    void fetchData(false);
  }, [fetchData]);

  const handlePresetChange = (next: DateRangePreset) => {
    setPreset(next);
    setGranularityOverride(null);
  };

  return {
    preset,
    customFrom,
    customTo,
    resolvedRange,
    granularity,
    isCustomInvalid,
    setCustomFrom,
    setCustomTo,
    setPreset: handlePresetChange,
    setGranularity: setGranularityOverride,
    data,
    isLoading,
    error,
    canViewReports,
    canViewInventory,
    retry: () => void fetchData(true),
  };
}
