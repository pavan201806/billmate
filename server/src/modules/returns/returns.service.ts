import type { InvoicePaymentStatus, RefundStatusCode, RestockStatusCode } from '../../models';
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
import { getIndianFinancialYearPeriod } from '../../utils/billing';
import { hasPermission } from '../auth/auth.constants';
import { mongooseAuthRepository, type AuthRepository } from '../auth/auth.repository';
import {
  mongooseReturnsRepository,
  type RefundDTO,
  type ReturnsRepository,
  type ReturnsSummaryCounts,
  type SalesReturnDTO,
  type SalesReturnItemDTO,
} from './returns.repository';
import type {
  CreateReturnBody,
  ListRefundsQuery,
  ListReturnsQuery,
  ProcessRefundBody,
} from './returns.schemas';

export interface ReturnsServiceDeps {
  repo?: ReturnsRepository;
  authRepo?: AuthRepository;
  counterService?: CounterService;
  idempotencyService?: IdempotencyService;
  now?: () => Date;
}

const derivePaymentStatus = (
  amountPaidPaise: number,
  effectiveBalanceDuePaise: number,
): InvoicePaymentStatus => {
  if (effectiveBalanceDuePaise <= 0) return 'PAID';
  if (amountPaidPaise > 0) return 'PARTIAL';
  return 'PENDING';
};

const deriveRefundStatus = (
  refundableCapPaise: number,
  refundedPaise: number,
): RefundStatusCode => {
  if (refundableCapPaise <= 0) return 'NOT_ELIGIBLE';
  if (refundedPaise >= refundableCapPaise) return 'REFUNDED';
  if (refundedPaise > 0) return 'PARTIALLY_REFUNDED';
  return 'PENDING';
};

const deriveRestockStatus = (items: readonly SalesReturnItemDTO[]): RestockStatusCode => {
  const restockedCount = items.filter((i) => i.restockApplied).length;
  if (restockedCount === 0) return 'NO_RESTOCK';
  if (restockedCount === items.length) return 'RESTOCKED';
  return 'PARTIAL_RESTOCK';
};

const allocateProportional = (
  totalPaise: number,
  originalQty: number,
  prevQty: number,
  returnQty: number,
  prevAllocatedPaise: number,
): number => {
  if (prevQty + returnQty === originalQty) {
    return Math.max(0, totalPaise - prevAllocatedPaise);
  }
  return Math.floor((totalPaise * returnQty) / originalQty);
};

export const createReturnsService = (deps: ReturnsServiceDeps = {}) => {
  const repo = deps.repo ?? mongooseReturnsRepository;
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const counters = deps.counterService ?? defaultCounterService;
  const idempotency = deps.idempotencyService ?? defaultIdempotencyService;
  const nowFn = deps.now ?? (() => new Date());

  return {
    async listReturns(
      auth: AuthContext,
      query: ListReturnsQuery,
    ): Promise<{
      items: SalesReturnDTO[];
      pagination: { page: number; limit: number; totalItems: number; totalPages: number };
      summary: ReturnsSummaryCounts;
    }> {
      const res = await repo.listReturns(auth.businessId, query);
      return {
        items: res.items,
        pagination: {
          page: query.page,
          limit: query.limit,
          totalItems: res.totalItems,
          totalPages: Math.max(1, Math.ceil(res.totalItems / query.limit)),
        },
        summary: res.summary,
      };
    },

    async getReturnById(auth: AuthContext, returnId: string): Promise<SalesReturnDTO> {
      const doc = await repo.findReturnById(auth.businessId, returnId);
      if (!doc) throw AppError.notFound('RETURN_NOT_FOUND', 'Sales return not found.');
      return doc;
    },

    async listRefunds(
      auth: AuthContext,
      query: ListRefundsQuery,
    ): Promise<{
      items: RefundDTO[];
      pagination: { page: number; limit: number; totalItems: number; totalPages: number };
    }> {
      const res = await repo.listRefunds(auth.businessId, query);
      return {
        items: res.items,
        pagination: {
          page: query.page,
          limit: query.limit,
          totalItems: res.totalItems,
          totalPages: Math.max(1, Math.ceil(res.totalItems / query.limit)),
        },
      };
    },

    async createReturn(
      auth: AuthContext,
      input: CreateReturnBody,
      idempotencyKey: string,
      ipAddress: string,
    ): Promise<{ salesReturn: SalesReturnDTO; replayed: boolean; statusCode: number }> {
      // RBAC: any restock line requires inventory:update_stock in addition to billing:cancel_adjust.
      const requestsRestock = input.items.some((i) => i.condition !== 'DAMAGED' && i.restock);
      if (requestsRestock && !hasPermission(auth.permissions, 'inventory:update_stock')) {
        throw AppError.forbidden(
          'PERMISSION_DENIED',
          'Restocking returned items requires inventory:update_stock permission.',
        );
      }

      const actor = await authRepo.findStaffUserById(auth.businessId, auth.userId);
      const createdByName = actor?.fullName ?? 'Staff';

      const outcome = await idempotency.executeInTransaction({
        businessId: auth.businessId,
        staffUserId: auth.userId,
        key: idempotencyKey,
        operation: 'POST:/api/v1/returns',
        payload: input,
        handler: async (session) => {
          const invoice = await repo.findInvoiceForReturn(
            auth.businessId,
            input.invoiceId,
            session,
          );
          if (!invoice) {
            throw AppError.notFound('INVOICE_NOT_FOUND', 'Original invoice was not found.');
          }
          if (invoice.invoiceStatus !== 'ACTIVE') {
            throw AppError.conflict(
              'INVOICE_CANCELLED',
              'Sales returns cannot be created against a cancelled invoice.',
            );
          }

          // Deduplicate incoming lines & forbid restocking damaged items.
          const lineMap = new Map<
            string,
            {
              returnQuantity: number;
              condition: CreateReturnBody['items'][number]['condition'];
              restock: boolean;
            }
          >();
          for (const raw of input.items) {
            const existing = lineMap.get(raw.productId);
            if (existing) {
              existing.returnQuantity += raw.returnQuantity;
              if (raw.condition === 'DAMAGED') {
                existing.condition = 'DAMAGED';
                existing.restock = false;
              } else {
                existing.restock = existing.restock && raw.restock;
              }
            } else {
              lineMap.set(raw.productId, {
                returnQuantity: raw.returnQuantity,
                condition: raw.condition,
                restock: raw.condition === 'DAMAGED' ? false : raw.restock,
              });
            }
          }

          const priorReturns = await repo.listReturnsForInvoice(
            auth.businessId,
            invoice.id,
            session,
          );
          const prevQty = new Map<string, number>();
          const prevSub = new Map<string, number>();
          const prevDisc = new Map<string, number>();
          const prevTax = new Map<string, number>();
          for (const r of priorReturns) {
            for (const item of r.items) {
              prevQty.set(item.productId, (prevQty.get(item.productId) ?? 0) + item.returnQuantity);
              prevSub.set(
                item.productId,
                (prevSub.get(item.productId) ?? 0) + item.lineSubtotalPaise,
              );
              prevDisc.set(
                item.productId,
                (prevDisc.get(item.productId) ?? 0) + item.lineDiscountPaise,
              );
              prevTax.set(item.productId, (prevTax.get(item.productId) ?? 0) + item.lineTaxPaise);
            }
          }

          const invItemMap = new Map(invoice.items.map((i) => [i.productId, i]));
          const snapshotItems: SalesReturnItemDTO[] = [];
          const restockEntries: Array<{ productId: string; quantity: number; name: string }> = [];
          let totalReturnQuantity = 0;
          let subtotalPaise = 0;
          let discountPaise = 0;
          let taxPaise = 0;

          for (const [productId, reqLine] of lineMap.entries()) {
            const invItem = invItemMap.get(productId);
            if (!invItem) {
              throw AppError.badRequest(
                'PRODUCT_NOT_IN_INVOICE',
                'Returned product does not exist on the original invoice.',
              );
            }
            const alreadyQty = prevQty.get(productId) ?? 0;
            if (alreadyQty + reqLine.returnQuantity > invItem.quantity) {
              throw AppError.conflict(
                'RETURN_EXCEEDS_QUANTITY',
                `Cannot return ${reqLine.returnQuantity} of "${invItem.productName}" — only ${invItem.quantity - alreadyQty} remaining.`,
              );
            }

            const lineSub = allocateProportional(
              invItem.lineSubtotalPaise,
              invItem.quantity,
              alreadyQty,
              reqLine.returnQuantity,
              prevSub.get(productId) ?? 0,
            );
            const lineDisc = allocateProportional(
              invItem.lineDiscountPaise,
              invItem.quantity,
              alreadyQty,
              reqLine.returnQuantity,
              prevDisc.get(productId) ?? 0,
            );
            const lineTax = allocateProportional(
              invItem.lineTaxPaise,
              invItem.quantity,
              alreadyQty,
              reqLine.returnQuantity,
              prevTax.get(productId) ?? 0,
            );
            const lineTotal = Math.max(0, lineSub - lineDisc + lineTax);

            totalReturnQuantity += reqLine.returnQuantity;
            subtotalPaise += lineSub;
            discountPaise += lineDisc;
            taxPaise += lineTax;

            const shouldRestock = reqLine.condition !== 'DAMAGED' && reqLine.restock;
            if (shouldRestock) {
              restockEntries.push({
                productId,
                quantity: reqLine.returnQuantity,
                name: invItem.productName,
              });
            }

            snapshotItems.push({
              productId,
              productName: invItem.productName,
              sku: invItem.sku,
              unit: invItem.unit,
              originalQuantity: invItem.quantity,
              previouslyReturnedQuantity: alreadyQty,
              returnQuantity: reqLine.returnQuantity,
              unitSellingPricePaise: invItem.unitPricePaise,
              taxRatePercent: invItem.taxRatePercent,
              lineSubtotalPaise: lineSub,
              lineDiscountPaise: lineDisc,
              lineTaxPaise: lineTax,
              lineTotalPaise: lineTotal,
              condition: reqLine.condition,
              restock: shouldRestock,
              restockApplied: shouldRestock,
            });
          }

          const returnTotalPaise = Math.max(0, subtotalPaise - discountPaise + taxPaise);

          // Credit-note-first accounting using authoritative ledgers:
          const paidPaise = await repo.sumAllocatedForInvoice(auth.businessId, invoice.id, session);
          const prevCreditPaise = await repo.sumCreditAdjustmentsForInvoice(
            auth.businessId,
            invoice.id,
            session,
          );
          const currentEffectiveCollectible = Math.max(
            0,
            invoice.grandTotalPaise - prevCreditPaise,
          );
          const currentEffectiveDue = Math.max(0, currentEffectiveCollectible - paidPaise);

          // First reduce unpaid balance; ONLY excess attributable to already-paid goods is refundable!
          const outstandingAdjustmentPaise = Math.min(returnTotalPaise, currentEffectiveDue);
          const refundableCapPaise = Math.max(0, returnTotalPaise - outstandingAdjustmentPaise);

          const nextReturnedCreditPaise = prevCreditPaise + returnTotalPaise;
          const nextEffectiveCollectible = Math.max(
            0,
            invoice.grandTotalPaise - nextReturnedCreditPaise,
          );
          const nextEffectiveDue = Math.max(0, nextEffectiveCollectible - paidPaise);
          const nextPaymentStatus = derivePaymentStatus(paidPaise, nextEffectiveDue);

          // Optimistic lock on parent invoice serializes concurrent returns cleanly.
          const locked = await repo.lockAndUpdateInvoiceCreditAtomic(
            auth.businessId,
            invoice.id,
            invoice.returnedCreditPaise,
            nextReturnedCreditPaise,
            nextEffectiveDue,
            nextPaymentStatus,
            session,
          );
          if (!locked) {
            throw AppError.conflict(
              'CONCURRENT_RETURN_CONFLICT',
              'Invoice state changed concurrently. Please refresh and retry.',
            );
          }

          const now = nowFn();
          const fyPeriod = getIndianFinancialYearPeriod(now);
          const { seq } = await counters.nextSequence(auth.businessId, 'RETURN', {
            period: fyPeriod,
            session,
          });
          const returnNumber = formatDocumentReference('RET', fyPeriod, seq, 4);

          const createdReturn = await repo.createSalesReturn(
            auth.businessId,
            {
              returnNumber,
              invoiceId: invoice.id,
              invoiceNumber: invoice.invoiceNumber,
              invoiceDate: invoice.invoiceDate,
              customerId: invoice.customerId,
              customerCode: invoice.customerCode,
              customerName: invoice.customerName,
              customerPhone: invoice.customerPhone,
              returnDate: input.returnDate,
              reason: input.reason,
              notes: input.notes,
              items: snapshotItems,
              totalReturnQuantity,
              subtotalPaise,
              discountPaise,
              taxPaise,
              returnTotalPaise,
              outstandingAdjustmentPaise,
              refundableCapPaise,
              refundedAmountPaise: 0,
              returnStatus: 'CONFIRMED',
              refundStatus: deriveRefundStatus(refundableCapPaise, 0),
              restockStatus: deriveRestockStatus(snapshotItems),
              createdBy: auth.userId,
              createdByName,
            },
            session,
          );

          await repo.createCreditAdjustment(
            auth.businessId,
            {
              returnId: createdReturn.id,
              returnNumber: createdReturn.returnNumber,
              invoiceId: invoice.id,
              amountPaise: returnTotalPaise,
              outstandingReductionPaise: outstandingAdjustmentPaise,
              refundableExcessPaise: refundableCapPaise,
              adjustmentDate: input.returnDate,
            },
            session,
          );

          if (restockEntries.length > 0) {
            const movements = [];
            for (const entry of restockEntries) {
              const afterStock = await repo.incrementProductStockForRestock(
                auth.businessId,
                entry.productId,
                entry.quantity,
                session,
              );
              if (afterStock === null) {
                throw AppError.conflict(
                  'PRODUCT_INACTIVE',
                  `Cannot restock archived/missing product "${entry.name}". Uncheck restock or reactivate the product.`,
                );
              }
              movements.push({
                productId: entry.productId,
                quantityDelta: entry.quantity,
                resultingQuantity: afterStock,
                sourceId: createdReturn.id,
                actorStaffId: auth.userId,
                reference: createdReturn.returnNumber,
                reason: `Restocked from sales return ${createdReturn.returnNumber}`,
                occurredAt: now,
              });
            }
            await repo.createRestockMovements(auth.businessId, movements, session);
          }

          await repo.createAuditLog(
            {
              businessId: auth.businessId,
              staffUserId: auth.userId,
              category: 'BILLING',
              action: 'SALES_RETURN_CREATED',
              entityType: 'SalesReturn',
              entityId: createdReturn.id,
              details: `Confirmed sales return ${returnNumber} against ${invoice.invoiceNumber} (credit ${returnTotalPaise} paise, refundable cap ${refundableCapPaise} paise).`,
              metadata: {
                returnNumber,
                invoiceNumber: invoice.invoiceNumber,
                returnTotalPaise,
                outstandingAdjustmentPaise,
                refundableCapPaise,
              },
              ipAddress,
            },
            session,
          );

          return {
            statusCode: 201,
            body: createdReturn as unknown as Record<string, unknown>,
          };
        },
      });

      return {
        salesReturn: outcome.body as unknown as SalesReturnDTO,
        replayed: outcome.replayed,
        statusCode: outcome.replayed ? 200 : outcome.statusCode,
      };
    },

    async processRefund(
      auth: AuthContext,
      returnId: string,
      input: ProcessRefundBody,
      idempotencyKey: string,
      ipAddress: string,
    ): Promise<{
      refund: RefundDTO;
      salesReturn: SalesReturnDTO;
      replayed: boolean;
      statusCode: number;
    }> {
      const actor = await authRepo.findStaffUserById(auth.businessId, auth.userId);
      const processedByName = actor?.fullName ?? 'Staff';

      const outcome = await idempotency.executeInTransaction({
        businessId: auth.businessId,
        staffUserId: auth.userId,
        key: idempotencyKey,
        operation: `POST:/api/v1/returns/${returnId}/refunds`,
        payload: { returnId, ...input },
        handler: async (session) => {
          const ret = await repo.findReturnById(auth.businessId, returnId, session);
          if (!ret) throw AppError.notFound('RETURN_NOT_FOUND', 'Sales return not found.');

          const alreadyRefundedOnReturn = await repo.sumRefundsForReturn(
            auth.businessId,
            ret.id,
            session,
          );
          const remainingOnReturn = Math.max(0, ret.refundableCapPaise - alreadyRefundedOnReturn);

          if (remainingOnReturn <= 0) {
            throw AppError.conflict(
              'REFUND_NOT_ELIGIBLE',
              'This return has no remaining refundable balance.',
            );
          }

          // Cross-check live unreserved paid pool on the parent invoice.
          const paidOnInvoice = await repo.sumAllocatedForInvoice(
            auth.businessId,
            ret.invoiceId,
            session,
          );
          const refundedOnInvoice = await repo.sumRefundsForInvoice(
            auth.businessId,
            ret.invoiceId,
            session,
          );
          const invoice = await repo.findInvoiceForReturn(auth.businessId, ret.invoiceId, session);
          const creditOnInvoice = await repo.sumCreditAdjustmentsForInvoice(
            auth.businessId,
            ret.invoiceId,
            session,
          );
          const netCollectible = Math.max(0, (invoice?.grandTotalPaise ?? 0) - creditOnInvoice);
          const unreservedPaidPool = Math.max(
            0,
            paidOnInvoice - netCollectible - refundedOnInvoice,
          );

          const maxRefundable = Math.min(remainingOnReturn, unreservedPaidPool);
          if (input.amountPaise > maxRefundable) {
            throw AppError.conflict(
              'REFUND_EXCEEDS_LIMIT',
              `Refund amount (${input.amountPaise} paise) exceeds eligible limit (${maxRefundable} paise).`,
            );
          }

          const now = nowFn();
          const fyPeriod = getIndianFinancialYearPeriod(now);
          const { seq } = await counters.nextSequence(auth.businessId, 'REFUND', {
            period: fyPeriod,
            session,
          });
          const refundReference = formatDocumentReference('REF', fyPeriod, seq, 4);

          const createdRefund = await repo.createRefund(
            auth.businessId,
            {
              refundReference,
              returnId: ret.id,
              returnNumber: ret.returnNumber,
              invoiceId: ret.invoiceId,
              invoiceNumber: ret.invoiceNumber,
              customerId: ret.customerId,
              customerName: ret.customerName,
              amountPaise: input.amountPaise,
              refundMethod: input.refundMethod,
              refundDate: input.refundDate,
              transactionReference: input.transactionReference,
              notes: input.notes,
              processedBy: auth.userId,
              processedByName,
            },
            session,
          );

          const nextRefunded = alreadyRefundedOnReturn + input.amountPaise;
          const nextStatus = deriveRefundStatus(ret.refundableCapPaise, nextRefunded);
          const updatedReturn = await repo.updateReturnRefundSummaryAtomic(
            auth.businessId,
            ret.id,
            ret.refundedAmountPaise,
            nextRefunded,
            nextStatus,
            session,
          );
          if (!updatedReturn) {
            throw AppError.conflict(
              'CONCURRENT_REFUND_CONFLICT',
              'Return state changed concurrently. Please refresh and retry.',
            );
          }

          await repo.createAuditLog(
            {
              businessId: auth.businessId,
              staffUserId: auth.userId,
              category: 'PAYMENT',
              action: 'REFUND_PROCESSED',
              entityType: 'Refund',
              entityId: createdRefund.id,
              details: `Processed outgoing refund ${refundReference} (${input.amountPaise} paise) for return ${ret.returnNumber}.`,
              metadata: {
                refundReference,
                returnNumber: ret.returnNumber,
                amountPaise: input.amountPaise,
                refundMethod: input.refundMethod,
              },
              ipAddress,
            },
            session,
          );

          return {
            statusCode: 201,
            body: { refund: createdRefund, salesReturn: updatedReturn } as unknown as Record<
              string,
              unknown
            >,
          };
        },
      });

      const body = outcome.body as unknown as { refund: RefundDTO; salesReturn: SalesReturnDTO };
      return {
        ...body,
        replayed: outcome.replayed,
        statusCode: outcome.replayed ? 200 : outcome.statusCode,
      };
    },
  };
};

export type ReturnsService = ReturnType<typeof createReturnsService>;
