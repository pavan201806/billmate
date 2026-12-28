import type { PosProduct, ProductCategory } from '../types';

export const PRODUCT_CATEGORIES: readonly ('All Products' | ProductCategory)[] = [
  'All Products',
  'Edible Oils',
  'Rice & Grains',
  'Sugar & Pulses',
  'Dairy & Essentials',
] as const;

/**
 * Sample mock product catalog for Phase 2 client-side POS preview.
 * Prices are integer paise (₹1 = 100 paise). No live inventory API is connected yet.
 */
export const MOCK_POS_PRODUCTS: readonly PosProduct[] = [
  {
    id: 'prod-oil-gd15',
    name: 'Gold Drop Refined Oil 15 kg',
    sku: 'OIL-GD15',
    category: 'Edible Oils',
    sellingPricePaise: 240000, // ₹2,400
    taxRatePercent: 5,
    availableStock: 24,
    lowStockThreshold: 6,
    unit: 'Tin',
  },
  {
    id: 'prod-oil-fo01',
    name: 'Fortune Sunlite Sunflower Oil 1L',
    sku: 'OIL-FO01',
    category: 'Edible Oils',
    sellingPricePaise: 14500, // ₹145
    taxRatePercent: 5,
    availableStock: 42,
    lowStockThreshold: 10,
    unit: 'Pouch',
  },
  {
    id: 'prod-rice-sm25',
    name: 'Sona Masoori Rice 25 kg',
    sku: 'RICE-SM25',
    category: 'Rice & Grains',
    sellingPricePaise: 148000, // ₹1,480
    taxRatePercent: 5,
    availableStock: 18,
    lowStockThreshold: 5,
    unit: 'Bag',
  },
  {
    id: 'prod-rice-ba25',
    name: 'India Gate Basmati Rice 25 kg',
    sku: 'RICE-BA25',
    category: 'Rice & Grains',
    sellingPricePaise: 275000, // ₹2,750
    taxRatePercent: 5,
    availableStock: 4, // Low stock
    lowStockThreshold: 6,
    unit: 'Bag',
  },
  {
    id: 'prod-sug-m30',
    name: 'Sugar 50 kg (M-30 Grade)',
    sku: 'SUG-M30',
    category: 'Sugar & Pulses',
    sellingPricePaise: 210000, // ₹2,100
    taxRatePercent: 5,
    availableStock: 15,
    lowStockThreshold: 5,
    unit: 'Bag',
  },
  {
    id: 'prod-dal-td01',
    name: 'Toor Dal 1 kg Pack',
    sku: 'DAL-TD01',
    category: 'Sugar & Pulses',
    sellingPricePaise: 15800, // ₹158
    taxRatePercent: 0,
    availableStock: 0, // Out of stock
    lowStockThreshold: 8,
    unit: 'Pack',
  },
  {
    id: 'prod-atta-10',
    name: 'Aashirvaad Chakki Atta 10 kg',
    sku: 'GRN-AA10',
    category: 'Rice & Grains',
    sellingPricePaise: 46550, // ₹465.50
    taxRatePercent: 5,
    availableStock: 5, // Low stock
    lowStockThreshold: 6,
    unit: 'Bag',
  },
  {
    id: 'prod-dairy-ghee',
    name: 'Nandini Pure Cow Ghee 500 ml',
    sku: 'DRY-NG500',
    category: 'Dairy & Essentials',
    sellingPricePaise: 32500, // ₹325
    taxRatePercent: 12,
    availableStock: 30,
    lowStockThreshold: 8,
    unit: 'Jar',
  },
  {
    id: 'prod-ess-salt',
    name: 'Tata Iodized Salt 1 kg',
    sku: 'ESS-TS01',
    category: 'Dairy & Essentials',
    sellingPricePaise: 2800, // ₹28
    taxRatePercent: 0,
    availableStock: 60,
    lowStockThreshold: 12,
    unit: 'Pack',
  },
];
