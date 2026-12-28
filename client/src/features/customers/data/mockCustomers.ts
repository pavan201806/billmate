import type { Customer, PosCustomerView } from '../types';

export const WALK_IN_CUSTOMER: PosCustomerView = {
  id: 'cust-walkin',
  code: 'WALK-IN',
  name: 'Walk-in Customer',
  phone: '—',
  type: 'Walk-in',
  previousOutstandingPaise: 0,
};

/**
 * Single canonical mock customer collection shared by Customer Management and New Billing (POS).
 * All monetary values are stored in integer paise (₹1 = 100 paise). No database persistence yet.
 */
export const INITIAL_CUSTOMERS: readonly Customer[] = [
  {
    id: 'cust-001',
    customerCode: 'CUST-1001',
    name: 'Ravi Stores',
    phone: '9876543210',
    email: 'ravistores@example.com',
    customerType: 'Wholesale',
    address: '#42, Market Road, Chickpet, Bengaluru',
    gstin: '29AABCR1234F1Z5',
    creditLimitPaise: 10000000, // ₹1,00,000
    outstandingBalancePaise: 500000, // ₹5,000
    status: 'Active',
    createdAt: '2026-10-12',
    updatedAt: '2026-12-20',
  },
  {
    id: 'cust-002',
    customerCode: 'CUST-1002',
    name: 'Sri Lakshmi Supermart',
    phone: '9845011223',
    email: 'accounts@srilakshmi.example.com',
    customerType: 'Wholesale',
    address: '14th Main, Jayanagar, Bengaluru',
    gstin: '29AADCS5678G1Z2',
    creditLimitPaise: 25000000, // ₹2,50,000
    outstandingBalancePaise: 0,
    status: 'Active',
    createdAt: '2026-10-18',
    updatedAt: '2026-12-22',
  },
  {
    id: 'cust-003',
    customerCode: 'CUST-1003',
    name: 'Kumar General Store',
    phone: '9876543211',
    customerType: 'Wholesale',
    address: 'KR Market Circle, Bengaluru',
    creditLimitPaise: 5000000, // ₹50,000
    outstandingBalancePaise: 740000, // ₹7,400
    status: 'Active',
    createdAt: '2026-11-02',
    updatedAt: '2026-12-24',
  },
  {
    id: 'cust-004',
    customerCode: 'CUST-1004',
    name: 'Ramesh Nair',
    phone: '9876543212',
    customerType: 'Retail',
    address: 'Malleshwaram 8th Cross, Bengaluru',
    creditLimitPaise: 1000000, // ₹10,000
    outstandingBalancePaise: 200000, // ₹2,000
    status: 'Active',
    createdAt: '2026-11-15',
    updatedAt: '2026-12-26',
  },
];
