import mongoose, { type ClientSession, Types } from 'mongoose';
import {
  AuditLog,
  Product,
  ProductCategory,
  StockMovement,
  type IProduct,
  type IProductCategory,
  type ProductStatus,
} from '../../models';
import { sanitizeAuditMetadata, type AuditEntryInput } from '../../services/audit.service';
import { escapeRegex } from '../../utils/query';
import type { ListCategoriesQuery, ListProductsQuery, ProductSortField } from './products.schemas';

export interface ProductCategoryDTO {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  productCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProductDTO {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  categoryId: string;
  category: string;
  description?: string;
  imageUrl?: string;
  purchasePricePaise: number;
  sellingPricePaise: number;
  taxRatePercent: number;
  unit: string;
  availableStock: number;
  lowStockThreshold: number;
  status: ProductStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ProductSummaryCounts {
  total: number;
  inStock: number;
  lowStock: number;
  outOfStock: number;
  inactiveCount: number;
}

export interface PaginatedProductsResult {
  items: ProductRecord[];
  totalItems: number;
  summary: ProductSummaryCounts;
}

export interface CategoryRecord extends ProductCategoryDTO {
  businessId: string;
  normalizedName: string;
}

export interface ProductRecord extends ProductDTO {
  businessId: string;
  normalizedName: string;
}

export interface CreateCategoryRecordInput {
  name: string;
  normalizedName: string;
  slug: string;
  actorStaffId: string;
}

export interface UpdateCategoryRecordInput {
  name: string;
  normalizedName: string;
  slug: string;
  actorStaffId: string;
}

export interface CreateProductRecordInput {
  name: string;
  normalizedName: string;
  sku: string;
  barcode?: string;
  categoryId: string;
  category: string;
  description?: string;
  imageUrl?: string;
  purchasePricePaise: number;
  sellingPricePaise: number;
  taxRatePercent: number;
  unit: string;
  openingStock: number;
  lowStockThreshold: number;
  actorStaffId: string;
}

export interface UpdateProductRecordInput {
  name: string;
  normalizedName: string;
  sku: string;
  barcode?: string;
  categoryId: string;
  category: string;
  description?: string;
  imageUrl?: string;
  purchasePricePaise: number;
  sellingPricePaise: number;
  taxRatePercent: number;
  unit: string;
  lowStockThreshold: number;
  actorStaffId: string;
}

export interface OpeningStockMovementInput {
  productId: string;
  quantity: number;
  actorStaffId: string;
  reference: string;
  reason: string;
}

export interface ProductsRepository {
  // Categories
  listCategories(businessId: string, query: ListCategoriesQuery): Promise<CategoryRecord[]>;
  findCategoryById(
    businessId: string,
    categoryId: string,
    session?: ClientSession,
  ): Promise<CategoryRecord | null>;
  findCategoryByNormalizedNameOrSlug(
    businessId: string,
    normalizedName: string,
    slug: string,
    excludeCategoryId?: string,
    session?: ClientSession,
  ): Promise<CategoryRecord | null>;
  createCategory(
    businessId: string,
    data: CreateCategoryRecordInput,
    session?: ClientSession,
  ): Promise<CategoryRecord>;
  updateCategory(
    businessId: string,
    categoryId: string,
    data: UpdateCategoryRecordInput,
    session?: ClientSession,
  ): Promise<CategoryRecord | null>;
  setCategoryActive(
    businessId: string,
    categoryId: string,
    isActive: boolean,
    actorStaffId: string,
    session?: ClientSession,
  ): Promise<CategoryRecord | null>;
  countProductsInCategory(
    businessId: string,
    categoryId: string,
    session?: ClientSession,
  ): Promise<number>;
  deleteCategory(businessId: string, categoryId: string, session?: ClientSession): Promise<boolean>;
  syncProductCategoryName(
    businessId: string,
    categoryId: string,
    categoryName: string,
    session?: ClientSession,
  ): Promise<void>;

  // Products
  listProducts(businessId: string, query: ListProductsQuery): Promise<PaginatedProductsResult>;
  findProductById(
    businessId: string,
    productId: string,
    session?: ClientSession,
  ): Promise<ProductRecord | null>;
  findProductBySku(
    businessId: string,
    sku: string,
    excludeProductId?: string,
    session?: ClientSession,
  ): Promise<ProductRecord | null>;
  findProductByBarcode(
    businessId: string,
    barcode: string,
    excludeProductId?: string,
    session?: ClientSession,
  ): Promise<ProductRecord | null>;
  createProduct(
    businessId: string,
    data: CreateProductRecordInput,
    session?: ClientSession,
  ): Promise<ProductRecord>;
  updateProduct(
    businessId: string,
    productId: string,
    data: UpdateProductRecordInput,
    session?: ClientSession,
  ): Promise<ProductRecord | null>;
  setProductStatus(
    businessId: string,
    productId: string,
    status: ProductStatus,
    actorStaffId: string,
    session?: ClientSession,
  ): Promise<ProductRecord | null>;

  // Ledger & Audit
  createOpeningStockMovement(
    businessId: string,
    input: OpeningStockMovementInput,
    session?: ClientSession,
  ): Promise<void>;
  createAuditLog(entry: AuditEntryInput, session?: ClientSession): Promise<void>;
}

const toObjectId = (id: string): Types.ObjectId | null =>
  mongoose.isValidObjectId(id) ? new Types.ObjectId(id) : null;

const mapCategory = (doc: IProductCategory, productCount = 0): CategoryRecord => ({
  id: doc._id.toString(),
  businessId: doc.businessId.toString(),
  name: doc.name,
  normalizedName: doc.normalizedName,
  slug: doc.slug,
  isActive: doc.isActive,
  productCount,
  createdAt: doc.createdAt.toISOString(),
  updatedAt: doc.updatedAt.toISOString(),
});

const mapProduct = (doc: IProduct): ProductRecord => ({
  id: doc._id.toString(),
  businessId: doc.businessId.toString(),
  name: doc.name,
  normalizedName: doc.normalizedName,
  sku: doc.sku,
  ...(doc.barcode ? { barcode: doc.barcode } : {}),
  categoryId: doc.categoryId.toString(),
  category: doc.category,
  ...(doc.description ? { description: doc.description } : {}),
  ...(doc.imageUrl ? { imageUrl: doc.imageUrl } : {}),
  purchasePricePaise: doc.purchasePricePaise,
  sellingPricePaise: doc.sellingPricePaise,
  taxRatePercent: doc.taxRatePercent,
  unit: doc.unit,
  availableStock: doc.availableStock,
  lowStockThreshold: doc.lowStockThreshold,
  status: doc.status,
  createdAt: doc.createdAt.toISOString(),
  updatedAt: doc.updatedAt.toISOString(),
});

const SORT_FIELD_MAP: Record<ProductSortField, string> = {
  name: 'normalizedName',
  stock: 'availableStock',
  price: 'sellingPricePaise',
  createdAt: 'createdAt',
};

export const mongooseProductsRepository: ProductsRepository = {
  async listCategories(businessId, query) {
    const bid = toObjectId(businessId);
    if (!bid) return [];

    const filter: Record<string, unknown> = { businessId: bid };
    if (query.status === 'ACTIVE') filter.isActive = true;
    else if (query.status === 'INACTIVE') filter.isActive = false;

    if (query.search) {
      filter.name = { $regex: escapeRegex(query.search), $options: 'i' };
    }

    const [categories, counts] = await Promise.all([
      ProductCategory.find(filter).sort({ normalizedName: 1 }),
      Product.aggregate<{ _id: Types.ObjectId; count: number }>([
        { $match: { businessId: bid } },
        { $group: { _id: '$categoryId', count: { $sum: 1 } } },
      ]),
    ]);

    const countMap = new Map(counts.map((c) => [c._id.toString(), c.count]));
    return categories.map((doc) => mapCategory(doc, countMap.get(doc._id.toString()) ?? 0));
  },

  async findCategoryById(businessId, categoryId, session) {
    const bid = toObjectId(businessId);
    const cid = toObjectId(categoryId);
    if (!bid || !cid) return null;
    const q = ProductCategory.findOne({ _id: cid, businessId: bid });
    if (session) q.session(session);
    const doc = await q;
    return doc ? mapCategory(doc) : null;
  },

  async findCategoryByNormalizedNameOrSlug(
    businessId,
    normalizedName,
    slug,
    excludeCategoryId,
    session,
  ) {
    const bid = toObjectId(businessId);
    if (!bid) return null;
    const filter: Record<string, unknown> = {
      businessId: bid,
      $or: [{ normalizedName }, { slug }],
    };
    if (excludeCategoryId) {
      const eid = toObjectId(excludeCategoryId);
      if (eid) filter._id = { $ne: eid };
    }
    const q = ProductCategory.findOne(filter);
    if (session) q.session(session);
    const doc = await q;
    return doc ? mapCategory(doc) : null;
  },

  async createCategory(businessId, data, session) {
    const bid = toObjectId(businessId);
    const uid = toObjectId(data.actorStaffId);
    if (!bid) throw new Error('Invalid businessId');
    const [doc] = await ProductCategory.create(
      [
        {
          businessId: bid,
          name: data.name,
          normalizedName: data.normalizedName,
          slug: data.slug,
          isActive: true,
          createdBy: uid,
          updatedBy: uid,
        },
      ],
      session ? { session } : undefined,
    );
    return mapCategory(doc, 0);
  },

  async updateCategory(businessId, categoryId, data, session) {
    const bid = toObjectId(businessId);
    const cid = toObjectId(categoryId);
    const uid = toObjectId(data.actorStaffId);
    if (!bid || !cid) return null;
    const doc = await ProductCategory.findOneAndUpdate(
      { _id: cid, businessId: bid },
      {
        $set: {
          name: data.name,
          normalizedName: data.normalizedName,
          slug: data.slug,
          updatedBy: uid,
        },
      },
      { new: true, runValidators: true, ...(session ? { session } : {}) },
    );
    if (!doc) return null;
    const count = await this.countProductsInCategory(businessId, categoryId, session);
    return mapCategory(doc, count);
  },

  async setCategoryActive(businessId, categoryId, isActive, actorStaffId, session) {
    const bid = toObjectId(businessId);
    const cid = toObjectId(categoryId);
    const uid = toObjectId(actorStaffId);
    if (!bid || !cid) return null;
    const doc = await ProductCategory.findOneAndUpdate(
      { _id: cid, businessId: bid },
      { $set: { isActive, updatedBy: uid } },
      { new: true, ...(session ? { session } : {}) },
    );
    if (!doc) return null;
    const count = await this.countProductsInCategory(businessId, categoryId, session);
    return mapCategory(doc, count);
  },

  async countProductsInCategory(businessId, categoryId, session) {
    const bid = toObjectId(businessId);
    const cid = toObjectId(categoryId);
    if (!bid || !cid) return 0;
    const q = Product.countDocuments({ businessId: bid, categoryId: cid });
    if (session) q.session(session);
    return q;
  },

  async deleteCategory(businessId, categoryId, session) {
    const bid = toObjectId(businessId);
    const cid = toObjectId(categoryId);
    if (!bid || !cid) return false;
    const res = await ProductCategory.deleteOne(
      { _id: cid, businessId: bid },
      session ? { session } : undefined,
    );
    return res.deletedCount > 0;
  },

  async syncProductCategoryName(businessId, categoryId, categoryName, session) {
    const bid = toObjectId(businessId);
    const cid = toObjectId(categoryId);
    if (!bid || !cid) return;
    await Product.updateMany(
      { businessId: bid, categoryId: cid },
      { $set: { category: categoryName } },
      session ? { session } : undefined,
    );
  },

  async listProducts(businessId, query) {
    const bid = toObjectId(businessId);
    if (!bid) {
      return {
        items: [],
        totalItems: 0,
        summary: { total: 0, inStock: 0, lowStock: 0, outOfStock: 0, inactiveCount: 0 },
      };
    }

    const filter: Record<string, unknown> = { businessId: bid };
    if (query.status !== 'ALL') {
      filter.status = query.status;
    }
    if (query.categoryId) {
      const cid = toObjectId(query.categoryId);
      if (cid) filter.categoryId = cid;
    } else if (query.category) {
      filter.category = query.category;
    }

    if (query.stockStatus === 'OUT_OF_STOCK') {
      filter.availableStock = 0;
    } else if (query.stockStatus === 'LOW_STOCK') {
      filter.$expr = {
        $and: [
          { $gt: ['$availableStock', 0] },
          { $lte: ['$availableStock', '$lowStockThreshold'] },
        ],
      };
    } else if (query.stockStatus === 'IN_STOCK') {
      filter.$expr = { $gt: ['$availableStock', '$lowStockThreshold'] };
    }

    if (query.search) {
      const pattern = escapeRegex(query.search);
      filter.$or = [
        { name: { $regex: pattern, $options: 'i' } },
        { sku: { $regex: pattern, $options: 'i' } },
        { barcode: { $regex: pattern, $options: 'i' } },
      ];
    }

    const sortDir = query.sortOrder === 'desc' ? -1 : 1;
    const sortField = SORT_FIELD_MAP[query.sortBy] ?? 'normalizedName';
    const skip = (query.page - 1) * query.limit;

    const [docs, totalItems, summaryRows] = await Promise.all([
      Product.find(filter)
        .sort({ [sortField]: sortDir, _id: 1 })
        .skip(skip)
        .limit(query.limit),
      Product.countDocuments(filter),
      Product.aggregate<{
        total: number;
        inStock: number;
        lowStock: number;
        outOfStock: number;
        inactiveCount: number;
      }>([
        { $match: { businessId: bid } },
        {
          $group: {
            _id: null,
            total: { $sum: { $cond: [{ $eq: ['$status', 'ACTIVE'] }, 1, 0] } },
            inactiveCount: { $sum: { $cond: [{ $eq: ['$status', 'INACTIVE'] }, 1, 0] } },
            outOfStock: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ['$status', 'ACTIVE'] }, { $lte: ['$availableStock', 0] }] },
                  1,
                  0,
                ],
              },
            },
            lowStock: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ['$status', 'ACTIVE'] },
                      { $gt: ['$availableStock', 0] },
                      { $lte: ['$availableStock', '$lowStockThreshold'] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            inStock: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ['$status', 'ACTIVE'] },
                      { $gt: ['$availableStock', '$lowStockThreshold'] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),
    ]);

    const rawSummary = summaryRows[0];
    return {
      items: docs.map(mapProduct),
      totalItems,
      summary: rawSummary
        ? {
            total: rawSummary.total,
            inStock: rawSummary.inStock,
            lowStock: rawSummary.lowStock,
            outOfStock: rawSummary.outOfStock,
            inactiveCount: rawSummary.inactiveCount,
          }
        : { total: 0, inStock: 0, lowStock: 0, outOfStock: 0, inactiveCount: 0 },
    };
  },

  async findProductById(businessId, productId, session) {
    const bid = toObjectId(businessId);
    const pid = toObjectId(productId);
    if (!bid || !pid) return null;
    const q = Product.findOne({ _id: pid, businessId: bid });
    if (session) q.session(session);
    const doc = await q;
    return doc ? mapProduct(doc) : null;
  },

  async findProductBySku(businessId, sku, excludeProductId, session) {
    const bid = toObjectId(businessId);
    if (!bid) return null;
    const filter: Record<string, unknown> = { businessId: bid, sku };
    if (excludeProductId) {
      const eid = toObjectId(excludeProductId);
      if (eid) filter._id = { $ne: eid };
    }
    const q = Product.findOne(filter);
    if (session) q.session(session);
    const doc = await q;
    return doc ? mapProduct(doc) : null;
  },

  async findProductByBarcode(businessId, barcode, excludeProductId, session) {
    const bid = toObjectId(businessId);
    if (!bid) return null;
    const filter: Record<string, unknown> = { businessId: bid, barcode };
    if (excludeProductId) {
      const eid = toObjectId(excludeProductId);
      if (eid) filter._id = { $ne: eid };
    }
    const q = Product.findOne(filter);
    if (session) q.session(session);
    const doc = await q;
    return doc ? mapProduct(doc) : null;
  },

  async createProduct(businessId, data, session) {
    const bid = toObjectId(businessId);
    const cid = toObjectId(data.categoryId);
    const uid = toObjectId(data.actorStaffId);
    if (!bid || !cid) throw new Error('Invalid businessId or categoryId');

    const [doc] = await Product.create(
      [
        {
          businessId: bid,
          name: data.name,
          normalizedName: data.normalizedName,
          sku: data.sku,
          ...(data.barcode ? { barcode: data.barcode } : {}),
          categoryId: cid,
          category: data.category,
          ...(data.description ? { description: data.description } : {}),
          ...(data.imageUrl ? { imageUrl: data.imageUrl } : {}),
          purchasePricePaise: data.purchasePricePaise,
          sellingPricePaise: data.sellingPricePaise,
          taxRatePercent: data.taxRatePercent,
          unit: data.unit,
          availableStock: data.openingStock,
          lowStockThreshold: data.lowStockThreshold,
          status: 'ACTIVE',
          createdBy: uid,
          updatedBy: uid,
        },
      ],
      session ? { session } : undefined,
    );
    return mapProduct(doc);
  },

  async updateProduct(businessId, productId, data, session) {
    const bid = toObjectId(businessId);
    const pid = toObjectId(productId);
    const cid = toObjectId(data.categoryId);
    const uid = toObjectId(data.actorStaffId);
    if (!bid || !pid || !cid) return null;

    // Never touch `availableStock` during normal product edits.
    const setFields: Record<string, unknown> = {
      name: data.name,
      normalizedName: data.normalizedName,
      sku: data.sku,
      categoryId: cid,
      category: data.category,
      purchasePricePaise: data.purchasePricePaise,
      sellingPricePaise: data.sellingPricePaise,
      taxRatePercent: data.taxRatePercent,
      unit: data.unit,
      lowStockThreshold: data.lowStockThreshold,
      updatedBy: uid,
    };
    const unsetFields: Record<string, 1> = {};

    if (data.barcode) setFields.barcode = data.barcode;
    else unsetFields.barcode = 1;

    if (data.description) setFields.description = data.description;
    else unsetFields.description = 1;

    if (data.imageUrl) setFields.imageUrl = data.imageUrl;
    else unsetFields.imageUrl = 1;

    const update: Record<string, unknown> = { $set: setFields };
    if (Object.keys(unsetFields).length > 0) {
      update.$unset = unsetFields;
    }

    const doc = await Product.findOneAndUpdate({ _id: pid, businessId: bid }, update, {
      new: true,
      runValidators: true,
      ...(session ? { session } : {}),
    });
    return doc ? mapProduct(doc) : null;
  },

  async setProductStatus(businessId, productId, status, actorStaffId, session) {
    const bid = toObjectId(businessId);
    const pid = toObjectId(productId);
    const uid = toObjectId(actorStaffId);
    if (!bid || !pid) return null;
    const doc = await Product.findOneAndUpdate(
      { _id: pid, businessId: bid },
      { $set: { status, updatedBy: uid } },
      { new: true, ...(session ? { session } : {}) },
    );
    return doc ? mapProduct(doc) : null;
  },

  async createOpeningStockMovement(businessId, input, session) {
    const bid = toObjectId(businessId);
    const pid = toObjectId(input.productId);
    const uid = toObjectId(input.actorStaffId);
    if (!bid || !pid || !uid) throw new Error('Invalid identifiers for opening stock movement');
    await StockMovement.create(
      [
        {
          businessId: bid,
          productId: pid,
          movementType: 'OPENING_STOCK',
          quantityDelta: input.quantity,
          resultingQuantity: input.quantity,
          sourceType: 'Product',
          sourceId: pid,
          actorStaffId: uid,
          reference: input.reference,
          reason: input.reason,
          occurredAt: new Date(),
        },
      ],
      session ? { session } : undefined,
    );
  },

  async createAuditLog(entry, session) {
    const bid = toObjectId(entry.businessId);
    if (!bid) return;
    await AuditLog.create(
      [
        {
          businessId: bid,
          staffUserId: entry.staffUserId ? toObjectId(entry.staffUserId) : null,
          category: entry.category,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId ?? null,
          details: entry.details,
          metadata: sanitizeAuditMetadata(entry.metadata),
          ipAddress: entry.ipAddress ?? '',
        },
      ],
      session ? { session } : undefined,
    );
  },
};
