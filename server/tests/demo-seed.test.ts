import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Types } from 'mongoose';
import { DemoSeedRecord } from '../src/models/DemoSeedRecord';
import {
  buildDemoDataset,
  checkDemoSeedSafety,
  DEMO_BEATS,
  DEMO_CATEGORIES,
  DEMO_CUSTOMERS,
  DEMO_PRODUCTS,
  DEMO_SEED_KEY,
  DEMO_SUPPLIERS,
} from '../src/scripts/demoSeedConfig';

describe('Demo seed safety guards & tracking model', () => {
  it('blocks production environment and production-like database names', () => {
    assert.equal(
      checkDemoSeedSafety({ nodeEnv: 'production', dbName: 'billmate_dev' }).safe,
      false,
    );
    assert.equal(
      checkDemoSeedSafety({ nodeEnv: 'development', dbName: 'billmate_prod' }).safe,
      false,
    );
    assert.equal(checkDemoSeedSafety({ nodeEnv: 'development', dbName: 'production' }).safe, false);
    assert.equal(
      checkDemoSeedSafety({ nodeEnv: 'development', dbName: 'billmate-live' }).safe,
      false,
    );
    assert.equal(
      checkDemoSeedSafety({
        nodeEnv: 'development',
        dbName: 'my_protected_db',
        extraForbiddenDbs: ['my_protected_db'],
      }).safe,
      false,
    );
    assert.equal(
      checkDemoSeedSafety({ nodeEnv: 'development', dbName: 'billmate_dev' }).safe,
      true,
    );
    assert.equal(checkDemoSeedSafety({ nodeEnv: 'test', dbName: 'billmate_staging' }).safe, true);
  });

  it('declares unique tracking index on DemoSeedRecord', () => {
    const indexes = DemoSeedRecord.schema.indexes();
    assert.ok(
      indexes.some(
        ([k, opts]) =>
          k.seedKey === 1 &&
          k.collectionName === 1 &&
          k.documentId === 1 &&
          (opts as { unique?: boolean }).unique,
      ),
    );
  });
});

describe('BILLMATE_GROCERY_DEMO_V1 dataset integrity & reconciliation', () => {
  it('builds complete, realistic, fully reconciled supermarket dataset with zero negative stock', () => {
    assert.equal(DEMO_SEED_KEY, 'BILLMATE_GROCERY_DEMO_V1');
    const bizId = new Types.ObjectId('507f1f77bcf86cd799439011');
    const staffId = new Types.ObjectId('507f1f77bcf86cd799439021');
    const ds = buildDemoDataset({
      businessId: bizId,
      actorStaffId: staffId,
      actorName: 'Owner Demo',
      referenceDate: new Date('2026-12-30T10:00:00.000+05:30'),
    });

    // Expected counts
    assert.equal(ds.beats.length, DEMO_BEATS.length);
    assert.equal(ds.beats.length, 3);
    assert.equal(ds.categories.length, DEMO_CATEGORIES.length);
    assert.equal(ds.categories.length, 8);
    assert.equal(DEMO_SUPPLIERS.length, 5);
    assert.equal(ds.products.length, DEMO_PRODUCTS.length);
    assert.ok(ds.products.length >= 30 && ds.products.length <= 40);
    assert.equal(ds.customers.length, DEMO_CUSTOMERS.length);
    assert.ok(ds.customers.length >= 20 && ds.customers.length <= 25);
    assert.ok(ds.purchases.length >= 15 && ds.purchases.length <= 20);
    assert.ok(ds.invoices.length >= 50 && ds.invoices.length <= 100);
    assert.equal(ds.salesReturns.length, 3);
    assert.equal(ds.creditAdjustments.length, 3);
    assert.ok(ds.refunds.length >= 1);

    // Status & payment method diversity
    const statuses = new Set(ds.invoices.map((i) => i.paymentStatus));
    assert.ok(statuses.has('PAID'));
    assert.ok(statuses.has('PARTIAL'));
    assert.ok(statuses.has('PENDING'));
    const methods = new Set(ds.payments.map((p) => p.paymentMethod));
    assert.ok(methods.has('CASH'));
    assert.ok(methods.has('UPI'));
    assert.ok(methods.has('CARD'));
    assert.ok(methods.has('BANK_TRANSFER'));

    // Low-stock & zero-stock presence
    const zeroStock = ds.products.filter((p) => (p.availableStock as number) === 0);
    const lowStock = ds.products.filter(
      (p) =>
        (p.availableStock as number) > 0 &&
        (p.availableStock as number) <= (p.lowStockThreshold as number),
    );
    assert.ok(zeroStock.length >= 2, 'Expected at least 2 zero-stock products');
    assert.ok(lowStock.length >= 3, 'Expected at least 3 low-stock products');

    // Invariant 1: product.availableStock === sum(stockMovements.quantityDelta), no negative stock
    const movSum = new Map<string, number>();
    for (const m of ds.stockMovements) {
      assert.ok((m.resultingQuantity as number) >= 0, 'Movement resulted in negative stock');
      const pid = (m.productId as Types.ObjectId).toString();
      movSum.set(pid, (movSum.get(pid) ?? 0) + (m.quantityDelta as number));
    }
    for (const p of ds.products) {
      const ledger = movSum.get(p._id.toString()) ?? 0;
      assert.equal(p.availableStock, ledger, `Stock mismatch for ${p.sku}`);
    }

    // Invariant 2: invoice.amountPaidPaise === sum(paymentAllocations)
    const allocSum = new Map<string, number>();
    for (const a of ds.paymentAllocations) {
      const iid = (a.invoiceId as Types.ObjectId).toString();
      allocSum.set(iid, (allocSum.get(iid) ?? 0) + (a.allocatedAmountPaise as number));
    }
    // Invariant 3: invoice.returnedCreditPaise === sum(creditAdjustments)
    const creditSum = new Map<string, number>();
    for (const c of ds.creditAdjustments) {
      const iid = (c.invoiceId as Types.ObjectId).toString();
      creditSum.set(iid, (creditSum.get(iid) ?? 0) + (c.amountPaise as number));
    }
    for (const inv of ds.invoices) {
      const iid = inv._id.toString();
      assert.equal(inv.amountPaidPaise, allocSum.get(iid) ?? 0);
      assert.equal(inv.returnedCreditPaise, creditSum.get(iid) ?? 0);
      if (inv.invoiceStatus === 'ACTIVE') {
        const expectedDue = Math.max(
          0,
          (inv.grandTotalPaise as number) -
            (inv.returnedCreditPaise as number) -
            (inv.amountPaidPaise as number),
        );
        assert.equal(inv.effectiveBalanceDuePaise, expectedDue);
      }
    }

    // Invariant 4: salesReturn.refundedAmountPaise === sum(refunds)
    const refundSum = new Map<string, number>();
    for (const r of ds.refunds) {
      const rid = (r.returnId as Types.ObjectId).toString();
      refundSum.set(rid, (refundSum.get(rid) ?? 0) + (r.amountPaise as number));
    }
    for (const ret of ds.salesReturns) {
      assert.equal(ret.refundedAmountPaise, refundSum.get(ret._id.toString()) ?? 0);
    }
  });
});
