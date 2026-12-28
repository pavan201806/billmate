import crypto from 'node:crypto';
import type { ClientSession } from 'mongoose';
import { runInTransaction, type RunInTransactionOptions } from '../../database/transaction';
import type { PurchasePaymentStatus, PurchaseStockStatus } from '../../models';
import {
  counterService as defaultCounterService,
  formatDocumentReference,
  type CounterService,
} from '../../services/counter.service';
import {
  idempotencyService as defaultIdempotencyService,
  type IdempotencyService,
} from '../../services/idempotency.service';
import type { AuthContext } from '../../types/auth';
import { AppError } from '../../utils/AppError';
import { calculateInvoiceTotals, getIndianFinancialYearPeriod } from '../../utils/billing';
import { mongooseAuthRepository, type AuthRepository } from '../auth/auth.repository';
import {
  mongoosePurchasesRepository,
  type PurchaseDTO,
  type PurchaseItemDTO,
  type PurchaseRecord,
  type PurchaseSummaryCounts,
  type PurchasesRepository,
} from './purchases.repository';
import type {
  CreatePurchaseBody,
  ListPurchasesQuery,
  ReceivePurchaseBody,
} from './purchases.schemas';

export interface ListPurchasesResponse {
  items: PurchaseDTO[];
  pagination: { page: number; limit: number; totalItems: number; totalPages: number };
  summary: PurchaseSummaryCounts;
}

export interface PurchasesServiceDeps {
  repo?: PurchasesRepository;
  authRepo?: AuthRepository;
  counterService?: CounterService;
  idempotencyService?: IdempotencyService;
  now?: () => Date;
  transactionRunner?: <T>(
    fn: (session: ClientSession) => Promise<T>,
    options?: RunInTransactionOptions,
  ) => Promise<T>;
}

const toPurchaseDTO = (r: PurchaseRecord): PurchaseDTO => ({
  id: r.id,
  purchaseReference: r.purchaseReference,
  supplierName: r.supplierName,
  supplierPhone: r.supplierPhone,
  ...(r.supplierEmail ? { supplierEmail: r.supplierEmail } : {}),
  ...(r.supplierInvoiceRef ? { supplierInvoiceRef: r.supplierInvoiceRef } : {}),
  purchaseDate: r.purchaseDate,
  items: r.items,
  subtotalPaise: r.subtotalPaise,
  discountPaise: r.discountPaise,
  taxPaise: r.taxPaise,
  grandTotalPaise: r.grandTotalPaise,
  amountPaidPaise: r.amountPaidPaise,
  balanceDuePaise: r.balanceDuePaise,
  paymentStatus: r.paymentStatus,
  stockStatus: r.stockStatus,
  receiptHistory: r.receiptHistory,
  ...(r.notes ? { notes: r.notes } : {}),
  createdBy: r.createdBy,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
});

const derivePaymentStatus = (
  amountPaidPaise: number,
  grandTotalPaise: number,
): PurchasePaymentStatus => {
  if (grandTotalPaise > 0 && amountPaidPaise >= grandTotalPaise) return 'PAID';
  if (amountPaidPaise > 0) return 'PARTIALLY_PAID';
  return 'UNPAID';
};

export const createPurchasesService = (deps: PurchasesServiceDeps = {}) => {
  const repo = deps.repo ?? mongoosePurchasesRepository;
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const counters = deps.counterService ?? defaultCounterService;
  const idempotency = deps.idempotencyService ?? defaultIdempotencyService;
  const nowFn = deps.now ?? (() => new Date());
  const runTx = deps.transactionRunner ?? runInTransaction;

  return {
    async listPurchases(
      auth: AuthContext,
      query: ListPurchasesQuery,
    ): Promise<ListPurchasesResponse> {
      const res = await repo.listPurchases(auth.businessId, query);
      return {
        items: res.items.map(toPurchaseDTO),
        pagination: {
          page: query.page,
          limit: query.limit,
          totalItems: res.totalItems,
          totalPages: Math.max(1, Math.ceil(res.totalItems / query.limit)),
        },
        summary: res.summary,
      };
    },

    async getPurchaseById(auth: AuthContext, purchaseId: string): Promise<PurchaseDTO> {
      const doc = await repo.findPurchaseById(auth.businessId, purchaseId);
      if (!doc) throw AppError.notFound('PURCHASE_NOT_FOUND', 'Purchase order not found.');
      return toPurchaseDTO(doc);
    },

    async createPurchase(
      auth: AuthContext,
      input: CreatePurchaseBody,
      ipAddress: string,
    ): Promise<PurchaseDTO> {
      const actor = await authRepo.findStaffUserById(auth.businessId, auth.userId);
      const createdByName = actor?.fullName ?? 'Staff';

      // Merge duplicate product lines safely inside request
      const seen = new Set<string>();
      for (const item of input.items) {
        if (seen.has(item.productId)) {
          throw AppError.badRequest(
            'DUPLICATE_PRODUCT_LINE',
            'Each product may only appear once per purchase order.',
          );
        }
        seen.add(item.productId);
      }

      const created = await runTx(async (session) => {
        const now = nowFn();
        const fyPeriod = getIndianFinancialYearPeriod(now);

        const resolved = [];
        for (const item of input.items) {
          const product = await repo.findProductById(auth.businessId, item.productId, session);
          if (!product) {
            throw AppError.notFound('PRODUCT_NOT_FOUND', 'One or more products were not found.');
          }
          if (product.status !== 'ACTIVE') {
            throw AppError.badRequest(
              'PRODUCT_INACTIVE',
              `Product "${product.name}" is inactive and cannot be added to a purchase order.`,
            );
          }
          resolved.push({ product, ...item });
        }

        const prelimSubtotal = resolved.reduce(
          (s, l) => s + l.unitPurchasePricePaise * l.quantityOrdered,
          0,
        );
        if (input.discountPaise > prelimSubtotal) {
          throw AppError.badRequest(
            'INVALID_DISCOUNT',
            'Discount cannot exceed the purchase subtotal.',
          );
        }

        const totals = calculateInvoiceTotals(
          resolved.map((l) => ({
            productId: l.product.id,
            unitPricePaise: l.unitPurchasePricePaise,
            quantity: l.quantityOrdered,
            taxRatePercent: l.product.taxRatePercent,
          })),
          input.discountPaise,
        );

        if (input.amountPaidPaise > totals.grandTotalPaise) {
          throw AppError.badRequest(
            'INVALID_AMOUNT_PAID',
            'Supplier amount paid cannot exceed the purchase grand total.',
          );
        }

        const { seq } = await counters.nextSequence(auth.businessId, 'PURCHASE', {
          period: fyPeriod,
          session,
        });
        const purchaseReference = formatDocumentReference('PO', fyPeriod, seq, 4);

        const items: PurchaseItemDTO[] = resolved.map((line, idx) => {
          const calc = totals.lines[idx];
          return {
            productId: line.product.id,
            productName: line.product.name,
            sku: line.product.sku,
            unit: line.product.unit,
            quantityOrdered: line.quantityOrdered,
            quantityReceived: 0, // Creating a PO NEVER increases stock!
            unitPurchasePricePaise: line.unitPurchasePricePaise,
            taxRatePercent: line.product.taxRatePercent,
            lineSubtotalPaise: calc.lineSubtotalPaise,
            lineDiscountPaise: calc.lineDiscountPaise,
            lineTaxPaise: calc.lineTaxPaise,
          };
        });

        const balanceDuePaise = Math.max(0, totals.grandTotalPaise - input.amountPaidPaise);
        const doc = await repo.createPurchase(
          auth.businessId,
          {
            purchaseReference,
            supplierName: input.supplierName,
            supplierPhone: input.supplierPhone,
            supplierEmail: input.supplierEmail,
            supplierInvoiceRef: input.supplierInvoiceRef,
            purchaseDate: input.purchaseDate,
            items,
            subtotalPaise: totals.subtotalPaise,
            discountPaise: totals.discountPaise,
            taxPaise: totals.taxPaise,
            grandTotalPaise: totals.grandTotalPaise,
            amountPaidPaise: input.amountPaidPaise,
            balanceDuePaise,
            paymentStatus: derivePaymentStatus(input.amountPaidPaise, totals.grandTotalPaise),
            stockStatus: input.initialStatus,
            notes: input.notes,
            createdBy: auth.userId,
            createdByName,
          },
          session,
        );

        await repo.createAuditLog(
          {
            businessId: auth.businessId,
            staffUserId: auth.userId,
            category: 'INVENTORY',
            action: 'PURCHASE_CREATED',
            entityType: 'Purchase',
            entityId: doc.id,
            details: `Created purchase order ${purchaseReference} from ${doc.supplierName}.`,
            metadata: { purchaseReference, itemCount: items.length },
            ipAddress,
          },
          session,
        );

        return doc;
      });

      return toPurchaseDTO(created);
    },

    async receivePurchase(
      auth: AuthContext,
      purchaseId: string,
      input: ReceivePurchaseBody,
      idempotencyKey: string,
      ipAddress: string,
    ): Promise<{
      purchase: PurchaseDTO;
      movementsCreated: number;
      replayed: boolean;
      statusCode: number;
    }> {
      const seen = new Set<string>();
      for (const line of input.lines) {
        if (seen.has(line.productId)) {
          throw AppError.badRequest(
            'DUPLICATE_PRODUCT_LINE',
            'Duplicate products are not allowed in a single receipt batch.',
          );
        }
        seen.add(line.productId);
      }

      const actor = await authRepo.findStaffUserById(auth.businessId, auth.userId);
      const recordedByName = actor?.fullName ?? 'Staff';

      const outcome = await idempotency.executeInTransaction({
        businessId: auth.businessId,
        staffUserId: auth.userId,
        key: idempotencyKey,
        operation: `POST:/api/v1/purchases/${purchaseId}/receive`,
        payload: { purchaseId, ...input },
        handler: async (session) => {
          const current = await repo.findPurchaseById(auth.businessId, purchaseId, session);
          if (!current) {
            throw AppError.notFound('PURCHASE_NOT_FOUND', 'Purchase order not found.');
          }
          if (current.stockStatus === 'CANCELLED') {
            throw AppError.conflict(
              'PURCHASE_CANCELLED',
              'Cancelled purchase orders cannot receive stock.',
            );
          }
          if (current.stockStatus === 'RECEIVED') {
            throw AppError.conflict(
              'PURCHASE_ALREADY_RECEIVED',
              'This purchase order has already been fully received.',
            );
          }

          const itemMap = new Map(current.items.map((i) => [i.productId, { ...i }]));
          const now = nowFn();
          const receiptLines = [];
          const movements = [];

          for (const reqLine of input.lines) {
            const poItem = itemMap.get(reqLine.productId);
            if (!poItem) {
              throw AppError.badRequest(
                'PRODUCT_NOT_IN_PURCHASE',
                'Product does not belong to this purchase order.',
              );
            }
            const remaining = poItem.quantityOrdered - poItem.quantityReceived;
            if (reqLine.quantity > remaining) {
              throw AppError.conflict(
                'OVER_RECEIVE_NOT_ALLOWED',
                `Cannot receive ${reqLine.quantity} of "${poItem.productName}" — only ${remaining} remaining.`,
              );
            }

            const afterStock = await repo.incrementProductStockAtomic(
              auth.businessId,
              poItem.productId,
              reqLine.quantity,
              session,
            );
            if (afterStock === null) {
              throw AppError.conflict(
                'PRODUCT_INACTIVE',
                `Product "${poItem.productName}" is missing or archived and cannot receive stock.`,
              );
            }

            poItem.quantityReceived += reqLine.quantity;
            receiptLines.push({
              productId: poItem.productId,
              productName: poItem.productName,
              sku: poItem.sku,
              unit: poItem.unit,
              quantity: reqLine.quantity,
            });
            movements.push({
              productId: poItem.productId,
              quantityDelta: reqLine.quantity,
              resultingQuantity: afterStock,
              sourceId: current.id,
              actorStaffId: auth.userId,
              reference: current.purchaseReference,
              reason: `Stock received from ${current.purchaseReference}`,
              occurredAt: now,
            });
          }

          const nextItems = current.items.map((i) => itemMap.get(i.productId)!);
          const allReceived = nextItems.every((i) => i.quantityReceived >= i.quantityOrdered);
          const nextStatus: PurchaseStockStatus = allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED';

          const updated = await repo.applyPurchaseReceiptAtomic(
            auth.businessId,
            current.id,
            current.stockStatus,
            nextItems,
            nextStatus,
            {
              id: crypto.randomUUID(),
              receivedDate: input.receivedDate,
              recordedBy: auth.userId,
              recordedByName,
              notes: input.notes,
              lines: receiptLines,
              createdAt: now,
            },
            session,
          );
          if (!updated) {
            throw AppError.conflict(
              'CONCURRENT_RECEIVE_CONFLICT',
              'Purchase order state changed before receiving completed. Please refresh and retry.',
            );
          }

          await repo.createPurchaseMovements(auth.businessId, movements, session);
          await repo.createAuditLog(
            {
              businessId: auth.businessId,
              staffUserId: auth.userId,
              category: 'INVENTORY',
              action: 'PURCHASE_STOCK_RECEIVED',
              entityType: 'Purchase',
              entityId: updated.id,
              details: `Received stock for ${updated.purchaseReference} (${nextStatus}).`,
              metadata: { purchaseReference: updated.purchaseReference, nextStatus },
              ipAddress,
            },
            session,
          );

          return {
            statusCode: 200,
            body: {
              purchase: toPurchaseDTO(updated),
              movementsCreated: movements.length,
            } as unknown as Record<string, unknown>,
          };
        },
      });

      const body = outcome.body as unknown as { purchase: PurchaseDTO; movementsCreated: number };
      return { ...body, replayed: outcome.replayed, statusCode: outcome.statusCode };
    },

    async cancelPurchase(
      auth: AuthContext,
      purchaseId: string,
      ipAddress: string,
    ): Promise<PurchaseDTO> {
      const cancelled = await runTx(async (session) => {
        const current = await repo.findPurchaseById(auth.businessId, purchaseId, session);
        if (!current) throw AppError.notFound('PURCHASE_NOT_FOUND', 'Purchase order not found.');
        if (current.stockStatus !== 'DRAFT' && current.stockStatus !== 'PENDING') {
          throw AppError.conflict(
            'PURCHASE_NOT_CANCELLABLE',
            'Only Draft or Pending purchase orders with no received stock can be cancelled.',
          );
        }
        const updated = await repo.cancelPurchaseAtomic(
          auth.businessId,
          purchaseId,
          auth.userId,
          nowFn(),
          session,
        );
        if (!updated) {
          throw AppError.conflict(
            'PURCHASE_NOT_CANCELLABLE',
            'Purchase order state changed before cancellation.',
          );
        }
        await repo.createAuditLog(
          {
            businessId: auth.businessId,
            staffUserId: auth.userId,
            category: 'INVENTORY',
            action: 'PURCHASE_CANCELLED',
            entityType: 'Purchase',
            entityId: updated.id,
            details: `Cancelled purchase order ${updated.purchaseReference}.`,
            metadata: { purchaseReference: updated.purchaseReference },
            ipAddress,
          },
          session,
        );
        return updated;
      });
      return toPurchaseDTO(cancelled);
    },
  };
};

export type PurchasesService = ReturnType<typeof createPurchasesService>;
