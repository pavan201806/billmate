import { toLocalDateKey } from '../../billing-history/utils/billingHistoryUtils';
import type { ReportsSnapshot, ReportTabKey } from '../types';

/**
 * Formats integer paise as a readable INR decimal string (e.g., "12500.50") for CSV cells.
 */
export const formatPaiseToCsvAmount = (paise: number): string => {
  const safePaise = Math.round(Number.isFinite(paise) ? paise : 0);
  return (safePaise / 100).toFixed(2);
};

/**
 * Escapes a single CSV field following RFC-4180 and mitigates spreadsheet formula injection.
 */
export const escapeCsvField = (value: string | number | null | undefined): string => {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export interface BuiltCsvExport {
  filename: string;
  csvContent: string;
  rowCount: number;
}

export const buildReportCsv = (snapshot: ReportsSnapshot, tab: ReportTabKey): BuiltCsvExport => {
  const { from, to } = snapshot.dateRange;
  const dateSuffix = from === to ? from : `${from}-to-${to}`;

  let headers: string[] = [];
  let rows: (string | number | null | undefined)[][] = [];
  let filePrefix = 'sales';

  switch (tab) {
    case 'sales':
      filePrefix = 'sales-report';
      headers = [
        'Invoice Number',
        'Invoice Date',
        'Customer Code',
        'Customer Name',
        'Sales Type',
        'Subtotal (INR)',
        'Discount (INR)',
        'GST Tax (INR)',
        'Grand Total (INR)',
        'Amount Paid (INR)',
        'Balance Due (INR)',
        'Payment Status',
      ];
      rows = snapshot.sales.activeInvoicesInRange.map((inv) => [
        inv.invoiceNumber,
        toLocalDateKey(inv.invoiceDate),
        inv.customerCode,
        inv.customerName,
        inv.customerType,
        formatPaiseToCsvAmount(inv.subtotalPaise),
        formatPaiseToCsvAmount(inv.discountPaise),
        formatPaiseToCsvAmount(inv.taxPaise),
        formatPaiseToCsvAmount(inv.grandTotalPaise),
        formatPaiseToCsvAmount(inv.amountPaidPaise),
        formatPaiseToCsvAmount(inv.balanceDuePaise),
        inv.paymentStatus,
      ]);
      break;

    case 'collection':
      filePrefix = 'collection-report';
      headers = [
        'Receipt Reference',
        'Invoice Number',
        'Customer Name',
        'Payment Method',
        'Payment Date',
        'Amount Collected (INR)',
        'Transaction Reference',
        'Recorded By',
      ];
      rows = snapshot.payments.paymentsInRange.map((pay) => [
        pay.receiptReference,
        pay.invoiceNumber,
        pay.customerName,
        pay.paymentMethod,
        pay.paymentDate,
        formatPaiseToCsvAmount(pay.amountPaise),
        pay.transactionReference ?? '',
        pay.recordedBy,
      ]);
      break;

    case 'outstanding':
      filePrefix = 'outstanding-report';
      headers = [
        'Customer Code',
        'Customer Name',
        'Pending Invoices',
        'Outstanding Balance (INR)',
        'Oldest Pending Invoice',
        'Oldest Pending Date',
        'Last Payment Date',
      ];
      rows = snapshot.customers.outstandingRows.map((row) => [
        row.customerCode,
        row.customerName,
        row.pendingInvoiceCount,
        formatPaiseToCsvAmount(row.totalOutstandingPaise),
        row.oldestPendingInvoiceNumber,
        row.oldestPendingDate,
        row.lastPaymentDate ?? '',
      ]);
      break;

    case 'product':
      filePrefix = 'product-sales-report';
      headers = [
        'SKU / Item Code',
        'Product Name',
        'Category',
        'Unit',
        'Quantity Sold',
        'Sales Revenue (INR)',
      ];
      rows = snapshot.inventory.productSalesRows.map((row) => [
        row.sku,
        row.productName,
        row.category,
        row.unit,
        row.quantitySold,
        formatPaiseToCsvAmount(row.revenuePaise),
      ]);
      break;
  }

  const lines = [
    headers.map(escapeCsvField).join(','),
    ...rows.map((r) => r.map(escapeCsvField).join(',')),
  ];

  return {
    filename: `billmate-${filePrefix}-${dateSuffix}.csv`,
    csvContent: lines.join('\r\n'),
    rowCount: rows.length,
  };
};

export const downloadCsvFile = (filename: string, csvContent: string): void => {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
