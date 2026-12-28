import type { PosCustomer } from '../types';

export const WALK_IN_CUSTOMER: PosCustomer = {
  id: 'cust-walkin',
  code: 'WALK-IN',
  name: 'Walk-in Customer',
  phone: '—',
  type: 'Walk-in',
  previousOutstandingPaise: 0,
};

/**
 * Sample mock customers for Phase 2 client-side POS selection.
 * No customer CRUD or backend API is connected yet.
 */
export const MOCK_POS_CUSTOMERS: readonly PosCustomer[] = [
  WALK_IN_CUSTOMER,
  {
    id: 'cust-001',
    code: 'CUST-1001',
    name: 'Ravi Stores',
    phone: '9876543210',
    type: 'Wholesale',
    address: '#42, Market Road, Chickpet, Bengaluru',
    previousOutstandingPaise: 500000, // ₹5,000
  },
  {
    id: 'cust-002',
    code: 'CUST-1002',
    name: 'Sri Lakshmi Supermart',
    phone: '9845011223',
    type: 'Wholesale',
    address: '14th Main, Jayanagar, Bengaluru',
    previousOutstandingPaise: 0,
  },
  {
    id: 'cust-003',
    code: 'CUST-1003',
    name: 'Kumar General Store',
    phone: '9876543211',
    type: 'Wholesale',
    address: 'KR Market Circle, Bengaluru',
    previousOutstandingPaise: 740000, // ₹7,400
  },
  {
    id: 'cust-004',
    code: 'CUST-1004',
    name: 'Ramesh Nair',
    phone: '9876543212',
    type: 'Retail',
    address: 'Malleshwaram 8th Cross, Bengaluru',
    previousOutstandingPaise: 200000, // ₹2,000
  },
];
