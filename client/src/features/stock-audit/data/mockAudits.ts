import type { StockAuditRecord } from '../types';

/**
 * Frontend-only mock stock audit history.
 * Completed mock audits reflect past records and NEVER re-apply stock changes on load.
 */
export const INITIAL_AUDITS: readonly StockAuditRecord[] = [
  {
    id: 'aud-sample-0002',
    auditReference: 'AUD-SAMPLE-0002',
    title: 'Month-End Edible Oils Spot Check',
    auditDate: '2026-12-27',
    status: 'Completed',
    notes: 'Routine physical count completed at Main Depot.',
    createdBy: 'Mahesh Gowda',
    completedBy: 'Rajesh Sharma',
    completedAt: '2026-12-27T18:10:00.000+05:30',
    createdAt: '2026-12-27T16:30:00.000+05:30',
    updatedAt: '2026-12-27T18:10:00.000+05:30',
    items: [
      {
        productId: 'prod-oil-gd15',
        productName: 'Gold Drop Refined Oil 15 kg',
        sku: 'OIL-GD15',
        unit: 'Tin',
        systemQuantity: 25,
        physicalQuantity: 24,
      },
      {
        productId: 'prod-oil-fo01',
        productName: 'Fortune Sunlite Sunflower Oil 1L',
        sku: 'OIL-FO01',
        unit: 'Pouch',
        systemQuantity: 42,
        physicalQuantity: 42,
      },
    ],
    adjustments: [
      {
        id: 'adj-sample-001',
        auditId: 'aud-sample-0002',
        auditReference: 'AUD-SAMPLE-0002',
        productId: 'prod-oil-gd15',
        productName: 'Gold Drop Refined Oil 15 kg',
        sku: 'OIL-GD15',
        unit: 'Tin',
        systemQtyBefore: 25,
        physicalQuantity: 24,
        difference: -1,
        systemQtyAfter: 24,
        adjustmentDate: '2026-12-27',
        reason: 'Routine physical count completed at Main Depot.',
        appliedBy: 'Rajesh Sharma',
        createdAt: '2026-12-27T18:10:00.000+05:30',
      },
    ],
  },
  {
    id: 'aud-sample-0001',
    auditReference: 'AUD-SAMPLE-0001',
    title: 'Rice & Grains Shelf Verification',
    auditDate: '2026-12-28',
    status: 'Draft',
    notes: 'In progress — count pending for basmati bags.',
    createdBy: 'Mahesh Gowda',
    createdAt: '2026-12-28T09:15:00.000+05:30',
    updatedAt: '2026-12-28T09:15:00.000+05:30',
    items: [
      {
        productId: 'prod-rice-sm25',
        productName: 'Sona Masoori Rice 25 kg',
        sku: 'RICE-SM25',
        unit: 'Bag',
        systemQuantity: 18,
        physicalQuantity: 19,
      },
      {
        productId: 'prod-rice-ba25',
        productName: 'India Gate Basmati Rice 25 kg',
        sku: 'RICE-BA25',
        unit: 'Bag',
        systemQuantity: 4,
        physicalQuantity: null,
      },
    ],
    adjustments: [],
  },
];
