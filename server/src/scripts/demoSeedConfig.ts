import { Types } from 'mongoose';
import type { InvoicePaymentMethod, InvoicePaymentStatus } from '../models/Invoice';
import { calculateInvoiceTotals, getBusinessDateKey } from '../utils/billing';

export const DEMO_SEED_KEY = 'BILLMATE_GROCERY_DEMO_V1';

const FORBIDDEN_DB_TOKENS = new Set(['prod', 'production', 'live', 'primary-prod', 'main-prod']);

export interface DemoSafetyCheckResult {
  safe: boolean;
  reason?: string;
}

/**
 * Strictly blocks demo seeding/reset against production environments or
 * database names containing production indicators. Never accepts credentials.
 */
export const checkDemoSeedSafety = (params: {
  nodeEnv: string;
  dbName: string;
  extraForbiddenDbs?: readonly string[];
}): DemoSafetyCheckResult => {
  const { nodeEnv, dbName, extraForbiddenDbs = [] } = params;
  if (nodeEnv.trim().toLowerCase() === 'production') {
    return {
      safe: false,
      reason: 'Refusing to run demo seed script when NODE_ENV=production.',
    };
  }
  const normalizedDb = dbName.trim().toLowerCase();
  if (!normalizedDb) {
    return { safe: false, reason: 'Could not resolve target MongoDB database name.' };
  }
  const extraSet = new Set(extraForbiddenDbs.map((d) => d.trim().toLowerCase()).filter(Boolean));
  if (extraSet.has(normalizedDb)) {
    return {
      safe: false,
      reason: `Database "${dbName}" is explicitly configured as a protected/production database.`,
    };
  }
  const segments = normalizedDb.split(/[-_.]/).filter(Boolean);
  if (FORBIDDEN_DB_TOKENS.has(normalizedDb) || segments.some((s) => FORBIDDEN_DB_TOKENS.has(s))) {
    return {
      safe: false,
      reason: `Refusing to run demo seed script against database "${dbName}" because its name indicates a production/live database.`,
    };
  }
  return { safe: true };
};

export interface DemoSupplierSpec {
  name: string;
  phone: string;
  email: string;
}

export const DEMO_BEATS = [
  {
    code: 'BDM-01',
    name: 'Central Market Route',
    area: 'MG Road & Main Bazaar',
    description: 'High-volume kirana and retail stores near central market.',
  },
  {
    code: 'BDM-02',
    name: 'Station Road Route',
    area: 'Railway Station & Bus Stand',
    description: 'Commuter supermarkets, bakeries and tea stalls.',
  },
  {
    code: 'BDM-03',
    name: 'Residential Colony Route',
    area: 'Green Park & Vidya Nagar',
    description: 'Neighborhood grocery stores and apartment mini-marts.',
  },
] as const;

export const DEMO_CATEGORIES = [
  'Staples & Grains',
  'Edible Oils & Ghee',
  'Dairy & Bakery',
  'Beverages',
  'Snacks & Biscuits',
  'Personal Care',
  'Household & Cleaning',
  'Spices & Masala',
] as const;

export const DEMO_SUPPLIERS: readonly DemoSupplierSpec[] = [
  { name: 'Sri Ganesh Wholesale', phone: '9845011223', email: 'orders@sriganeshwholesale.example' },
  { name: 'Deccan Oil Distributors', phone: '9845022334', email: 'sales@deccanoils.example' },
  { name: 'Kaveri Agro Foods', phone: '9845033445', email: 'dispatch@kaveriagro.example' },
  { name: 'Metro FMCG Agencies', phone: '9845044556', email: 'billing@metrofmcg.example' },
  { name: 'Nandi Dairy Supply', phone: '9845055667', email: 'supply@nandidairy.example' },
];

export interface DemoProductSpec {
  name: string;
  sku: string;
  category: (typeof DEMO_CATEGORIES)[number];
  unit: string;
  purchasePricePaise: number;
  sellingPricePaise: number;
  taxRatePercent: number;
  openingStock: number;
  lowStockThreshold: number;
  targetStockProfile: 'healthy' | 'low' | 'zero';
}

// 36 realistic Indian supermarket/grocery items (paise: ₹1 = 100 paise)
export const DEMO_PRODUCTS: readonly DemoProductSpec[] = [
  // Staples & Grains (6)
  {
    name: 'Sona Masoori Rice 25kg',
    sku: 'DM-RICE-25K',
    category: 'Staples & Grains',
    unit: '25KG',
    purchasePricePaise: 118000,
    sellingPricePaise: 135000,
    taxRatePercent: 5,
    openingStock: 30,
    lowStockThreshold: 8,
    targetStockProfile: 'healthy',
  },
  {
    name: 'India Gate Basmati Rice 5kg',
    sku: 'DM-BASM-5K',
    category: 'Staples & Grains',
    unit: '5KG',
    purchasePricePaise: 46000,
    sellingPricePaise: 54000,
    taxRatePercent: 5,
    openingStock: 28,
    lowStockThreshold: 8,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Aashirvaad Chakki Atta 10kg',
    sku: 'DM-ATTA-10K',
    category: 'Staples & Grains',
    unit: '10KG',
    purchasePricePaise: 39000,
    sellingPricePaise: 45000,
    taxRatePercent: 0,
    openingStock: 32,
    lowStockThreshold: 10,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Toor Dal Premium 1kg',
    sku: 'DM-TOOR-1K',
    category: 'Staples & Grains',
    unit: '1KG',
    purchasePricePaise: 12800,
    sellingPricePaise: 15200,
    taxRatePercent: 0,
    openingStock: 45,
    lowStockThreshold: 12,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Moong Dal Split 1kg',
    sku: 'DM-MONG-1K',
    category: 'Staples & Grains',
    unit: '1KG',
    purchasePricePaise: 10400,
    sellingPricePaise: 12500,
    taxRatePercent: 0,
    openingStock: 22,
    lowStockThreshold: 10,
    targetStockProfile: 'low',
  },
  {
    name: 'Refined Sugar 5kg',
    sku: 'DM-SUGR-5K',
    category: 'Staples & Grains',
    unit: '5KG',
    purchasePricePaise: 21000,
    sellingPricePaise: 24500,
    taxRatePercent: 5,
    openingStock: 40,
    lowStockThreshold: 10,
    targetStockProfile: 'healthy',
  },

  // Edible Oils & Ghee (5)
  {
    name: 'Sunflower Oil 15ltr Tin',
    sku: 'DM-SFOL-15L',
    category: 'Edible Oils & Ghee',
    unit: '15LTR',
    purchasePricePaise: 192000,
    sellingPricePaise: 216000,
    taxRatePercent: 5,
    openingStock: 18,
    lowStockThreshold: 6,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Freedom Sunflower Oil 1ltr',
    sku: 'DM-SFOL-1L',
    category: 'Edible Oils & Ghee',
    unit: '1LTR',
    purchasePricePaise: 12600,
    sellingPricePaise: 14800,
    taxRatePercent: 5,
    openingStock: 80,
    lowStockThreshold: 20,
    targetStockProfile: 'healthy',
  },
  {
    name: 'FK Palm Oil 15kg Tin',
    sku: 'DM-PALM-15K',
    category: 'Edible Oils & Ghee',
    unit: '15KG',
    purchasePricePaise: 158000,
    sellingPricePaise: 179000,
    taxRatePercent: 5,
    openingStock: 10,
    lowStockThreshold: 5,
    targetStockProfile: 'zero',
  },
  {
    name: 'SS Groundnut Oil 4ltr Jar',
    sku: 'DM-GNOL-4L',
    category: 'Edible Oils & Ghee',
    unit: '4LTR',
    purchasePricePaise: 68000,
    sellingPricePaise: 78500,
    taxRatePercent: 5,
    openingStock: 20,
    lowStockThreshold: 6,
    targetStockProfile: 'low',
  },
  {
    name: 'Nandini Pure Ghee 1ltr',
    sku: 'DM-GHEE-1L',
    category: 'Edible Oils & Ghee',
    unit: '1LTR',
    purchasePricePaise: 54000,
    sellingPricePaise: 62500,
    taxRatePercent: 12,
    openingStock: 22,
    lowStockThreshold: 6,
    targetStockProfile: 'healthy',
  },

  // Dairy & Bakery (4)
  {
    name: 'Toned Milk 500ml Pouch',
    sku: 'DM-MILK-500',
    category: 'Dairy & Bakery',
    unit: 'PACK',
    purchasePricePaise: 2400,
    sellingPricePaise: 2800,
    taxRatePercent: 0,
    openingStock: 90,
    lowStockThreshold: 25,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Amul Butter 500g',
    sku: 'DM-BUTR-500',
    category: 'Dairy & Bakery',
    unit: '500G',
    purchasePricePaise: 24200,
    sellingPricePaise: 27800,
    taxRatePercent: 12,
    openingStock: 28,
    lowStockThreshold: 8,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Fresh Paneer 200g',
    sku: 'DM-PANR-200',
    category: 'Dairy & Bakery',
    unit: '200G',
    purchasePricePaise: 7600,
    sellingPricePaise: 9200,
    taxRatePercent: 5,
    openingStock: 16,
    lowStockThreshold: 8,
    targetStockProfile: 'low',
  },
  {
    name: 'Whole Wheat Bread 400g',
    sku: 'DM-BRED-400',
    category: 'Dairy & Bakery',
    unit: 'PACK',
    purchasePricePaise: 3200,
    sellingPricePaise: 4200,
    taxRatePercent: 0,
    openingStock: 42,
    lowStockThreshold: 12,
    targetStockProfile: 'healthy',
  },

  // Beverages (4)
  {
    name: 'Red Label Tea 500g',
    sku: 'DM-TEAP-500',
    category: 'Beverages',
    unit: '500G',
    purchasePricePaise: 22500,
    sellingPricePaise: 26800,
    taxRatePercent: 5,
    openingStock: 35,
    lowStockThreshold: 10,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Bru Instant Coffee 200g',
    sku: 'DM-COFF-200',
    category: 'Beverages',
    unit: '200G',
    purchasePricePaise: 29500,
    sellingPricePaise: 34500,
    taxRatePercent: 18,
    openingStock: 24,
    lowStockThreshold: 6,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Real Mango Juice 1ltr',
    sku: 'DM-JUIC-1L',
    category: 'Beverages',
    unit: '1LTR',
    purchasePricePaise: 8600,
    sellingPricePaise: 11000,
    taxRatePercent: 12,
    openingStock: 32,
    lowStockThreshold: 10,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Mineral Water 1ltr Case (12)',
    sku: 'DM-WATR-CS',
    category: 'Beverages',
    unit: 'CASE',
    purchasePricePaise: 16000,
    sellingPricePaise: 21000,
    taxRatePercent: 18,
    openingStock: 26,
    lowStockThreshold: 8,
    targetStockProfile: 'healthy',
  },

  // Snacks & Biscuits (5)
  {
    name: 'Parle-G Gold Biscuits 1kg',
    sku: 'DM-PRLG-1K',
    category: 'Snacks & Biscuits',
    unit: '1KG',
    purchasePricePaise: 9600,
    sellingPricePaise: 12000,
    taxRatePercent: 18,
    openingStock: 45,
    lowStockThreshold: 12,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Good Day Cashew 600g',
    sku: 'DM-GDDY-600',
    category: 'Snacks & Biscuits',
    unit: 'PACK',
    purchasePricePaise: 9800,
    sellingPricePaise: 12500,
    taxRatePercent: 18,
    openingStock: 36,
    lowStockThreshold: 10,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Haldiram Bhujia Sev 400g',
    sku: 'DM-BHUJ-400',
    category: 'Snacks & Biscuits',
    unit: '400G',
    purchasePricePaise: 9200,
    sellingPricePaise: 11500,
    taxRatePercent: 12,
    openingStock: 30,
    lowStockThreshold: 8,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Maggi Noodles 12-Pack',
    sku: 'DM-MAGI-12P',
    category: 'Snacks & Biscuits',
    unit: 'PACK',
    purchasePricePaise: 14200,
    sellingPricePaise: 16800,
    taxRatePercent: 12,
    openingStock: 40,
    lowStockThreshold: 10,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Lays Classic Salted Family Pack',
    sku: 'DM-LAYS-FAM',
    category: 'Snacks & Biscuits',
    unit: 'PACK',
    purchasePricePaise: 3800,
    sellingPricePaise: 5000,
    taxRatePercent: 12,
    openingStock: 12,
    lowStockThreshold: 8,
    targetStockProfile: 'zero',
  },

  // Personal Care (4)
  {
    name: 'Lifebuoy Soap 4x125g',
    sku: 'DM-LIFE-4P',
    category: 'Personal Care',
    unit: 'PACK',
    purchasePricePaise: 11800,
    sellingPricePaise: 14500,
    taxRatePercent: 18,
    openingStock: 36,
    lowStockThreshold: 10,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Colgate Strong Teeth 500g',
    sku: 'DM-COLG-500',
    category: 'Personal Care',
    unit: '500G',
    purchasePricePaise: 18500,
    sellingPricePaise: 22500,
    taxRatePercent: 18,
    openingStock: 26,
    lowStockThreshold: 8,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Clinic Plus Shampoo 650ml',
    sku: 'DM-SHMP-650',
    category: 'Personal Care',
    unit: 'BOTTLE',
    purchasePricePaise: 27000,
    sellingPricePaise: 32500,
    taxRatePercent: 18,
    openingStock: 18,
    lowStockThreshold: 6,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Parachute Coconut Oil 500ml',
    sku: 'DM-COCO-500',
    category: 'Personal Care',
    unit: '500ML',
    purchasePricePaise: 19200,
    sellingPricePaise: 22800,
    taxRatePercent: 18,
    openingStock: 14,
    lowStockThreshold: 8,
    targetStockProfile: 'low',
  },

  // Household & Cleaning (4)
  {
    name: 'Surf Excel Easy Wash 1.5kg',
    sku: 'DM-SURF-15K',
    category: 'Household & Cleaning',
    unit: '1.5KG',
    purchasePricePaise: 18500,
    sellingPricePaise: 22000,
    taxRatePercent: 18,
    openingStock: 30,
    lowStockThreshold: 8,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Vim Dishwash Liquid 750ml',
    sku: 'DM-VIML-750',
    category: 'Household & Cleaning',
    unit: '750ML',
    purchasePricePaise: 13500,
    sellingPricePaise: 16500,
    taxRatePercent: 18,
    openingStock: 28,
    lowStockThreshold: 8,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Harpic Toilet Cleaner 1ltr',
    sku: 'DM-HARP-1L',
    category: 'Household & Cleaning',
    unit: '1LTR',
    purchasePricePaise: 16800,
    sellingPricePaise: 20500,
    taxRatePercent: 18,
    openingStock: 24,
    lowStockThreshold: 8,
    targetStockProfile: 'healthy',
  },
  {
    name: 'Lizol Floor Cleaner 2ltr',
    sku: 'DM-LIZL-2L',
    category: 'Household & Cleaning',
    unit: '2LTR',
    purchasePricePaise: 29500,
    sellingPricePaise: 35500,
    taxRatePercent: 18,
    openingStock: 18,
    lowStockThreshold: 6,
    targetStockProfile: 'healthy',
  },

  // Spices & Masala (4)
  {
    name: 'Everest Turmeric Powder 500g',
    sku: 'DM-TURM-500',
    category: 'Spices & Masala',
    unit: '500G',
    purchasePricePaise: 14500,
    sellingPricePaise: 17500,
    taxRatePercent: 5,
    openingStock: 30,
    lowStockThreshold: 8,
    targetStockProfile: 'healthy',
  },
  {
    name: 'MTR Chilli Powder 500g',
    sku: 'DM-CHIL-500',
    category: 'Spices & Masala',
    unit: '500G',
    purchasePricePaise: 16200,
    sellingPricePaise: 19600,
    taxRatePercent: 5,
    openingStock: 26,
    lowStockThreshold: 8,
    targetStockProfile: 'healthy',
  },
  {
    name: 'MDH Garam Masala 100g',
    sku: 'DM-GARM-100',
    category: 'Spices & Masala',
    unit: '100G',
    purchasePricePaise: 7200,
    sellingPricePaise: 8800,
    taxRatePercent: 5,
    openingStock: 15,
    lowStockThreshold: 8,
    targetStockProfile: 'low',
  },
  {
    name: 'Tata Salt Iodized 1kg',
    sku: 'DM-SALT-1K',
    category: 'Spices & Masala',
    unit: '1KG',
    purchasePricePaise: 2300,
    sellingPricePaise: 2800,
    taxRatePercent: 0,
    openingStock: 100,
    lowStockThreshold: 25,
    targetStockProfile: 'healthy',
  },
];

export interface DemoCustomerSpec {
  code: string;
  name: string;
  phone: string;
  customerType: 'WHOLESALE' | 'RETAIL';
  beatIndex: number | null;
  address: string;
  gstin?: string;
  creditLimitPaise: number;
}

export const DEMO_CUSTOMERS: readonly DemoCustomerSpec[] = [
  {
    code: 'DMC-001',
    name: 'Sri Lakshmi Kirana',
    phone: '9100000101',
    customerType: 'WHOLESALE',
    beatIndex: 0,
    address: '12 Main Bazaar',
    gstin: '29AABCS1429B1Z1',
    creditLimitPaise: 10000000,
  },
  {
    code: 'DMC-002',
    name: 'Annapurna Provision Store',
    phone: '9100000102',
    customerType: 'WHOLESALE',
    beatIndex: 0,
    address: '45 MG Road',
    gstin: '29AABCA1234B1Z2',
    creditLimitPaise: 8000000,
  },
  {
    code: 'DMC-003',
    name: 'Ganesh General Traders',
    phone: '9100000103',
    customerType: 'WHOLESALE',
    beatIndex: 0,
    address: '8 Market Cross',
    creditLimitPaise: 7500000,
  },
  {
    code: 'DMC-004',
    name: 'Padmavathi Mart',
    phone: '9100000104',
    customerType: 'RETAIL',
    beatIndex: 0,
    address: '22 Subhash Nagar',
    creditLimitPaise: 3000000,
  },
  {
    code: 'DMC-005',
    name: 'Balaji Super Shop',
    phone: '9100000105',
    customerType: 'RETAIL',
    beatIndex: 0,
    address: '19 Temple Street',
    creditLimitPaise: 3000000,
  },
  {
    code: 'DMC-006',
    name: 'Venkateswara Enterprises',
    phone: '9100000106',
    customerType: 'WHOLESALE',
    beatIndex: 0,
    address: '71 Cloth Market',
    gstin: '29AABCV5678B1Z3',
    creditLimitPaise: 9000000,
  },
  {
    code: 'DMC-007',
    name: 'Kamala Daily Needs',
    phone: '9100000107',
    customerType: 'RETAIL',
    beatIndex: 0,
    address: '5 Gandhi Square',
    creditLimitPaise: 2500000,
  },
  {
    code: 'DMC-008',
    name: 'Station Express Mart',
    phone: '9100000108',
    customerType: 'WHOLESALE',
    beatIndex: 1,
    address: '1 Railway Road',
    gstin: '29AABCE9876B1Z4',
    creditLimitPaise: 9500000,
  },
  {
    code: 'DMC-009',
    name: 'Royal Tea & Bakery',
    phone: '9100000109',
    customerType: 'RETAIL',
    beatIndex: 1,
    address: '14 Platform Cross',
    creditLimitPaise: 2500000,
  },
  {
    code: 'DMC-010',
    name: 'Metro Mini Supermarket',
    phone: '9100000110',
    customerType: 'WHOLESALE',
    beatIndex: 1,
    address: '33 Bus Stand Lane',
    creditLimitPaise: 7000000,
  },
  {
    code: 'DMC-011',
    name: 'Kiran Stores',
    phone: '9100000111',
    customerType: 'RETAIL',
    beatIndex: 1,
    address: '27 Old Station Rd',
    creditLimitPaise: 2000000,
  },
  {
    code: 'DMC-012',
    name: 'Nagaraj Provisions',
    phone: '9100000112',
    customerType: 'RETAIL',
    beatIndex: 1,
    address: '9 Goods Shed Rd',
    creditLimitPaise: 3000000,
  },
  {
    code: 'DMC-013',
    name: 'A1 Corner Store',
    phone: '9100000113',
    customerType: 'RETAIL',
    beatIndex: 1,
    address: '60 Junction Circle',
    creditLimitPaise: 2000000,
  },
  {
    code: 'DMC-014',
    name: 'Sai Krupa Grocers',
    phone: '9100000114',
    customerType: 'WHOLESALE',
    beatIndex: 1,
    address: '42 Commercial Complex',
    creditLimitPaise: 6500000,
  },
  {
    code: 'DMC-015',
    name: 'Green Park Fresh',
    phone: '9100000115',
    customerType: 'RETAIL',
    beatIndex: 2,
    address: '11 Green Park 2nd Cross',
    creditLimitPaise: 3500000,
  },
  {
    code: 'DMC-016',
    name: 'Vidya Nagar Mart',
    phone: '9100000116',
    customerType: 'WHOLESALE',
    beatIndex: 2,
    address: '88 Vidya Nagar Main',
    gstin: '29AABCV3344B1Z5',
    creditLimitPaise: 8000000,
  },
  {
    code: 'DMC-017',
    name: 'Sharada Family Store',
    phone: '9100000117',
    customerType: 'RETAIL',
    beatIndex: 2,
    address: '16 Colony Avenue',
    creditLimitPaise: 3000000,
  },
  {
    code: 'DMC-018',
    name: 'Sunshine Apartments Mart',
    phone: '9100000118',
    customerType: 'RETAIL',
    beatIndex: 2,
    address: '3 Park View Block A',
    creditLimitPaise: 2500000,
  },
  {
    code: 'DMC-019',
    name: 'Om Sakthi Provisions',
    phone: '9100000119',
    customerType: 'RETAIL',
    beatIndex: 2,
    address: '54 East Layout',
    creditLimitPaise: 2000000,
  },
  {
    code: 'DMC-020',
    name: 'Prakash Home Needs',
    phone: '9100000120',
    customerType: 'RETAIL',
    beatIndex: 2,
    address: '71 School Road',
    creditLimitPaise: 2000000,
  },
  {
    code: 'DMC-021',
    name: 'Ramesh Retail Depot',
    phone: '9100000121',
    customerType: 'WHOLESALE',
    beatIndex: null,
    address: '101 Ring Road',
    creditLimitPaise: 5000000,
  },
  {
    code: 'DMC-022',
    name: 'Deepak General Store',
    phone: '9100000122',
    customerType: 'RETAIL',
    beatIndex: null,
    address: '18 Bypass Cross',
    creditLimitPaise: 2000000,
  },
];

export interface GeneratedDemoDataset {
  beats: Array<Record<string, unknown> & { _id: Types.ObjectId }>;
  categories: Array<Record<string, unknown> & { _id: Types.ObjectId }>;
  products: Array<Record<string, unknown> & { _id: Types.ObjectId; sku: string }>;
  customers: Array<Record<string, unknown> & { _id: Types.ObjectId }>;
  purchases: Array<Record<string, unknown> & { _id: Types.ObjectId }>;
  invoices: Array<Record<string, unknown> & { _id: Types.ObjectId }>;
  payments: Array<Record<string, unknown> & { _id: Types.ObjectId }>;
  paymentAllocations: Array<Record<string, unknown> & { _id: Types.ObjectId }>;
  salesReturns: Array<Record<string, unknown> & { _id: Types.ObjectId }>;
  creditAdjustments: Array<Record<string, unknown> & { _id: Types.ObjectId }>;
  refunds: Array<Record<string, unknown> & { _id: Types.ObjectId }>;
  stockMovements: Array<Record<string, unknown> & { _id: Types.ObjectId }>;
}

const daysAgoDate = (referenceDate: Date, daysAgo: number, istHour: number): Date => {
  const todayKey = getBusinessDateKey(referenceDate);
  const todayStart = new Date(`${todayKey}T00:00:00.000+05:30`);
  const targetStart = new Date(todayStart.getTime() - daysAgo * 86_400_000);
  return new Date(targetStart.getTime() + istHour * 3_600_000);
};

const PAYMENT_METHODS: readonly InvoicePaymentMethod[] = ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER'];

/**
 * Generates a complete, deterministic, mathematically reconciled supermarket dataset.
 * All stock updates, invoice totals, allocations, credits, and refunds satisfy BillMate's
 * strict reconciliation invariants (`server/src/scripts/reconcile.ts`).
 */
export const buildDemoDataset = (params: {
  businessId: Types.ObjectId;
  actorStaffId: Types.ObjectId;
  actorName: string;
  referenceDate?: Date;
}): GeneratedDemoDataset => {
  const { businessId, actorStaffId, actorName, referenceDate = new Date() } = params;

  // Deterministic pseudo-random helper so re-running/testing is reproducible.
  let seed = 421337;
  const nextInt = (min: number, max: number): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return min + (seed % (max - min + 1));
  };

  // 1. Beats (3)
  const beats = DEMO_BEATS.map((b) => ({
    _id: new Types.ObjectId(),
    businessId,
    beatCode: b.code,
    name: b.name,
    normalizedName: b.name.toLowerCase(),
    area: b.area,
    description: b.description,
    assignedSalespersonId: actorStaffId,
    assignedSalespersonName: actorName,
    status: 'ACTIVE' as const,
    createdBy: actorStaffId,
    updatedBy: actorStaffId,
    createdAt: daysAgoDate(referenceDate, 48, 9),
    updatedAt: daysAgoDate(referenceDate, 48, 9),
  }));

  // 2. Categories (8)
  const categories = DEMO_CATEGORIES.map((name) => ({
    _id: new Types.ObjectId(),
    businessId,
    name,
    normalizedName: name.toLowerCase(),
    slug: name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, ''),
    isActive: true,
    createdBy: actorStaffId,
    updatedBy: actorStaffId,
    createdAt: daysAgoDate(referenceDate, 48, 9),
    updatedAt: daysAgoDate(referenceDate, 48, 9),
  }));
  const catByName = new Map(categories.map((c) => [c.name, c]));

  // 3. Products (36) + Opening stock movements
  const stockByProdId = new Map<string, number>();
  const stockMovements: GeneratedDemoDataset['stockMovements'] = [];

  const products = DEMO_PRODUCTS.map((p) => {
    const id = new Types.ObjectId();
    const cat = catByName.get(p.category)!;
    stockByProdId.set(id.toString(), p.openingStock);
    const createdAt = daysAgoDate(referenceDate, 46, 9);

    if (p.openingStock > 0) {
      stockMovements.push({
        _id: new Types.ObjectId(),
        businessId,
        productId: id,
        movementType: 'OPENING_STOCK',
        quantityDelta: p.openingStock,
        resultingQuantity: p.openingStock,
        sourceType: 'Product',
        sourceId: id,
        actorStaffId,
        reference: `DEMO-INIT-${p.sku}`,
        reason: `Initial stock (${DEMO_SEED_KEY})`,
        metadata: { seedKey: DEMO_SEED_KEY },
        occurredAt: createdAt,
        createdAt,
      });
    }

    return {
      _id: id,
      businessId,
      name: p.name,
      normalizedName: p.name.toLowerCase(),
      sku: p.sku,
      categoryId: cat._id,
      category: cat.name,
      purchasePricePaise: p.purchasePricePaise,
      sellingPricePaise: p.sellingPricePaise,
      taxRatePercent: p.taxRatePercent,
      unit: p.unit,
      availableStock: p.openingStock,
      lowStockThreshold: p.lowStockThreshold,
      status: 'ACTIVE' as const,
      createdBy: actorStaffId,
      updatedBy: actorStaffId,
      createdAt,
      updatedAt: createdAt,
    };
  });

  // 4. Customers (22)
  const customers = DEMO_CUSTOMERS.map((c) => {
    const beat = c.beatIndex !== null ? beats[c.beatIndex] : null;
    const createdAt = daysAgoDate(referenceDate, 46, 10);
    return {
      _id: new Types.ObjectId(),
      businessId,
      customerCode: c.code,
      name: c.name,
      normalizedName: c.name.toLowerCase(),
      phone: c.phone,
      customerType: c.customerType,
      address: c.address,
      ...(c.gstin ? { gstin: c.gstin } : {}),
      creditLimitPaise: c.creditLimitPaise,
      openingBalancePaise: 0,
      beatId: beat ? beat._id : null,
      status: 'ACTIVE' as const,
      createdBy: actorStaffId,
      updatedBy: actorStaffId,
      createdAt,
      updatedAt: createdAt,
    };
  });

  // 5. Purchase Bills (16) spread over last 44..0 days
  const purchases: GeneratedDemoDataset['purchases'] = [];
  const purchaseDays = [44, 41, 38, 35, 31, 28, 24, 21, 17, 14, 10, 7, 4, 2, 1, 0];
  for (let i = 0; i < purchaseDays.length; i += 1) {
    const poId = new Types.ObjectId();
    const supplier = DEMO_SUPPLIERS[i % DEMO_SUPPLIERS.length];
    const poDate = daysAgoDate(referenceDate, purchaseDays[i], 10);
    const poDateKey = getBusinessDateKey(poDate);
    const lineCount = nextInt(2, 4);
    const chosenIndices = new Set<number>();
    while (chosenIndices.size < lineCount) {
      const idx = nextInt(0, products.length - 1);
      // Keep zero-stock products out of late purchases so they finish empty
      if (DEMO_PRODUCTS[idx].targetStockProfile === 'zero' && purchaseDays[i] < 15) continue;
      chosenIndices.add(idx);
    }

    let subtotalPaise = 0;
    let taxPaise = 0;
    const items = [];
    const receiptLines = [];
    // Mark one late purchase as PENDING (not yet received) to test pending PO workflow
    const isPendingPo = i === purchaseDays.length - 2;

    for (const idx of chosenIndices) {
      const prod = products[idx];
      const spec = DEMO_PRODUCTS[idx];
      const qty = spec.targetStockProfile === 'zero' ? 4 : nextInt(8, 20);
      const lineSub = spec.purchasePricePaise * qty;
      const lineTax = Math.round((lineSub * spec.taxRatePercent) / 100);
      subtotalPaise += lineSub;
      taxPaise += lineTax;

      const qtyRec = isPendingPo ? 0 : qty;
      items.push({
        productId: prod._id,
        productName: prod.name,
        sku: prod.sku,
        unit: prod.unit,
        quantityOrdered: qty,
        quantityReceived: qtyRec,
        unitPurchasePricePaise: spec.purchasePricePaise,
        taxRatePercent: spec.taxRatePercent,
        lineSubtotalPaise: lineSub,
        lineDiscountPaise: 0,
        lineTaxPaise: lineTax,
      });

      if (qtyRec > 0) {
        const nextStock = (stockByProdId.get(prod._id.toString()) ?? 0) + qtyRec;
        stockByProdId.set(prod._id.toString(), nextStock);
        receiptLines.push({
          productId: prod._id,
          productName: prod.name,
          sku: prod.sku,
          unit: prod.unit,
          quantity: qtyRec,
        });
        stockMovements.push({
          _id: new Types.ObjectId(),
          businessId,
          productId: prod._id,
          movementType: 'PURCHASE_IN',
          quantityDelta: qtyRec,
          resultingQuantity: nextStock,
          sourceType: 'Purchase',
          sourceId: poId,
          actorStaffId,
          reference: `DMPO-${String(i + 1).padStart(4, '0')}`,
          reason: `Demo purchase receipt (${supplier.name})`,
          metadata: { seedKey: DEMO_SEED_KEY },
          occurredAt: poDate,
          createdAt: poDate,
        });
      }
    }

    const grandTotalPaise = subtotalPaise + taxPaise;
    const paidPaise =
      i % 3 === 0 ? Math.round(grandTotalPaise * 0.5) : i % 5 === 0 ? 0 : grandTotalPaise;
    const balanceDuePaise = grandTotalPaise - paidPaise;
    const paymentStatus =
      paidPaise === 0 ? 'UNPAID' : balanceDuePaise === 0 ? 'PAID' : 'PARTIALLY_PAID';

    purchases.push({
      _id: poId,
      businessId,
      purchaseReference: `DMPO-${String(i + 1).padStart(4, '0')}`,
      supplier: {
        name: supplier.name,
        phone: supplier.phone,
        email: supplier.email,
        invoiceRef: `SUP-${poDateKey.replace(/-/g, '')}-${i + 1}`,
      },
      purchaseDate: poDateKey,
      items,
      subtotalPaise,
      discountPaise: 0,
      taxPaise,
      grandTotalPaise,
      amountPaidPaise: paidPaise,
      balanceDuePaise,
      paymentStatus,
      stockStatus: isPendingPo ? 'PENDING' : 'RECEIVED',
      receiptHistory: isPendingPo
        ? []
        : [
            {
              id: `dmrec-${i + 1}`,
              receivedDate: poDateKey,
              recordedBy: actorStaffId,
              recordedByName: actorName,
              notes: 'Demo stock received',
              lines: receiptLines,
              createdAt: poDate,
            },
          ],
      notes: `Supermarket demo purchase (${DEMO_SEED_KEY})`,
      createdBy: actorStaffId,
      createdByName: actorName,
      cancelledBy: null,
      cancelledAt: null,
      createdAt: poDate,
      updatedAt: poDate,
    });
  }

  // 6. Sales Invoices (68) spread over last 42..0 days (rich density in last 30 days & today)
  const invoices: GeneratedDemoDataset['invoices'] = [];
  const payments: GeneratedDemoDataset['payments'] = [];
  const paymentAllocations: GeneratedDemoDataset['paymentAllocations'] = [];
  const salesReturns: GeneratedDemoDataset['salesReturns'] = [];
  const creditAdjustments: GeneratedDemoDataset['creditAdjustments'] = [];
  const refunds: GeneratedDemoDataset['refunds'] = [];

  const totalInvoices = 68;
  for (let i = 0; i < totalInvoices; i += 1) {
    // Heavily weight recent days (today = 5 invoices, last 7d ~20, rest over 8..42d)
    const daysAgo =
      i >= totalInvoices - 5
        ? 0
        : i >= totalInvoices - 12
          ? nextInt(1, 3)
          : i >= totalInvoices - 24
            ? nextInt(4, 9)
            : nextInt(10, 42);
    const invDate = daysAgoDate(referenceDate, daysAgo, nextInt(11, 20));
    const dateKey = getBusinessDateKey(invDate);
    const invId = new Types.ObjectId();
    const invNumber = `DMINV-${String(i + 1).padStart(4, '0')}`;
    const isWalkIn = i % 13 === 0;
    const customer = isWalkIn ? null : customers[i % customers.length];
    const beatObj =
      customer && customer.beatId ? beats.find((b) => b._id.equals(customer.beatId!)) : null;

    // Pick 2–4 products that have sufficient stock (> 0)
    const desiredLines = nextInt(2, 4);
    const chosen: Array<{ prodIdx: number; qty: number }> = [];
    const seen = new Set<number>();
    for (let attempt = 0; attempt < 40 && chosen.length < desiredLines; attempt += 1) {
      const idx = nextInt(0, products.length - 1);
      if (seen.has(idx)) continue;
      const avail = stockByProdId.get(products[idx]._id.toString()) ?? 0;
      if (avail <= 0) continue;
      const spec = DEMO_PRODUCTS[idx];
      // Leave low-stock items gently low without forcing negatives
      const qty =
        spec.targetStockProfile === 'zero'
          ? Math.min(avail, 2)
          : spec.targetStockProfile === 'low'
            ? Math.min(avail, nextInt(1, 2))
            : Math.min(avail, nextInt(1, 5));
      if (qty <= 0) continue;
      seen.add(idx);
      chosen.push({ prodIdx: idx, qty });
    }
    if (chosen.length === 0) continue;

    const calc = calculateInvoiceTotals(
      chosen.map(({ prodIdx, qty }) => ({
        productId: products[prodIdx]._id.toString(),
        unitPricePaise: DEMO_PRODUCTS[prodIdx].sellingPricePaise,
        quantity: qty,
        taxRatePercent: DEMO_PRODUCTS[prodIdx].taxRatePercent,
      })),
      i % 7 === 0 ? 5000 : 0, // occasional ₹50 discount
    );

    const items = calc.lines.map((line, idx) => {
      const prod = products[chosen[idx].prodIdx];
      const nextStock = (stockByProdId.get(prod._id.toString()) ?? 0) - line.quantity;
      stockByProdId.set(prod._id.toString(), nextStock);
      stockMovements.push({
        _id: new Types.ObjectId(),
        businessId,
        productId: prod._id,
        movementType: 'SALE_OUT',
        quantityDelta: -line.quantity,
        resultingQuantity: nextStock,
        sourceType: 'Invoice',
        sourceId: invId,
        actorStaffId,
        reference: invNumber,
        reason: `Demo sale (${DEMO_SEED_KEY})`,
        metadata: { seedKey: DEMO_SEED_KEY },
        occurredAt: invDate,
        createdAt: invDate,
      });
      return {
        productId: prod._id,
        productName: prod.name,
        sku: prod.sku,
        category: prod.category,
        unit: prod.unit,
        quantity: line.quantity,
        unitPricePaise: line.unitPricePaise,
        standardPricePaise: line.unitPricePaise,
        taxRatePercent: line.taxRatePercent,
        lineSubtotalPaise: line.lineSubtotalPaise,
        lineDiscountPaise: line.lineDiscountPaise,
        lineTaxablePaise: line.lineTaxablePaise,
        lineTaxPaise: line.lineTaxPaise,
        lineTotalPaise: line.lineTotalPaise,
      };
    });

    const method = PAYMENT_METHODS[i % PAYMENT_METHODS.length];
    const customerSnapshot = customer
      ? {
          customerCode: customer.customerCode,
          name: customer.name,
          phone: customer.phone,
          ...(customer.gstin ? { gstin: customer.gstin } : {}),
          ...(customer.address ? { address: customer.address } : {}),
          customerType: customer.customerType,
          ...(beatObj
            ? {
                beatId: beatObj._id,
                beatCode: beatObj.beatCode,
                beatName: beatObj.name,
              }
            : {}),
        }
      : {
          customerCode: 'WALK-IN',
          name: 'Walk-in Customer',
          phone: '0000000000',
          customerType: 'WALK_IN' as const,
        };

    // Cancel 1 invoice (index 5) to exercise SALE_CANCEL_IN movement & register net sales
    const isCancelled = i === 5;
    if (isCancelled) {
      for (const line of items) {
        const restoredStock = (stockByProdId.get(line.productId.toString()) ?? 0) + line.quantity;
        stockByProdId.set(line.productId.toString(), restoredStock);
        stockMovements.push({
          _id: new Types.ObjectId(),
          businessId,
          productId: line.productId,
          movementType: 'SALE_CANCEL_IN',
          quantityDelta: line.quantity,
          resultingQuantity: restoredStock,
          sourceType: 'Invoice',
          sourceId: invId,
          actorStaffId,
          reference: invNumber,
          reason: 'Customer cancelled order (demo)',
          metadata: { seedKey: DEMO_SEED_KEY },
          occurredAt: new Date(invDate.getTime() + 1800_000),
          createdAt: new Date(invDate.getTime() + 1800_000),
        });
      }
    }

    // Payment distribution: ~55% PAID, ~25% PARTIAL, ~20% PENDING (cancelled stays unpaid)
    let amountPaidPaise = 0;
    if (!isCancelled) {
      const bucket = i % 20;
      if (bucket < 11) {
        amountPaidPaise = calc.grandTotalPaise;
      } else if (bucket < 16) {
        // Partial payment (split across two receipts for selected invoices!)
        const p1 = Math.max(100, Math.round(calc.grandTotalPaise * 0.4));
        const p2 = i % 4 === 0 ? Math.max(0, Math.round(calc.grandTotalPaise * 0.25)) : 0;
        const payParts = p2 > 0 ? [p1, p2] : [p1];
        for (let k = 0; k < payParts.length; k += 1) {
          const amt = payParts[k];
          if (amt <= 0) continue;
          const payDate =
            k === 0
              ? invDate
              : new Date(Math.min(referenceDate.getTime(), invDate.getTime() + 2 * 86_400_000));
          const payId = new Types.ObjectId();
          const receiptRef = `DMPAY-${String(payments.length + 1).padStart(4, '0')}`;
          const payMethod = PAYMENT_METHODS[(i + k) % PAYMENT_METHODS.length];
          payments.push({
            _id: payId,
            businessId,
            receiptReference: receiptRef,
            customerId: customer ? customer._id : null,
            customerSnapshot,
            amountPaise: amt,
            paymentMethod: payMethod,
            paymentDate: getBusinessDateKey(payDate),
            paidAt: payDate,
            notes: k === 0 ? 'Initial payment (demo)' : 'Follow-up collection (demo)',
            recordedBy: actorStaffId,
            recordedByName: actorName,
            status: 'POSTED' as const,
            createdAt: payDate,
          });
          paymentAllocations.push({
            _id: new Types.ObjectId(),
            businessId,
            paymentId: payId,
            invoiceId: invId,
            allocatedAmountPaise: amt,
            createdAt: payDate,
          });
          amountPaidPaise += amt;
        }
      }
      if (bucket < 11) {
        const payId = new Types.ObjectId();
        const receiptRef = `DMPAY-${String(payments.length + 1).padStart(4, '0')}`;
        payments.push({
          _id: payId,
          businessId,
          receiptReference: receiptRef,
          customerId: customer ? customer._id : null,
          customerSnapshot,
          amountPaise: calc.grandTotalPaise,
          paymentMethod: method,
          paymentDate: dateKey,
          paidAt: invDate,
          notes: 'Full payment (demo)',
          recordedBy: actorStaffId,
          recordedByName: actorName,
          status: 'POSTED' as const,
          createdAt: invDate,
        });
        paymentAllocations.push({
          _id: new Types.ObjectId(),
          businessId,
          paymentId: payId,
          invoiceId: invId,
          allocatedAmountPaise: calc.grandTotalPaise,
          createdAt: invDate,
        });
      }
    }

    const effectiveBalanceDuePaise = isCancelled
      ? 0
      : Math.max(0, calc.grandTotalPaise - amountPaidPaise);
    const paymentStatus: InvoicePaymentStatus =
      amountPaidPaise >= calc.grandTotalPaise
        ? 'PAID'
        : amountPaidPaise > 0
          ? 'PARTIAL'
          : 'PENDING';

    invoices.push({
      _id: invId,
      businessId,
      invoiceNumber: invNumber,
      customerId: customer ? customer._id : null,
      customerSnapshot,
      invoiceDate: invDate,
      businessDateKey: dateKey,
      items,
      subtotalPaise: calc.subtotalPaise,
      discountPaise: calc.discountPaise,
      taxableAmountPaise: calc.taxableAmountPaise,
      taxPaise: calc.taxPaise,
      grandTotalPaise: calc.grandTotalPaise,
      initialPaymentMethod: method,
      invoiceStatus: isCancelled ? ('CANCELLED' as const) : ('ACTIVE' as const),
      cancelledAt: isCancelled ? new Date(invDate.getTime() + 1800_000) : null,
      cancelledBy: isCancelled ? actorStaffId : null,
      cancelReason: isCancelled ? 'Customer cancelled order (demo)' : null,
      amountPaidPaise,
      returnedCreditPaise: 0,
      effectiveBalanceDuePaise,
      paymentStatus,
      createdBy: actorStaffId,
      createdByName: actorName,
      createdAt: invDate,
      updatedAt: invDate,
    });
  }

  // 7. Sales Returns (3) against active invoices (good sealed restocked vs damaged non-restocked)
  const returnCandidates = invoices
    .filter((inv) => inv.invoiceStatus === 'ACTIVE' && (inv.items as Array<unknown>).length > 0)
    .slice(0, 3);

  for (let r = 0; r < returnCandidates.length; r += 1) {
    const inv = returnCandidates[r];
    const line = (
      inv.items as Array<{
        productId: Types.ObjectId;
        productName: string;
        sku: string;
        unit: string;
        quantity: number;
        unitPricePaise: number;
        taxRatePercent: number;
        lineSubtotalPaise: number;
        lineDiscountPaise: number;
        lineTaxPaise: number;
        lineTotalPaise: number;
      }>
    )[0];
    const retQty = 1;
    const isDamaged = r === 2;
    const restock = !isDamaged;
    const lineSub = line.unitPricePaise * retQty;
    const lineTax = Math.round((lineSub * line.taxRatePercent) / 100);
    const returnTotalPaise = lineSub + lineTax;
    const returnDate = new Date(
      Math.min(referenceDate.getTime(), (inv.invoiceDate as Date).getTime() + 86_400_000),
    );
    const returnDateKey = getBusinessDateKey(returnDate);
    const retId = new Types.ObjectId();
    const retNum = `DMRET-${String(r + 1).padStart(4, '0')}`;

    const outstandingBefore = inv.effectiveBalanceDuePaise as number;
    const outstandingAdjustmentPaise = Math.min(returnTotalPaise, outstandingBefore);
    const refundableCapPaise = Math.max(0, returnTotalPaise - outstandingAdjustmentPaise);
    const refundedAmountPaise = refundableCapPaise > 0 && r === 0 ? refundableCapPaise : 0;

    if (restock) {
      const nextStock = (stockByProdId.get(line.productId.toString()) ?? 0) + retQty;
      stockByProdId.set(line.productId.toString(), nextStock);
      stockMovements.push({
        _id: new Types.ObjectId(),
        businessId,
        productId: line.productId,
        movementType: 'RETURN_RESTOCK_IN',
        quantityDelta: retQty,
        resultingQuantity: nextStock,
        sourceType: 'SalesReturn',
        sourceId: retId,
        actorStaffId,
        reference: retNum,
        reason: 'Good sealed return restocked (demo)',
        metadata: { seedKey: DEMO_SEED_KEY },
        occurredAt: returnDate,
        createdAt: returnDate,
      });
    }

    const refundStatus =
      refundableCapPaise === 0
        ? 'NOT_ELIGIBLE'
        : refundedAmountPaise >= refundableCapPaise
          ? 'REFUNDED'
          : refundedAmountPaise > 0
            ? 'PARTIALLY_REFUNDED'
            : 'PENDING';

    salesReturns.push({
      _id: retId,
      businessId,
      returnNumber: retNum,
      invoiceId: inv._id,
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: inv.invoiceDate,
      customerId: inv.customerId,
      customerSnapshot: {
        customerCode: (inv.customerSnapshot as { customerCode: string }).customerCode,
        name: (inv.customerSnapshot as { name: string }).name,
        phone: (inv.customerSnapshot as { phone: string }).phone,
      },
      returnDate: returnDateKey,
      reason: isDamaged ? 'DEFECTIVE_DAMAGED' : 'CHANGED_MIND',
      notes: `Supermarket demo return (${DEMO_SEED_KEY})`,
      items: [
        {
          productId: line.productId,
          productName: line.productName,
          sku: line.sku,
          unit: line.unit,
          originalQuantity: line.quantity,
          previouslyReturnedQuantity: 0,
          returnQuantity: retQty,
          unitSellingPricePaise: line.unitPricePaise,
          taxRatePercent: line.taxRatePercent,
          lineSubtotalPaise: lineSub,
          lineDiscountPaise: 0,
          lineTaxPaise: lineTax,
          lineTotalPaise: returnTotalPaise,
          condition: isDamaged ? 'DAMAGED' : 'GOOD_SEALED',
          restock,
          restockApplied: restock,
        },
      ],
      totalReturnQuantity: retQty,
      subtotalPaise: lineSub,
      discountPaise: 0,
      taxPaise: lineTax,
      returnTotalPaise,
      outstandingAdjustmentPaise,
      refundableCapPaise,
      refundedAmountPaise,
      returnStatus: 'CONFIRMED',
      refundStatus,
      restockStatus: restock ? 'RESTOCKED' : 'NO_RESTOCK',
      createdBy: actorStaffId,
      createdByName: actorName,
      createdAt: returnDate,
    });

    creditAdjustments.push({
      _id: new Types.ObjectId(),
      businessId,
      returnId: retId,
      returnNumber: retNum,
      invoiceId: inv._id,
      amountPaise: returnTotalPaise,
      outstandingReductionPaise: outstandingAdjustmentPaise,
      refundableExcessPaise: refundableCapPaise,
      adjustmentDate: returnDateKey,
      createdAt: returnDate,
    });

    // Sync cached invoice fields strictly matching credit-note-first accounting
    inv.returnedCreditPaise = (inv.returnedCreditPaise as number) + returnTotalPaise;
    inv.effectiveBalanceDuePaise = Math.max(
      0,
      (inv.grandTotalPaise as number) -
        (inv.returnedCreditPaise as number) -
        (inv.amountPaidPaise as number),
    );
    inv.paymentStatus =
      (inv.effectiveBalanceDuePaise as number) === 0
        ? 'PAID'
        : (inv.amountPaidPaise as number) > 0
          ? 'PARTIAL'
          : 'PENDING';

    if (refundedAmountPaise > 0) {
      refunds.push({
        _id: new Types.ObjectId(),
        businessId,
        refundReference: `DMREF-${String(refunds.length + 1).padStart(4, '0')}`,
        returnId: retId,
        returnNumber: retNum,
        invoiceId: inv._id,
        invoiceNumber: inv.invoiceNumber,
        customerId: inv.customerId,
        customerName: (inv.customerSnapshot as { name: string }).name,
        amountPaise: refundedAmountPaise,
        refundMethod: 'UPI',
        refundDate: returnDateKey,
        notes: 'Demo refund processed',
        processedBy: actorStaffId,
        processedByName: actorName,
        createdAt: returnDate,
      });
    }
  }

  // 8. Reconcile exact final stock onto zero/low target items via realistic audit adjustments
  //    so the dashboard reliably displays 2 zero-stock and several low-stock items!
  for (let i = 0; i < products.length; i += 1) {
    const prod = products[i];
    const spec = DEMO_PRODUCTS[i];
    const current = stockByProdId.get(prod._id.toString()) ?? 0;

    if (spec.targetStockProfile === 'zero' && current > 0) {
      const adjDate = daysAgoDate(referenceDate, 1, 19);
      stockMovements.push({
        _id: new Types.ObjectId(),
        businessId,
        productId: prod._id,
        movementType: 'AUDIT_ADJUSTMENT',
        quantityDelta: -current,
        resultingQuantity: 0,
        sourceType: 'StockAudit',
        sourceId: new Types.ObjectId(),
        actorStaffId,
        reference: `DMAUD-ZERO-${i + 1}`,
        reason: 'Sold out / physical shelf empty (demo)',
        metadata: { seedKey: DEMO_SEED_KEY },
        occurredAt: adjDate,
        createdAt: adjDate,
      });
      stockByProdId.set(prod._id.toString(), 0);
    } else if (spec.targetStockProfile === 'low' && current > spec.lowStockThreshold) {
      const target = Math.max(1, Math.floor(spec.lowStockThreshold / 2));
      const delta = target - current;
      const adjDate = daysAgoDate(referenceDate, 1, 19);
      stockMovements.push({
        _id: new Types.ObjectId(),
        businessId,
        productId: prod._id,
        movementType: 'AUDIT_ADJUSTMENT',
        quantityDelta: delta,
        resultingQuantity: target,
        sourceType: 'StockAudit',
        sourceId: new Types.ObjectId(),
        actorStaffId,
        reference: `DMAUD-LOW-${i + 1}`,
        reason: 'Low shelf count reconciliation (demo)',
        metadata: { seedKey: DEMO_SEED_KEY },
        occurredAt: adjDate,
        createdAt: adjDate,
      });
      stockByProdId.set(prod._id.toString(), target);
    }

    prod.availableStock = stockByProdId.get(prod._id.toString()) ?? 0;
  }

  return {
    beats,
    categories,
    products,
    customers,
    purchases,
    invoices,
    payments,
    paymentAllocations,
    salesReturns,
    creditAdjustments,
    refunds,
    stockMovements,
  };
};
