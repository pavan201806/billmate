import type { Product, ProductCategory } from '../types';

export const PRODUCT_CATEGORIES: readonly ProductCategory[] = [
  'Edible Oils',
  'Rice & Grains',
  'Sugar & Pulses',
  'Dairy & Essentials',
] as const;

export const PRODUCT_CATEGORY_FILTERS: readonly ('All Products' | ProductCategory)[] = [
  'All Products',
  ...PRODUCT_CATEGORIES,
] as const;

export const PRODUCT_UNITS: readonly string[] = [
  'Tin',
  'Pouch',
  'Bag',
  'Pack',
  'Jar',
  'Box',
  'Bottle',
  'Kg',
] as const;

export const GST_RATE_OPTIONS: readonly number[] = [0, 5, 12, 18, 28] as const;

/**
 * Single canonical mock product dataset shared across Products & Inventory and New Billing (POS).
 * Prices are stored in integer paise (₹1 = 100 paise). No database persistence is connected yet.
 */
export const INITIAL_PRODUCTS: readonly Product[] = [
  {
    id: 'prod-oil-gd15',
    name: 'Gold Drop Refined Oil 15 kg',
    sku: 'OIL-GD15',
    barcode: '8901234560011',
    category: 'Edible Oils',
    description: 'Refined sunflower oil bulk tin for wholesale & retail counters.',
    purchasePricePaise: 218000, // ₹2,180
    sellingPricePaise: 240000, // ₹2,400
    taxRatePercent: 5,
    availableStock: 24,
    lowStockThreshold: 6,
    unit: 'Tin',
    status: 'Active',
    createdAt: '2026-11-04',
  },
  {
    id: 'prod-oil-fo01',
    name: 'Fortune Sunlite Sunflower Oil 1L',
    sku: 'OIL-FO01',
    barcode: '8901234560028',
    category: 'Edible Oils',
    description: '1L retail pouch fortified with vitamins A and D.',
    purchasePricePaise: 12900, // ₹129
    sellingPricePaise: 14500, // ₹145
    taxRatePercent: 5,
    availableStock: 42,
    lowStockThreshold: 10,
    unit: 'Pouch',
    status: 'Active',
    createdAt: '2026-11-08',
  },
  {
    id: 'prod-rice-sm25',
    name: 'Sona Masoori Rice 25 kg',
    sku: 'RICE-SM25',
    barcode: '8901234560035',
    category: 'Rice & Grains',
    description: 'Aged lightweight raw rice suitable for daily use.',
    purchasePricePaise: 132000, // ₹1,320
    sellingPricePaise: 148000, // ₹1,480
    taxRatePercent: 5,
    availableStock: 18,
    lowStockThreshold: 5,
    unit: 'Bag',
    status: 'Active',
    createdAt: '2026-11-12',
  },
  {
    id: 'prod-rice-ba25',
    name: 'India Gate Basmati Rice 25 kg',
    sku: 'RICE-BA25',
    barcode: '8901234560042',
    category: 'Rice & Grains',
    description: 'Long-grain premium basmati bulk sack.',
    purchasePricePaise: 248000, // ₹2,480
    sellingPricePaise: 275000, // ₹2,750
    taxRatePercent: 5,
    availableStock: 4, // Low stock
    lowStockThreshold: 6,
    unit: 'Bag',
    status: 'Active',
    createdAt: '2026-11-15',
  },
  {
    id: 'prod-sug-m30',
    name: 'Sugar 50 kg (M-30 Grade)',
    sku: 'SUG-M30',
    barcode: '8901234560059',
    category: 'Sugar & Pulses',
    description: 'Standard M-30 crystal sugar bulk sack.',
    purchasePricePaise: 194000, // ₹1,940
    sellingPricePaise: 210000, // ₹2,100
    taxRatePercent: 5,
    availableStock: 15,
    lowStockThreshold: 5,
    unit: 'Bag',
    status: 'Active',
    createdAt: '2026-11-19',
  },
  {
    id: 'prod-dal-td01',
    name: 'Toor Dal 1 kg Pack',
    sku: 'DAL-TD01',
    barcode: '8901234560066',
    category: 'Sugar & Pulses',
    description: 'Unpolished split pigeon pea retail pack.',
    purchasePricePaise: 13800, // ₹138
    sellingPricePaise: 15800, // ₹158
    taxRatePercent: 0,
    availableStock: 0, // Out of stock
    lowStockThreshold: 8,
    unit: 'Pack',
    status: 'Active',
    createdAt: '2026-11-22',
  },
  {
    id: 'prod-atta-10',
    name: 'Aashirvaad Chakki Atta 10 kg',
    sku: 'GRN-AA10',
    barcode: '8901234560073',
    category: 'Rice & Grains',
    description: 'Whole wheat chakki-ground flour family pack.',
    purchasePricePaise: 41200, // ₹412
    sellingPricePaise: 46550, // ₹465.50
    taxRatePercent: 5,
    availableStock: 5, // Low stock
    lowStockThreshold: 6,
    unit: 'Bag',
    status: 'Active',
    createdAt: '2026-11-25',
  },
  {
    id: 'prod-dairy-ghee',
    name: 'Nandini Pure Cow Ghee 500 ml',
    sku: 'DRY-NG500',
    barcode: '8901234560080',
    category: 'Dairy & Essentials',
    description: 'Aromatic pure cow ghee jar.',
    purchasePricePaise: 28500, // ₹285
    sellingPricePaise: 32500, // ₹325
    taxRatePercent: 12,
    availableStock: 30,
    lowStockThreshold: 8,
    unit: 'Jar',
    status: 'Active',
    createdAt: '2026-12-01',
  },
  {
    id: 'prod-ess-salt',
    name: 'Tata Iodized Salt 1 kg',
    sku: 'ESS-TS01',
    barcode: '8901234560097',
    category: 'Dairy & Essentials',
    description: 'Vacuum evaporated iodized table salt.',
    purchasePricePaise: 2200, // ₹22
    sellingPricePaise: 2800, // ₹28
    taxRatePercent: 0,
    availableStock: 60,
    lowStockThreshold: 12,
    unit: 'Pack',
    status: 'Active',
    createdAt: '2026-12-05',
  },
];
