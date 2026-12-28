import { connectDatabase, disconnectDatabase } from '../database/mongoose';
import {
  CreditAdjustment,
  Invoice,
  PaymentAllocation,
  Product,
  Refund,
  SalesReturn,
  StockMovement,
} from '../models';

export interface DriftFinding {
  check: string;
  businessId: string;
  entityId: string;
  cached: number;
  ledger: number;
  delta: number;
}

/**
 * Read-only financial and inventory reconciliation checker.
 * Verifies zero drift between cached summaries and immutable append-only ledgers.
 */
export const runReconciliation = async (): Promise<DriftFinding[]> => {
  const findings: DriftFinding[] = [];

  // 1. products.availableStock vs sum(stock_movements.quantityDelta)
  const movementSums = await StockMovement.aggregate<{
    _id: { businessId: unknown; productId: unknown };
    total: number;
  }>([
    {
      $group: {
        _id: { businessId: '$businessId', productId: '$productId' },
        total: { $sum: '$quantityDelta' },
      },
    },
  ]);
  const movementMap = new Map(
    movementSums.map((m) => [`${String(m._id.businessId)}:${String(m._id.productId)}`, m.total]),
  );
  const products = await Product.find({}, { businessId: 1, availableStock: 1 }).lean();
  for (const p of products) {
    const key = `${p.businessId.toString()}:${p._id.toString()}`;
    const ledger = movementMap.get(key) ?? 0;
    if (p.availableStock !== ledger) {
      findings.push({
        check: 'PRODUCT_STOCK_VS_MOVEMENTS',
        businessId: p.businessId.toString(),
        entityId: p._id.toString(),
        cached: p.availableStock,
        ledger,
        delta: p.availableStock - ledger,
      });
    }
  }

  // 2. invoices.amountPaidPaise vs sum(payment_allocations.allocatedAmountPaise)
  const allocSums = await PaymentAllocation.aggregate<{ _id: unknown; total: number }>([
    { $group: { _id: '$invoiceId', total: { $sum: '$allocatedAmountPaise' } } },
  ]);
  const allocMap = new Map(allocSums.map((a) => [String(a._id), a.total]));

  // 3. invoices.returnedCreditPaise vs sum(credit_adjustments.amountPaise)
  const creditSums = await CreditAdjustment.aggregate<{ _id: unknown; total: number }>([
    { $group: { _id: '$invoiceId', total: { $sum: '$amountPaise' } } },
  ]);
  const creditMap = new Map(creditSums.map((c) => [String(c._id), c.total]));

  const invoices = await Invoice.find(
    {},
    { businessId: 1, amountPaidPaise: 1, returnedCreditPaise: 1 },
  ).lean();
  for (const inv of invoices) {
    const id = inv._id.toString();
    const paidLedger = allocMap.get(id) ?? 0;
    if (inv.amountPaidPaise !== paidLedger) {
      findings.push({
        check: 'INVOICE_PAID_VS_ALLOCATIONS',
        businessId: inv.businessId.toString(),
        entityId: id,
        cached: inv.amountPaidPaise,
        ledger: paidLedger,
        delta: inv.amountPaidPaise - paidLedger,
      });
    }
    const creditLedger = creditMap.get(id) ?? 0;
    if (inv.returnedCreditPaise !== creditLedger) {
      findings.push({
        check: 'INVOICE_CREDIT_VS_ADJUSTMENTS',
        businessId: inv.businessId.toString(),
        entityId: id,
        cached: inv.returnedCreditPaise,
        ledger: creditLedger,
        delta: inv.returnedCreditPaise - creditLedger,
      });
    }
  }

  // 4. sales_returns.refundedAmountPaise vs sum(refunds.amountPaise)
  const refundSums = await Refund.aggregate<{ _id: unknown; total: number }>([
    { $group: { _id: '$returnId', total: { $sum: '$amountPaise' } } },
  ]);
  const refundMap = new Map(refundSums.map((r) => [String(r._id), r.total]));
  const returns = await SalesReturn.find({}, { businessId: 1, refundedAmountPaise: 1 }).lean();
  for (const ret of returns) {
    const id = ret._id.toString();
    const refundLedger = refundMap.get(id) ?? 0;
    if (ret.refundedAmountPaise !== refundLedger) {
      findings.push({
        check: 'RETURN_REFUNDED_VS_REFUNDS',
        businessId: ret.businessId.toString(),
        entityId: id,
        cached: ret.refundedAmountPaise,
        ledger: refundLedger,
        delta: ret.refundedAmountPaise - refundLedger,
      });
    }
  }

  return findings;
};

if (require.main === module) {
  (async () => {
    const connected = await connectDatabase(undefined, { autoIndex: false });
    if (!connected) {
      console.error('[Reconcile] MONGODB_URI must be configured in server/.env.');
      process.exitCode = 1;
      return;
    }
    try {
      const findings = await runReconciliation();
      if (findings.length === 0) {
        console.info('[Reconcile] PASS — 0 drift findings across inventory and financial ledgers.');
      } else {
        console.error(`[Reconcile] FAIL — ${findings.length} drift finding(s):`);
        for (const f of findings) {
          console.error(
            `  ${f.check} biz=${f.businessId} entity=${f.entityId} cached=${f.cached} ledger=${f.ledger} delta=${f.delta}`,
          );
        }
        process.exitCode = 1;
      }
    } finally {
      await disconnectDatabase();
    }
  })().catch((err) => {
    console.error('[Reconcile] Error:', err instanceof Error ? err.message : 'Unknown error');
    process.exitCode = 1;
  });
}
