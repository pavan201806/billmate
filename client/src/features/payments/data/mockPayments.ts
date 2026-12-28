import type { PaymentRecord } from '../types';

/**
 * Initial sample payment records matching the already-paid amounts in MOCK_BILLING_HISTORY.
 * Clearly labeled as preview mock entries — not persisted in any database.
 */
export const INITIAL_PAYMENTS: readonly PaymentRecord[] = [
  {
    id: 'pay-sample-0001',
    receiptReference: 'PAY-SAMPLE-0001',
    invoiceId: 'inv-sample-1085',
    invoiceNumber: 'INV-SAMPLE-1085',
    customerId: 'cust-001',
    customerName: 'Ravi Stores',
    customerPhone: '9876543210',
    amountPaise: 1000000, // ₹10,000
    paymentMethod: 'UPI',
    paymentDate: '2026-12-28',
    transactionReference: 'UPI-SAMPLE-1085',
    notes: 'Initial partial settlement (sample preview)',
    recordedBy: 'Rajesh Sharma',
    createdAt: '2026-12-28T11:05:00.000+05:30',
  },
  {
    id: 'pay-sample-0002',
    receiptReference: 'PAY-SAMPLE-0002',
    invoiceId: 'inv-sample-1084',
    invoiceNumber: 'INV-SAMPLE-1084',
    customerId: 'cust-002',
    customerName: 'Sri Lakshmi Supermart',
    customerPhone: '9845011223',
    amountPaise: 2887500, // ₹28,875
    paymentMethod: 'Bank Transfer',
    paymentDate: '2026-12-28',
    transactionReference: 'NEFT-SAMPLE-1084',
    recordedBy: 'Rajesh Sharma',
    createdAt: '2026-12-28T10:30:00.000+05:30',
  },
  {
    id: 'pay-sample-0003',
    receiptReference: 'PAY-SAMPLE-0003',
    invoiceId: 'inv-sample-1083',
    invoiceNumber: 'INV-SAMPLE-1083',
    customerId: 'cust-walkin',
    customerName: 'Walk-in Customer',
    customerPhone: '—',
    amountPaise: 70000, // ₹700
    paymentMethod: 'Cash',
    paymentDate: '2026-12-27',
    recordedBy: 'Suresh Kumar',
    createdAt: '2026-12-27T17:42:00.000+05:30',
  },
  {
    id: 'pay-sample-0004',
    receiptReference: 'PAY-SAMPLE-0004',
    invoiceId: 'inv-sample-1081',
    invoiceNumber: 'INV-SAMPLE-1081',
    customerId: 'cust-004',
    customerName: 'Ramesh Nair',
    customerPhone: '9876543212',
    amountPaise: 100000, // ₹1,000
    paymentMethod: 'Card',
    paymentDate: '2026-12-24',
    transactionReference: 'CARD-SAMPLE-1081',
    recordedBy: 'Anitha Menon',
    createdAt: '2026-12-24T12:15:00.000+05:30',
  },
];
