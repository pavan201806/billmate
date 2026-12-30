import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import {
  buildDailyStockRegisterCsv,
  computeDailyStockRegister,
  type DailyStockRegisterRepository,
  type RegisterMovementRecord,
  type RegisterProductRecord,
} from '../src/modules/reports/dailyStockRegister';
import { signAccessToken } from '../src/utils/jwt';
import { InMemoryAuthRepository } from './helpers/inMemoryAuthRepo';

env.JWT_ACCESS_SECRET = 'daily-register-test-secret-32-chars-minimum!!';

const BIZ_A = '507f1f77bcf86cd799439011';
const BIZ_B = '507f1f77bcf86cd799439012';
const STAFF_OWNER = '507f1f77bcf86cd799439021';
const STAFF_SALES = '507f1f77bcf86cd799439022';
const STAFF_NO_ACCESS = '507f1f77bcf86cd799439023';
const PROD_1 = '507f1f77bcf86cd799440001';
const PROD_2 = '507f1f77bcf86cd799440002';
const PROD_3 = '507f1f77bcf86cd799440003';

const makeBearer = (userId: string, businessId: string, role: string, sessionId: string) =>
  `Bearer ${signAccessToken({
    sub: userId,
    bid: businessId,
    sid: sessionId,
    role: role as never,
  })}`;

describe('Daily Stock & Sales Register calculation engine', () => {
  it('computes previous closing, stock received, net sales, audit adj., IST boundaries, and reconciliation accurately', () => {
    const products: RegisterProductRecord[] = [
      {
        id: PROD_1,
        name: 'SS 4LTR',
        sku: 'SS-4L',
        category: 'Oils',
        unit: '4LTR',
        availableStock: 25,
        lowStockThreshold: 5,
        status: 'ACTIVE',
      },
      {
        id: PROD_2,
        name: '5LTR',
        sku: 'OIL-5L',
        category: 'Oils',
        unit: '5LTR',
        availableStock: 0,
        lowStockThreshold: 2,
        status: 'ACTIVE',
      },
      {
        id: PROD_3,
        name: 'FD 15KG',
        sku: 'FD-15KG',
        category: 'Ghee',
        unit: '15KG',
        availableStock: 47,
        lowStockThreshold: 50,
        status: 'ACTIVE',
      },
    ];

    const movements: RegisterMovementRecord[] = [
      // Prior day closing for SS 4LTR: 21 (OPENING 30, SALE -9)
      {
        id: 'm1',
        productId: PROD_1,
        movementType: 'OPENING_STOCK',
        quantityDelta: 30,
        resultingQuantity: 30,
        sourceType: 'Product',
        sourceId: PROD_1,
        actorStaffId: STAFF_OWNER,
        reference: 'INIT',
        reason: null,
        occurredAt: new Date('2026-12-28T10:00:00.000+05:30'),
      },
      {
        id: 'm2',
        productId: PROD_1,
        movementType: 'SALE_OUT',
        quantityDelta: -9,
        resultingQuantity: 21,
        sourceType: 'Invoice',
        sourceId: 'inv0',
        actorStaffId: STAFF_OWNER,
        reference: 'INV-0001',
        reason: null,
        occurredAt: new Date('2026-12-29T23:45:00.000+05:30'), // Late IST night — belongs to Dec 29!
      },
      // On Dec 30: two purchases (+6, +4 = +10), return restock (+2), two sales (-5, -3 = -8), 1 cancel (+2), audit adj (-2)
      // Previous = 21, Stock Received = 12, Net Sale = 6, Audit = -2 -> Closing = 21 + 12 - 6 - 2 = 25
      {
        id: 'm3',
        productId: PROD_1,
        movementType: 'PURCHASE_IN',
        quantityDelta: 6,
        resultingQuantity: 27,
        sourceType: 'Purchase',
        sourceId: 'po1',
        actorStaffId: STAFF_OWNER,
        reference: 'PO-001',
        reason: null,
        occurredAt: new Date('2026-12-30T00:15:00.000+05:30'), // Early IST morning — belongs to Dec 30!
      },
      {
        id: 'm4',
        productId: PROD_1,
        movementType: 'PURCHASE_IN',
        quantityDelta: 4,
        resultingQuantity: 31,
        sourceType: 'Purchase',
        sourceId: 'po2',
        actorStaffId: STAFF_OWNER,
        reference: 'PO-002',
        reason: null,
        occurredAt: new Date('2026-12-30T09:00:00.000+05:30'),
      },
      {
        id: 'm5',
        productId: PROD_1,
        movementType: 'RETURN_RESTOCK_IN',
        quantityDelta: 2,
        resultingQuantity: 33,
        sourceType: 'SalesReturn',
        sourceId: 'ret1',
        actorStaffId: STAFF_OWNER,
        reference: 'RET-001',
        reason: 'Sealed return',
        occurredAt: new Date('2026-12-30T11:00:00.000+05:30'),
      },
      {
        id: 'm6',
        productId: PROD_1,
        movementType: 'SALE_OUT',
        quantityDelta: -5,
        resultingQuantity: 28,
        sourceType: 'Invoice',
        sourceId: 'inv1',
        actorStaffId: STAFF_OWNER,
        reference: 'INV-0002',
        reason: null,
        occurredAt: new Date('2026-12-30T12:00:00.000+05:30'),
      },
      {
        id: 'm7',
        productId: PROD_1,
        movementType: 'SALE_OUT',
        quantityDelta: -3,
        resultingQuantity: 25,
        sourceType: 'Invoice',
        sourceId: 'inv2',
        actorStaffId: STAFF_OWNER,
        reference: 'INV-0003',
        reason: null,
        occurredAt: new Date('2026-12-30T14:00:00.000+05:30'),
      },
      {
        id: 'm8',
        productId: PROD_1,
        movementType: 'SALE_CANCEL_IN',
        quantityDelta: 2,
        resultingQuantity: 27,
        sourceType: 'Invoice',
        sourceId: 'inv2',
        actorStaffId: STAFF_OWNER,
        reference: 'INV-0003',
        reason: 'Cancelled qty',
        occurredAt: new Date('2026-12-30T15:00:00.000+05:30'),
      },
      {
        id: 'm9',
        productId: PROD_1,
        movementType: 'AUDIT_ADJUSTMENT',
        quantityDelta: -2,
        resultingQuantity: 25,
        sourceType: 'StockAudit',
        sourceId: 'aud1',
        actorStaffId: STAFF_OWNER,
        reference: 'AUD-001',
        reason: 'Leakage write-off',
        occurredAt: new Date('2026-12-30T18:00:00.000+05:30'),
      },
      // FD 15KG opening stock prior day = 47 (zero movement on Dec 30, below threshold 50 -> LOW)
      {
        id: 'm10',
        productId: PROD_3,
        movementType: 'OPENING_STOCK',
        quantityDelta: 47,
        resultingQuantity: 47,
        sourceType: 'Product',
        sourceId: PROD_3,
        actorStaffId: STAFF_OWNER,
        reference: 'INIT',
        reason: null,
        occurredAt: new Date('2026-12-20T10:00:00.000+05:30'),
      },
    ];

    const dec30 = computeDailyStockRegister({
      dateKey: '2026-12-30',
      todayDateKey: '2026-12-30',
      products,
      movements,
    });

    assert.equal(dec30.summary.totalProducts, 3);
    assert.equal(dec30.summary.totalPreviousClosingQty, 68);
    assert.equal(dec30.summary.totalStockReceivedQty, 12);
    assert.equal(dec30.summary.totalSaleQty, 6);
    assert.equal(dec30.summary.totalAuditAdjustmentQty, -2);
    assert.equal(dec30.summary.totalClosingStockQty, 72);
    assert.equal(dec30.summary.zeroStockCount, 1); // 5LTR
    assert.equal(dec30.summary.lowStockCount, 1); // FD 15KG
    assert.equal(dec30.summary.unreconciledCount, 0);

    const ss4 = dec30.rows.find((r) => r.productId === PROD_1)!;
    assert.equal(ss4.previousClosingQty, 21);
    assert.equal(ss4.purchaseInQty, 10);
    assert.equal(ss4.returnRestockInQty, 2);
    assert.equal(ss4.stockReceivedQty, 12);
    assert.equal(ss4.grossSaleOutQty, 8);
    assert.equal(ss4.saleCancelInQty, 2);
    assert.equal(ss4.saleQty, 6);
    assert.equal(ss4.auditAdjustmentQty, -2);
    assert.equal(ss4.closingStockQty, 25);
    assert.equal(ss4.reconciled, true);
    assert.equal(ss4.stockHealth, 'OK');

    // Historical date check (Dec 29)
    const dec29 = computeDailyStockRegister({
      dateKey: '2026-12-29',
      todayDateKey: '2026-12-30',
      products,
      movements,
    });
    const ss4Prev = dec29.rows.find((r) => r.productId === PROD_1)!;
    assert.equal(ss4Prev.previousClosingQty, 30);
    assert.equal(ss4Prev.saleQty, 9);
    assert.equal(ss4Prev.closingStockQty, 21);

    // Zero-movement product included
    const zeroRow = dec30.rows.find((r) => r.productId === PROD_2)!;
    assert.equal(zeroRow.previousClosingQty, 0);
    assert.equal(zeroRow.stockHealth, 'OUT');
  });

  it('neutralizes CSV formula injection across register exports', () => {
    const reg = computeDailyStockRegister({
      dateKey: '2026-12-30',
      todayDateKey: '2026-12-30',
      products: [
        {
          id: PROD_1,
          name: '=CMD|calc',
          sku: 'SKU-1',
          category: 'Cat',
          unit: 'LTR',
          availableStock: 5,
          lowStockThreshold: 1,
          status: 'ACTIVE',
        },
      ],
      movements: [],
    });
    const csv = buildDailyStockRegisterCsv('register', reg);
    assert.ok(csv.includes("'=CMD|calc"));
  });
});

describe('Daily Stock & Sales Register HTTP APIs (RBAC & tenant isolation)', () => {
  it('serves register, movement history, and CSV exports while enforcing RBAC & isolation', async () => {
    const authRepo = new InMemoryAuthRepository();
    authRepo.seedBusiness({ id: BIZ_A, name: 'Biz A', code: 'BIZA', status: 'ACTIVE' });
    authRepo.seedBusiness({ id: BIZ_B, name: 'Biz B', code: 'BIZB', status: 'ACTIVE' });
    authRepo.seedRole({
      id: 'r-owner',
      businessId: BIZ_A,
      key: 'OWNER',
      name: 'Owner',
      defaultPermissions: ['app:full_access'],
    });
    authRepo.seedRole({
      id: 'r-sales',
      businessId: BIZ_A,
      key: 'BILLING',
      name: 'Billing',
      defaultPermissions: ['billing:create', 'billing:view_history'],
    });
    authRepo.seedRole({
      id: 'r-none',
      businessId: BIZ_A,
      key: 'CASHIER',
      name: 'Limited',
      defaultPermissions: ['payments:record'],
    });
    const now = new Date();
    const exp = new Date(Date.now() + 3600_000);
    for (const [uid, bid, rid, sid] of [
      [STAFF_OWNER, BIZ_A, 'r-owner', '507f1f77bcf86cd799439091'],
      [STAFF_SALES, BIZ_A, 'r-sales', '507f1f77bcf86cd799439092'],
      [STAFF_NO_ACCESS, BIZ_A, 'r-none', '507f1f77bcf86cd799439093'],
    ] as const) {
      authRepo.seedUser({
        id: uid,
        businessId: bid,
        roleId: rid,
        username: uid,
        fullName: uid === STAFF_OWNER ? 'Owner User' : 'Staff User',
        phone: '9876543210',
        passwordHash: 'hash',
        status: 'ACTIVE',
        failedLoginAttempts: 0,
        lockedUntil: null,
        permissionOverrides: { granted: [], revoked: [] },
        lastLoginAt: null,
        passwordChangedAt: now,
      });
      authRepo.sessions.set(sid, {
        id: sid,
        businessId: bid,
        staffUserId: uid,
        refreshTokenHash: `h-${sid}`,
        deviceLabel: 'Test',
        ipAddress: '127.0.0.1',
        rememberTerminal: false,
        expiresAt: exp,
        lastActiveAt: now,
        revokedAt: null,
      });
    }

    const dailyStockRegisterRepo: DailyStockRegisterRepository = {
      async getProductsAndMovements(businessId) {
        if (businessId !== BIZ_A) {
          return { products: [], movements: [] };
        }
        return {
          products: [
            {
              id: PROD_1,
              name: 'FK PM 15KG',
              sku: 'FK-15KG',
              category: 'Oils',
              unit: '15KG',
              availableStock: 0,
              lowStockThreshold: 5,
              status: 'ACTIVE',
            },
          ],
          movements: [
            {
              id: 'm1',
              productId: PROD_1,
              movementType: 'PURCHASE_IN',
              quantityDelta: 35,
              resultingQuantity: 35,
              sourceType: 'Purchase',
              sourceId: 'po1',
              actorStaffId: STAFF_OWNER,
              reference: 'PO-101',
              reason: null,
              occurredAt: new Date('2026-12-30T09:00:00.000+05:30'),
            },
            {
              id: 'm2',
              productId: PROD_1,
              movementType: 'SALE_OUT',
              quantityDelta: -35,
              resultingQuantity: 0,
              sourceType: 'Invoice',
              sourceId: 'inv1',
              actorStaffId: STAFF_OWNER,
              reference: 'INV-101',
              reason: null,
              occurredAt: new Date('2026-12-30T11:00:00.000+05:30'),
            },
          ],
        };
      },
      async getProductMovementsInRange(businessId, productId) {
        if (businessId !== BIZ_A || productId !== PROD_1) return [];
        return [
          {
            id: 'm2',
            productId: PROD_1,
            productName: 'FK PM 15KG',
            sku: 'FK-15KG',
            unit: '15KG',
            movementType: 'SALE_OUT',
            quantityDelta: -35,
            resultingQuantity: 0,
            sourceType: 'Invoice',
            sourceId: 'inv1',
            actorStaffId: STAFF_OWNER,
            actorName: 'Owner User',
            reference: 'INV-101',
            reason: null,
            occurredAt: new Date('2026-12-30T11:00:00.000+05:30'),
          },
        ];
      },
    };

    const app = createApp({
      auth: { repo: authRepo },
      reports: { authRepo, dailyStockRegisterRepo },
    });

    const server = app.listen(0);
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}/api/v1/reports`;

    try {
      const ownerToken = makeBearer(STAFF_OWNER, BIZ_A, 'OWNER', '507f1f77bcf86cd799439091');
      const salesToken = makeBearer(STAFF_SALES, BIZ_A, 'BILLING', '507f1f77bcf86cd799439092');
      const noAccessToken = makeBearer(
        STAFF_NO_ACCESS,
        BIZ_A,
        'CASHIER',
        '507f1f77bcf86cd799439093',
      );

      // Owner reads full register
      const r1 = await fetch(`${base}/daily-stock-register?date=2026-12-30`, {
        headers: { Authorization: ownerToken },
      });
      assert.equal(r1.status, 200);
      const body1 = (await r1.json()) as {
        data: {
          rows: Array<{ stockReceivedQty: number; saleQty: number; closingStockQty: number }>;
        };
      };
      assert.equal(body1.data.rows[0].stockReceivedQty, 35);
      assert.equal(body1.data.rows[0].saleQty, 35);
      assert.equal(body1.data.rows[0].closingStockQty, 0);

      // Billing staff can read register, cannot export CSV or view raw movement audit
      const rSales = await fetch(`${base}/daily-stock-register?date=2026-12-30`, {
        headers: { Authorization: salesToken },
      });
      assert.equal(rSales.status, 200);

      const rSalesExport = await fetch(
        `${base}/daily-stock-register/export?date=2026-12-30&mode=register`,
        {
          headers: { Authorization: salesToken },
        },
      );
      assert.equal(rSalesExport.status, 403);

      // Staff without any required permission is blocked
      const rDenied = await fetch(`${base}/daily-stock-register?date=2026-12-30`, {
        headers: { Authorization: noAccessToken },
      });
      assert.equal(rDenied.status, 403);

      // Invalid calendar date (e.g. Feb 31) is rejected with 400 instead of silently rolling over
      const rInvalidDate = await fetch(`${base}/daily-stock-register?date=2026-02-31`, {
        headers: { Authorization: ownerToken },
      });
      assert.equal(rInvalidDate.status, 400);

      // Movement history endpoint works for Owner
      const rMov = await fetch(
        `${base}/daily-stock-register/movements?productId=${PROD_1}&from=2026-12-01&to=2026-12-30`,
        { headers: { Authorization: ownerToken } },
      );
      assert.equal(rMov.status, 200);
      const movBody = (await rMov.json()) as { data: { items: Array<{ reference: string }> } };
      assert.equal(movBody.data.items[0].reference, 'INV-101');

      // CSV export modes succeed for Owner
      for (const mode of ['register', 'sales', 'received', 'closing', 'movements']) {
        const rExp = await fetch(
          `${base}/daily-stock-register/export?date=2026-12-30&mode=${mode}`,
          { headers: { Authorization: ownerToken } },
        );
        assert.equal(rExp.status, 200);
        assert.match(rExp.headers.get('content-type') ?? '', /text\/csv/);
      }
    } finally {
      server.close();
    }
  });
});
