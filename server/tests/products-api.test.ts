import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { Types, type ClientSession } from 'mongoose';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { ROLE_DEFAULT_PERMISSIONS } from '../src/modules/auth/auth.constants';
import { Product, ProductCategory } from '../src/models';
import type {
  CategoryRecord,
  OpeningStockMovementInput,
  ProductRecord,
  ProductsRepository,
} from '../src/modules/products';
import type { AuditEntryInput } from '../src/services/audit.service';
import { hashPassword } from '../src/utils/password';
import { InMemoryAuthRepository } from './helpers/inMemoryAuthRepo';

const ORIGIN = 'http://localhost:5173';
env.JWT_ACCESS_SECRET = 'products-integration-test-secret-32-chars-min!!';

class InMemoryProductsRepository implements ProductsRepository {
  public categories = new Map<string, CategoryRecord>();
  public products = new Map<string, ProductRecord>();
  public stockMovements: Array<{ businessId: string } & OpeningStockMovementInput> = [];
  public auditLogs: AuditEntryInput[] = [];

  async listCategories(businessId: string, query: { status: string; search?: string }) {
    const counts = new Map<string, number>();
    for (const p of this.products.values()) {
      if (p.businessId !== businessId) continue;
      counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
    }

    return Array.from(this.categories.values())
      .filter((c) => c.businessId === businessId)
      .filter((c) => {
        if (query.status === 'ACTIVE') return c.isActive;
        if (query.status === 'INACTIVE') return !c.isActive;
        return true;
      })
      .filter((c) =>
        query.search ? c.name.toLowerCase().includes(query.search.toLowerCase()) : true,
      )
      .sort((a, b) => a.normalizedName.localeCompare(b.normalizedName))
      .map((c) => ({ ...c, productCount: counts.get(c.id) ?? 0 }));
  }

  async findCategoryById(businessId: string, categoryId: string) {
    const rec = this.categories.get(categoryId);
    if (!rec || rec.businessId !== businessId) return null;
    return { ...rec };
  }

  async findCategoryByNormalizedNameOrSlug(
    businessId: string,
    normalizedName: string,
    slug: string,
    excludeCategoryId?: string,
  ) {
    for (const c of this.categories.values()) {
      if (c.businessId !== businessId) continue;
      if (excludeCategoryId && c.id === excludeCategoryId) continue;
      if (c.normalizedName === normalizedName || c.slug === slug) return { ...c };
    }
    return null;
  }

  async createCategory(
    businessId: string,
    data: { name: string; normalizedName: string; slug: string },
  ) {
    const now = new Date().toISOString();
    const rec: CategoryRecord = {
      id: new Types.ObjectId().toString(),
      businessId,
      name: data.name,
      normalizedName: data.normalizedName,
      slug: data.slug,
      isActive: true,
      productCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.categories.set(rec.id, rec);
    return { ...rec };
  }

  async updateCategory(
    businessId: string,
    categoryId: string,
    data: { name: string; normalizedName: string; slug: string },
  ) {
    const cur = this.categories.get(categoryId);
    if (!cur || cur.businessId !== businessId) return null;
    const next: CategoryRecord = {
      ...cur,
      name: data.name,
      normalizedName: data.normalizedName,
      slug: data.slug,
      updatedAt: new Date().toISOString(),
    };
    this.categories.set(categoryId, next);
    const productCount = await this.countProductsInCategory(businessId, categoryId);
    return { ...next, productCount };
  }

  async setCategoryActive(businessId: string, categoryId: string, isActive: boolean) {
    const cur = this.categories.get(categoryId);
    if (!cur || cur.businessId !== businessId) return null;
    const next: CategoryRecord = { ...cur, isActive, updatedAt: new Date().toISOString() };
    this.categories.set(categoryId, next);
    const productCount = await this.countProductsInCategory(businessId, categoryId);
    return { ...next, productCount };
  }

  async countProductsInCategory(businessId: string, categoryId: string) {
    let count = 0;
    for (const p of this.products.values()) {
      if (p.businessId === businessId && p.categoryId === categoryId) count += 1;
    }
    return count;
  }

  async deleteCategory(businessId: string, categoryId: string) {
    const cur = this.categories.get(categoryId);
    if (!cur || cur.businessId !== businessId) return false;
    return this.categories.delete(categoryId);
  }

  async syncProductCategoryName(businessId: string, categoryId: string, categoryName: string) {
    for (const [id, p] of this.products.entries()) {
      if (p.businessId === businessId && p.categoryId === categoryId) {
        this.products.set(id, { ...p, category: categoryName });
      }
    }
  }

  async listProducts(
    businessId: string,
    query: {
      page: number;
      limit: number;
      search?: string;
      categoryId?: string;
      category?: string;
      stockStatus?: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
      status: 'ACTIVE' | 'INACTIVE' | 'ALL';
      sortBy: 'name' | 'stock' | 'price' | 'createdAt';
      sortOrder: 'asc' | 'desc';
    },
  ) {
    const bizProducts = Array.from(this.products.values()).filter(
      (p) => p.businessId === businessId,
    );

    const summary = {
      total: 0,
      inStock: 0,
      lowStock: 0,
      outOfStock: 0,
      inactiveCount: 0,
    };
    for (const p of bizProducts) {
      if (p.status !== 'ACTIVE') {
        summary.inactiveCount += 1;
        continue;
      }
      summary.total += 1;
      if (p.availableStock <= 0) summary.outOfStock += 1;
      else if (p.availableStock <= p.lowStockThreshold) summary.lowStock += 1;
      else summary.inStock += 1;
    }

    const q = query.search?.toLowerCase();
    const filtered = bizProducts
      .filter((p) => (query.status === 'ALL' ? true : p.status === query.status))
      .filter((p) => (query.categoryId ? p.categoryId === query.categoryId : true))
      .filter((p) => (!query.categoryId && query.category ? p.category === query.category : true))
      .filter((p) => {
        if (query.stockStatus === 'OUT_OF_STOCK') return p.availableStock === 0;
        if (query.stockStatus === 'LOW_STOCK') {
          return p.availableStock > 0 && p.availableStock <= p.lowStockThreshold;
        }
        if (query.stockStatus === 'IN_STOCK') return p.availableStock > p.lowStockThreshold;
        return true;
      })
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode?.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        const dir = query.sortOrder === 'desc' ? -1 : 1;
        if (query.sortBy === 'name') return a.normalizedName.localeCompare(b.normalizedName) * dir;
        if (query.sortBy === 'stock') return (a.availableStock - b.availableStock) * dir;
        if (query.sortBy === 'price') return (a.sellingPricePaise - b.sellingPricePaise) * dir;
        return a.createdAt.localeCompare(b.createdAt) * dir;
      });

    const start = (query.page - 1) * query.limit;
    return {
      items: filtered.slice(start, start + query.limit).map((p) => ({ ...p })),
      totalItems: filtered.length,
      summary,
    };
  }

  async findProductById(businessId: string, productId: string) {
    const rec = this.products.get(productId);
    if (!rec || rec.businessId !== businessId) return null;
    return { ...rec };
  }

  async findProductBySku(businessId: string, sku: string, excludeProductId?: string) {
    for (const p of this.products.values()) {
      if (p.businessId !== businessId) continue;
      if (excludeProductId && p.id === excludeProductId) continue;
      if (p.sku === sku) return { ...p };
    }
    return null;
  }

  async findProductByBarcode(businessId: string, barcode: string, excludeProductId?: string) {
    for (const p of this.products.values()) {
      if (p.businessId !== businessId) continue;
      if (excludeProductId && p.id === excludeProductId) continue;
      if (p.barcode === barcode) return { ...p };
    }
    return null;
  }

  async createProduct(
    businessId: string,
    data: {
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
    },
  ) {
    const now = new Date().toISOString();
    const rec: ProductRecord = {
      id: new Types.ObjectId().toString(),
      businessId,
      name: data.name,
      normalizedName: data.normalizedName,
      sku: data.sku,
      ...(data.barcode ? { barcode: data.barcode } : {}),
      categoryId: data.categoryId,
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
      createdAt: now,
      updatedAt: now,
    };
    this.products.set(rec.id, rec);
    return { ...rec };
  }

  async updateProduct(
    businessId: string,
    productId: string,
    data: {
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
    },
  ) {
    const cur = this.products.get(productId);
    if (!cur || cur.businessId !== businessId) return null;
    const next: ProductRecord = {
      ...cur,
      name: data.name,
      normalizedName: data.normalizedName,
      sku: data.sku,
      barcode: data.barcode,
      categoryId: data.categoryId,
      category: data.category,
      description: data.description,
      imageUrl: data.imageUrl,
      purchasePricePaise: data.purchasePricePaise,
      sellingPricePaise: data.sellingPricePaise,
      taxRatePercent: data.taxRatePercent,
      unit: data.unit,
      lowStockThreshold: data.lowStockThreshold,
      updatedAt: new Date().toISOString(),
    };
    this.products.set(productId, next);
    return { ...next };
  }

  async setProductStatus(businessId: string, productId: string, status: 'ACTIVE' | 'INACTIVE') {
    const cur = this.products.get(productId);
    if (!cur || cur.businessId !== businessId) return null;
    const next: ProductRecord = { ...cur, status, updatedAt: new Date().toISOString() };
    this.products.set(productId, next);
    return { ...next };
  }

  async createOpeningStockMovement(businessId: string, input: OpeningStockMovementInput) {
    this.stockMovements.push({ businessId, ...input });
  }

  async createAuditLog(entry: AuditEntryInput) {
    this.auditLogs.push(entry);
  }
}

const parseCookies = (setCookieHeader: string[]): Record<string, string> => {
  const map: Record<string, string> = {};
  for (const raw of setCookieHeader) {
    const [pair] = raw.split(';');
    const eqIdx = pair.indexOf('=');
    if (eqIdx > 0) map[pair.slice(0, eqIdx).trim()] = pair.slice(eqIdx + 1).trim();
  }
  return map;
};

describe('Products & Product Categories APIs (Integration — isolated in-memory repos)', () => {
  let authRepo: InMemoryAuthRepository;
  let productsRepo: InMemoryProductsRepository;
  let server: http.Server;
  let baseUrl: string;

  let ownerPassHash: string;
  let billingPassHash: string;
  let inventoryPassHash: string;

  let ownerTokenA: string;
  let billingTokenA: string;
  let inventoryTokenA: string;
  let ownerTokenB: string;
  let bizBId: string;

  const login = async (identifier: string, password: string): Promise<string> => {
    const csrfRes = await fetch(`${baseUrl}/api/v1/auth/csrf`);
    const csrfJson = (await csrfRes.json()) as { data: { csrfToken: string } };
    const cookies = parseCookies(csrfRes.headers.getSetCookie());
    const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: Object.entries(cookies)
          .map(([k, v]) => `${k}=${v}`)
          .join('; '),
        'X-CSRF-Token': csrfJson.data.csrfToken,
      },
      body: JSON.stringify({ identifier, password }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { data: { accessToken: string } };
    return body.data.accessToken;
  };

  const api = async (
    method: string,
    path: string,
    token: string,
    body?: Record<string, unknown>,
  ) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Origin: ORIGIN,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json()) as {
      success: boolean;
      data?: Record<string, unknown>;
      error?: { code: string; message: string; details?: unknown };
    };
    return { status: res.status, json };
  };

  before(async () => {
    ownerPassHash = await hashPassword('OwnerPass123');
    billingPassHash = await hashPassword('BillingPass123');
    inventoryPassHash = await hashPassword('InventoryPass123');
  });

  beforeEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    authRepo = new InMemoryAuthRepository();
    productsRepo = new InMemoryProductsRepository();

    const bizA = authRepo.seedBusiness({
      name: 'Sri Balaji Mart',
      code: 'SBM01',
      status: 'ACTIVE',
    });
    const bizB = authRepo.seedBusiness({ name: 'Ganesh Mart', code: 'GWM01', status: 'ACTIVE' });
    bizBId = bizB.id;

    const ownerRoleA = authRepo.seedRole({
      businessId: bizA.id,
      key: 'OWNER',
      name: 'Owner',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.OWNER,
    });
    const billingRoleA = authRepo.seedRole({
      businessId: bizA.id,
      key: 'BILLING',
      name: 'Billing Staff',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.BILLING,
    });
    const invRoleA = authRepo.seedRole({
      businessId: bizA.id,
      key: 'INVENTORY',
      name: 'Inventory Staff',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.INVENTORY,
    });
    const ownerRoleB = authRepo.seedRole({
      businessId: bizB.id,
      key: 'OWNER',
      name: 'Owner',
      defaultPermissions: ROLE_DEFAULT_PERMISSIONS.OWNER,
    });

    authRepo.seedUser({
      businessId: bizA.id,
      fullName: 'Rajesh Owner',
      username: 'rajesh.owner',
      email: 'owner.a@example.com',
      phone: '9876543210',
      passwordHash: ownerPassHash,
      roleId: ownerRoleA.id,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });
    authRepo.seedUser({
      businessId: bizA.id,
      fullName: 'Suresh Billing',
      username: 'suresh.bill',
      email: 'billing.a@example.com',
      phone: '9876543211',
      passwordHash: billingPassHash,
      roleId: billingRoleA.id,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });
    authRepo.seedUser({
      businessId: bizA.id,
      fullName: 'Meena Inventory',
      username: 'meena.inv',
      email: 'inv.a@example.com',
      phone: '9876543212',
      passwordHash: inventoryPassHash,
      roleId: invRoleA.id,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });
    authRepo.seedUser({
      businessId: bizB.id,
      fullName: 'Ganesh Owner',
      username: 'ganesh.owner',
      email: 'owner.b@example.com',
      phone: '9876543299',
      passwordHash: ownerPassHash,
      roleId: ownerRoleB.id,
      grantedPermissions: [],
      revokedPermissions: [],
      status: 'ACTIVE',
    });

    const app = createApp({
      auth: { repo: authRepo, allowedOriginsProvider: () => [ORIGIN] },
      products: {
        repo: productsRepo,
        authRepo,
        allowedOriginsProvider: () => [ORIGIN],
        transactionRunner: async (fn) => fn({} as ClientSession),
      },
    });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;

    ownerTokenA = await login('owner.a@example.com', 'OwnerPass123');
    billingTokenA = await login('billing.a@example.com', 'BillingPass123');
    inventoryTokenA = await login('inv.a@example.com', 'InventoryPass123');
    ownerTokenB = await login('owner.b@example.com', 'OwnerPass123');
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('defines unique tenant-scoped indexes on ProductCategory and Product schemas', () => {
    const catIndexes = ProductCategory.schema.indexes();
    assert.equal(
      catIndexes.some(([f, o]) => f.businessId === 1 && f.normalizedName === 1 && o?.unique),
      true,
    );
    assert.equal(
      catIndexes.some(([f, o]) => f.businessId === 1 && f.slug === 1 && o?.unique),
      true,
    );

    const prodIndexes = Product.schema.indexes();
    assert.equal(
      prodIndexes.some(([f, o]) => f.businessId === 1 && f.sku === 1 && o?.unique),
      true,
    );
    assert.equal(
      prodIndexes.some(
        ([f, o]) =>
          f.businessId === 1 &&
          f.barcode === 1 &&
          o?.unique &&
          JSON.stringify(o.partialFilterExpression) ===
            JSON.stringify({ barcode: { $type: 'string' } }),
      ),
      true,
    );
  });

  it('handles category CRUD, duplicate normalized names, rename sync, cross-tenant isolation, and safe deletion', async () => {
    // Create category
    const created = await api('POST', '/api/v1/categories', inventoryTokenA, {
      name: '  Edible   Oils ',
    });
    assert.equal(created.status, 201);
    const catId = String(created.json.data?.id);
    assert.equal(created.json.data?.name, 'Edible Oils');

    // Duplicate normalized name rejected
    const dup = await api('POST', '/api/v1/categories', ownerTokenA, { name: 'edible oils' });
    assert.equal(dup.status, 409);
    assert.equal(dup.json.error?.code, 'DUPLICATE_CATEGORY');

    // Same name in another business allowed (tenant isolation)
    const bizBCat = await api('POST', '/api/v1/categories', ownerTokenB, { name: 'Edible Oils' });
    assert.equal(bizBCat.status, 201);

    // Cross-business update/delete rejected with 404
    const crossUpdate = await api('PATCH', `/api/v1/categories/${catId}`, ownerTokenB, {
      name: 'Hijacked',
    });
    assert.equal(crossUpdate.status, 404);
    const crossDelete = await api('DELETE', `/api/v1/categories/${catId}`, ownerTokenB);
    assert.equal(crossDelete.status, 404);

    // Invalid input rejected
    const bad = await api('POST', '/api/v1/categories', ownerTokenA, { name: 'A' });
    assert.equal(bad.status, 400);

    // Create product in category -> rename syncs Product.category & delete blocked with 409
    const prod = await api('POST', '/api/v1/products', ownerTokenA, {
      name: 'Sunflower Oil 1L',
      sku: 'oil-sf01',
      categoryId: catId,
      purchasePricePaise: 12000,
      sellingPricePaise: 14500,
      taxRatePercent: 5,
      unit: 'Pouch',
      openingStock: 10,
      lowStockThreshold: 4,
    });
    assert.equal(prod.status, 201);
    const prodId = String(prod.json.data?.id);

    const renamed = await api('PATCH', `/api/v1/categories/${catId}`, ownerTokenA, {
      name: 'Cooking Oils',
    });
    assert.equal(renamed.status, 200);
    const reloadedProd = await api('GET', `/api/v1/products/${prodId}`, ownerTokenA);
    assert.equal(reloadedProd.json.data?.category, 'Cooking Oils');

    // Archive product -> category STILL cannot be deleted while referenced by any product
    await api('PATCH', `/api/v1/products/${prodId}/status`, ownerTokenA, { status: 'INACTIVE' });
    const blockedDel = await api('DELETE', `/api/v1/categories/${catId}`, ownerTokenA);
    assert.equal(blockedDel.status, 409);
    assert.equal(blockedDel.json.error?.code, 'CATEGORY_IN_USE');

    // Empty category deletes cleanly
    const emptyCat = await api('POST', '/api/v1/categories', ownerTokenA, { name: 'Seasonal' });
    const emptyDel = await api(
      'DELETE',
      `/api/v1/categories/${String(emptyCat.json.data?.id)}`,
      ownerTokenA,
    );
    assert.equal(emptyDel.status, 200);

    // Deactivate category blocks creating new products inside it
    await api('PATCH', `/api/v1/categories/${catId}/status`, ownerTokenA, { isActive: false });
    const prodInInactive = await api('POST', '/api/v1/products', ownerTokenA, {
      name: 'Palm Oil 1L',
      sku: 'OIL-PM01',
      categoryId: catId,
      purchasePricePaise: 9000,
      sellingPricePaise: 10500,
      taxRatePercent: 5,
      unit: 'Pouch',
      openingStock: 0,
      lowStockThreshold: 2,
    });
    assert.equal(prodInInactive.status, 400);
    assert.equal(prodInInactive.json.error?.code, 'CATEGORY_INACTIVE');
  });

  it('handles product CRUD, opening stock movement, SKU/barcode uniqueness, stock edit protection, search/filter/pagination, RBAC, and tenant isolation', async () => {
    const catA = await api('POST', '/api/v1/categories', ownerTokenA, { name: 'Rice & Grains' });
    const catAId = String(catA.json.data?.id);
    const catB = await api('POST', '/api/v1/categories', ownerTokenB, { name: 'Rice & Grains' });
    const catBId = String(catB.json.data?.id);

    // Cannot assign Business B's category inside Business A (and client businessId ignored)
    const crossCat = await api('POST', '/api/v1/products', ownerTokenA, {
      businessId: bizBId,
      name: 'Cross Tenant Rice',
      sku: 'RICE-X1',
      categoryId: catBId,
      purchasePricePaise: 10000,
      sellingPricePaise: 12000,
      taxRatePercent: 5,
      unit: 'Bag',
      openingStock: 5,
      lowStockThreshold: 2,
    });
    assert.equal(crossCat.status, 404);

    // Create products (openingStock > 0 writes OPENING_STOCK movement; 0 does NOT)
    const p1 = await api('POST', '/api/v1/products', ownerTokenA, {
      businessId: bizBId, // Ignored — scoped to auth business A!
      name: 'Basmati Rice 25 kg',
      sku: 'rice-ba25',
      barcode: '890000000001',
      categoryId: catAId,
      purchasePricePaise: 240000,
      sellingPricePaise: 275000,
      taxRatePercent: 5,
      unit: 'Bag',
      openingStock: 12,
      lowStockThreshold: 5,
    });
    assert.equal(p1.status, 201);
    const p1Id = String(p1.json.data?.id);
    assert.equal(p1.json.data?.sku, 'RICE-BA25');
    assert.equal(p1.json.data?.availableStock, 12);
    assert.equal(productsRepo.stockMovements.length, 1);
    assert.equal(productsRepo.stockMovements[0]?.quantity, 12);

    const p2 = await api('POST', '/api/v1/products', ownerTokenA, {
      name: 'Sona Masoori 25 kg',
      sku: 'RICE-SM25',
      barcode: '   ', // Normalized to undefined -> no empty-string collision
      categoryId: catAId,
      purchasePricePaise: 130000,
      sellingPricePaise: 148000,
      taxRatePercent: 5,
      unit: 'Bag',
      openingStock: 3, // Low stock (<= 5)
      lowStockThreshold: 5,
    });
    assert.equal(p2.status, 201);
    assert.equal(p2.json.data?.barcode, undefined);

    const p3 = await api('POST', '/api/v1/products', ownerTokenA, {
      name: 'Toor Dal 1 kg',
      sku: 'DAL-TD01',
      barcode: '', // Also normalized to undefined -> no collision with p2!
      categoryId: catAId,
      purchasePricePaise: 13000,
      sellingPricePaise: 15800,
      taxRatePercent: 0,
      unit: 'Pack',
      openingStock: 0, // Out of stock, no zero-delta StockMovement created
      lowStockThreshold: 5,
    });
    assert.equal(p3.status, 201);
    // p1 (12) + p2 (3) create OPENING_STOCK movements; p3 (0) creates none.
    assert.equal(productsRepo.stockMovements.length, 2);
    assert.deepEqual(
      productsRepo.stockMovements.map((m) => m.quantity),
      [12, 3],
    );

    // Duplicate SKU & barcode rejected
    const dupSku = await api('POST', '/api/v1/products', ownerTokenA, {
      name: 'Dup SKU',
      sku: 'RICE-BA25',
      categoryId: catAId,
      purchasePricePaise: 1000,
      sellingPricePaise: 1200,
      taxRatePercent: 5,
      unit: 'Bag',
      openingStock: 0,
      lowStockThreshold: 1,
    });
    assert.equal(dupSku.status, 409);
    assert.equal(dupSku.json.error?.code, 'DUPLICATE_SKU');

    const dupBarcode = await api('POST', '/api/v1/products', ownerTokenA, {
      name: 'Dup Barcode',
      sku: 'UNIQUE-1',
      barcode: '890000000001',
      categoryId: catAId,
      purchasePricePaise: 1000,
      sellingPricePaise: 1200,
      taxRatePercent: 5,
      unit: 'Bag',
      openingStock: 0,
      lowStockThreshold: 1,
    });
    assert.equal(dupBarcode.status, 409);
    assert.equal(dupBarcode.json.error?.code, 'DUPLICATE_BARCODE');

    // Validation: selling < purchase, negative/float price rejected
    const badPrice = await api('POST', '/api/v1/products', ownerTokenA, {
      name: 'Bad Price',
      sku: 'BAD-1',
      categoryId: catAId,
      purchasePricePaise: 2000,
      sellingPricePaise: 1500,
      taxRatePercent: 5,
      unit: 'Pack',
      openingStock: 0,
      lowStockThreshold: 1,
    });
    assert.equal(badPrice.status, 400);

    const floatPrice = await api('POST', '/api/v1/products', ownerTokenA, {
      name: 'Float Price',
      sku: 'FLT-1',
      categoryId: catAId,
      purchasePricePaise: 100.5,
      sellingPricePaise: 200,
      taxRatePercent: 5,
      unit: 'Pack',
      openingStock: 0,
      lowStockThreshold: 1,
    });
    assert.equal(floatPrice.status, 400);

    // Direct availableStock update via PATCH MUST be rejected
    const stockHack = await api('PATCH', `/api/v1/products/${p1Id}`, ownerTokenA, {
      name: 'Basmati Rice 25 kg',
      sku: 'RICE-BA25',
      categoryId: catAId,
      purchasePricePaise: 240000,
      sellingPricePaise: 275000,
      taxRatePercent: 5,
      unit: 'Bag',
      lowStockThreshold: 5,
      availableStock: 999,
    });
    assert.equal(stockHack.status, 400);
    assert.equal(stockHack.json.error?.code, 'STOCK_EDIT_NOT_ALLOWED');

    // Direct availableStock on create rejected
    const createHack = await api('POST', '/api/v1/products', ownerTokenA, {
      name: 'Hack',
      sku: 'HACK-1',
      categoryId: catAId,
      purchasePricePaise: 1000,
      sellingPricePaise: 1200,
      taxRatePercent: 5,
      unit: 'Bag',
      availableStock: 50,
      lowStockThreshold: 1,
    });
    assert.equal(createHack.status, 400);
    assert.equal(createHack.json.error?.code, 'USE_OPENING_STOCK');

    // Search, stockStatus filter, summary counts, and pagination
    const listAll = await api(
      'GET',
      '/api/v1/products?page=1&limit=2&sortBy=price&sortOrder=desc',
      ownerTokenA,
    );
    assert.equal(listAll.status, 200);
    const items = listAll.json.data?.items as Array<{ sku: string }>;
    const pagination = listAll.json.data?.pagination as { totalItems: number; totalPages: number };
    const summary = listAll.json.data?.summary as {
      total: number;
      inStock: number;
      lowStock: number;
      outOfStock: number;
    };
    assert.equal(items.length, 2);
    assert.equal(items[0].sku, 'RICE-BA25');
    assert.equal(pagination.totalItems, 3);
    assert.equal(pagination.totalPages, 2);
    assert.deepEqual(summary, {
      total: 3,
      inStock: 1,
      lowStock: 1,
      outOfStock: 1,
      inactiveCount: 0,
    });

    const lowOnly = await api('GET', '/api/v1/products?stockStatus=LOW_STOCK', ownerTokenA);
    assert.equal((lowOnly.json.data?.items as Array<{ sku: string }>).length, 1);
    assert.equal((lowOnly.json.data?.items as Array<{ sku: string }>)[0].sku, 'RICE-SM25');

    const byBarcode = await api('GET', '/api/v1/products?search=890000000001', ownerTokenA);
    assert.equal((byBarcode.json.data?.items as Array<{ sku: string }>)[0].sku, 'RICE-BA25');

    // Cross-business GET / PATCH returns 404
    const crossGet = await api('GET', `/api/v1/products/${p1Id}`, ownerTokenB);
    assert.equal(crossGet.status, 404);
    const crossPatch = await api('PATCH', `/api/v1/products/${p1Id}/status`, ownerTokenB, {
      status: 'INACTIVE',
    });
    assert.equal(crossPatch.status, 404);

    // RBAC: BILLING can read products & categories (for POS) but CANNOT create/edit/archive
    const billingRead = await api('GET', '/api/v1/products', billingTokenA);
    assert.equal(billingRead.status, 200);
    const billingCatRead = await api('GET', '/api/v1/categories', billingTokenA);
    assert.equal(billingCatRead.status, 200);
    const billingCreate = await api('POST', '/api/v1/products', billingTokenA, {
      name: 'Denied',
      sku: 'DENY-1',
      categoryId: catAId,
      purchasePricePaise: 1000,
      sellingPricePaise: 1200,
      taxRatePercent: 5,
      unit: 'Bag',
      openingStock: 0,
      lowStockThreshold: 1,
    });
    assert.equal(billingCreate.status, 403);
    const billingCatCreate = await api('POST', '/api/v1/categories', billingTokenA, {
      name: 'Denied Cat',
    });
    assert.equal(billingCatCreate.status, 403);
  });
});
