/**
 * Clearly marked placeholder/mock data mirroring the approved Stitch Business Dashboard layout.
 * No live backend API calls are made yet; replace with real server queries in Phase 5.
 */

export type KpiBadgeTone = 'success' | 'info' | 'warning' | 'neutral';

export interface DashboardKpiItem {
  id: string;
  label: string;
  value: string;
  icon: string;
  iconTone: string;
  badge: string;
  badgeTone: KpiBadgeTone;
  subtitle: string;
}

export interface SalesTrendPoint {
  label: string;
  amountLabel: string;
  heightPct: number;
  highlight?: boolean;
}

export interface StockMovementItem {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  tone: 'success' | 'info' | 'warning';
  icon: string;
}

export interface RecentTransactionRow {
  billNumber: string;
  customerName: string;
  billAmount: string;
  amountPaid: string;
  outstandingAmount: string;
  status: 'Paid' | 'Partial' | 'Pending';
  date: string;
}

export const MOCK_DASHBOARD_KPIS: readonly DashboardKpiItem[] = [
  {
    id: 'today-sales',
    label: "Today's Total Sales",
    value: '₹2,84,650',
    icon: 'trending_up',
    iconTone: 'bg-light-primary-tint text-light-primary',
    badge: '+14.2%',
    badgeTone: 'success',
    subtitle: 'vs ₹2,49,250 yesterday',
  },
  {
    id: 'today-collections',
    label: "Today's Collections",
    value: '₹2,18,400',
    icon: 'payments',
    iconTone: 'bg-success-container text-on-success-container',
    badge: '76.7%',
    badgeTone: 'info',
    subtitle: 'Includes ₹34,200 credit recovery',
  },
  {
    id: 'total-outstanding',
    label: 'Total Outstanding Amount',
    value: '₹4,62,850',
    icon: 'account_balance_wallet',
    iconTone: 'bg-warning-container text-on-warning-container',
    badge: '28 bills',
    badgeTone: 'warning',
    subtitle: '₹1,18,500 overdue > 15 days',
  },
  {
    id: 'total-bills',
    label: 'Total Bills Generated',
    value: '142',
    icon: 'receipt_long',
    iconTone: 'bg-info-container text-on-info-container',
    badge: 'Today',
    badgeTone: 'neutral',
    subtitle: '114 Retail • 28 Wholesale',
  },
];

export const MOCK_SALES_TREND: Record<'7d' | '30d', readonly SalesTrendPoint[]> = {
  '7d': [
    { label: '22 Dec', amountLabel: '₹1.9L', heightPct: 68 },
    { label: '23 Dec', amountLabel: '₹2.2L', heightPct: 78 },
    { label: '24 Dec', amountLabel: '₹2.0L', heightPct: 72 },
    { label: '25 Dec', amountLabel: '₹2.6L', heightPct: 90 },
    { label: '26 Dec', amountLabel: '₹2.3L', heightPct: 81 },
    { label: '27 Dec', amountLabel: '₹2.5L', heightPct: 87 },
    { label: 'Today', amountLabel: '₹2.8L', heightPct: 98, highlight: true },
  ],
  '30d': [
    { label: 'W1', amountLabel: '₹14.2L', heightPct: 74 },
    { label: 'W2', amountLabel: '₹16.5L', heightPct: 84 },
    { label: 'W3', amountLabel: '₹15.1L', heightPct: 78 },
    { label: 'W4', amountLabel: '₹18.9L', heightPct: 96, highlight: true },
  ],
};

export const MOCK_RECENT_MOVEMENTS: readonly StockMovementItem[] = [
  {
    id: 'm1',
    title: 'Sample Item — Refined Oil 1L',
    subtitle: 'Godown Inward • PO-0001',
    badge: '+120 units',
    tone: 'success',
    icon: 'arrow_downward',
  },
  {
    id: 'm2',
    title: 'Sample Item — Basmati Rice 25kg',
    subtitle: 'Wholesale Dispatch • INV-0001',
    badge: '-14 bags',
    tone: 'info',
    icon: 'arrow_upward',
  },
  {
    id: 'm3',
    title: 'Sample Item — Chakki Atta 10kg',
    subtitle: 'Counter Sale • Only 6 packs left',
    badge: 'Low Stock',
    tone: 'warning',
    icon: 'warning',
  },
];

export const MOCK_RECENT_TRANSACTIONS: readonly RecentTransactionRow[] = [
  {
    billNumber: 'INV-DEMO-1084',
    customerName: 'Sample Supermart A',
    billAmount: '₹42,800',
    amountPaid: '₹42,800',
    outstandingAmount: '₹0',
    status: 'Paid',
    date: '28 Dec 2026',
  },
  {
    billNumber: 'INV-DEMO-1083',
    customerName: 'Sample Kirana Store B',
    billAmount: '₹28,500',
    amountPaid: '₹15,000',
    outstandingAmount: '₹13,500',
    status: 'Partial',
    date: '28 Dec 2026',
  },
  {
    billNumber: 'RET-DEMO-4412',
    customerName: 'Walk-in Retail (Counter 2)',
    billAmount: '₹3,420',
    amountPaid: '₹3,420',
    outstandingAmount: '₹0',
    status: 'Paid',
    date: '28 Dec 2026',
  },
  {
    billNumber: 'INV-DEMO-1082',
    customerName: 'Sample Hotel & Caterers C',
    billAmount: '₹19,600',
    amountPaid: '₹0',
    outstandingAmount: '₹19,600',
    status: 'Pending',
    date: '27 Dec 2026',
  },
  {
    billNumber: 'INV-DEMO-1081',
    customerName: 'Sample Provision Mart D',
    billAmount: '₹36,150',
    amountPaid: '₹20,000',
    outstandingAmount: '₹16,150',
    status: 'Partial',
    date: '27 Dec 2026',
  },
];
