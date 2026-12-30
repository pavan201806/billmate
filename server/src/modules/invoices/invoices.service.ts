import type { ClientSession } from 'mongoose';
import { runInTransaction, type RunInTransactionOptions } from '../../database/transaction';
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
import {
  calculateInvoiceTotals,
  getBusinessDateKey,
  getIndianFinancialYearPeriod,
} from '../../utils/billing';
import { hasPermission } from '../auth/auth.constants';
import { mongooseAuthRepository, type AuthRepository } from '../auth/auth.repository';
import {
  mongoosePaymentsRepository,
  type PaymentsRepository,
} from '../payments/payments.repository';
import {
  recordInitialPaymentInSession,
  type InitialPaymentReceiptDTO,
} from '../payments/payments.service';
import {
  mongooseInvoicesRepository,
  type InvoiceCustomerSnapshotDTO,
  type InvoiceDTO,
  type InvoiceItemDTO,
  type InvoiceRecord,
  type InvoiceSummaryCounts,
  type InvoicesRepository,
  type StockMovementEntryInput,
} from './invoices.repository';
import type { CancelInvoiceBody, CreateInvoiceBody, ListInvoicesQuery } from './invoices.schemas';

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface ListInvoicesResponse {
  items: InvoiceDTO[];
  pagination: PaginationMeta;
  summary: InvoiceSummaryCounts;
}

export interface InvoicesServiceDeps {
  repo?: InvoicesRepository;
  paymentsRepo?: PaymentsRepository;
  authRepo?: AuthRepository;
  counterService?: CounterService;
  idempotencyService?: IdempotencyService;
  now?: () => Date;
  transactionRunner?: <T>(
    fn: (session: ClientSession) => Promise<T>,
    options?: RunInTransactionOptions,
  ) => Promise<T>;
}

const WALK_IN_SNAPSHOT: InvoiceCustomerSnapshotDTO = {
  customerCode: 'WALK-IN',
  name: 'Walk-in Customer',
  phone: '—',
  customerType: 'WALK_IN',
};

const toInvoiceDTO = (record: InvoiceRecord): InvoiceDTO => ({
  id: record.id,
  invoiceNumber: record.invoiceNumber,
  customerId: record.customerId,
  customerSnapshot: record.customerSnapshot,
  invoiceDate: record.invoiceDate,
  businessDateKey: record.businessDateKey,
  items: record.items,
  subtotalPaise: record.subtotalPaise,
  discountPaise: record.discountPaise,
  taxableAmountPaise: record.taxableAmountPaise,
  taxPaise: record.taxPaise,
  grandTotalPaise: record.grandTotalPaise,
  initialPaymentMethod: record.initialPaymentMethod,
  invoiceStatus: record.invoiceStatus,
  cancelledAt: record.cancelledAt,
  cancelReason: record.cancelReason,
  amountPaidPaise: record.amountPaidPaise,
  returnedCreditPaise: record.returnedCreditPaise,
  effectiveBalanceDuePaise: record.effectiveBalanceDuePaise,
  paymentStatus: record.paymentStatus,
  createdBy: record.createdBy,
  createdByName: record.createdByName,
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
});

export const createInvoicesService = (deps: InvoicesServiceDeps = {}) => {
  const repo = deps.repo ?? mongooseInvoicesRepository;
  const paymentsRepo = deps.paymentsRepo ?? mongoosePaymentsRepository;
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const counters = deps.counterService ?? defaultCounterService;
  const idempotency = deps.idempotencyService ?? defaultIdempotencyService;
  const nowFn = deps.now ?? (() => new Date());
  const runTx = deps.transactionRunner ?? runInTransaction;

  return {
    async listInvoices(auth: AuthContext, query: ListInvoicesQuery): Promise<ListInvoicesResponse> {
      const result = await repo.listInvoices(auth.businessId, query);
      const totalPages = Math.max(1, Math.ceil(result.totalItems / query.limit));
      return {
        items: result.items.map(toInvoiceDTO),
        pagination: {
          page: query.page,
          limit: query.limit,
          totalItems: result.totalItems,
          totalPages,
        },
        summary: result.summary,
      };
    },

    async getInvoiceById(auth: AuthContext, invoiceId: string): Promise<InvoiceDTO> {
      const invoice = await repo.findInvoiceById(auth.businessId, invoiceId);
      if (!invoice) {
        throw AppError.notFound('INVOICE_NOT_FOUND', 'Invoice not found.');
      }
      return toInvoiceDTO(invoice);
    },

    async createInvoice(
      auth: AuthContext,
      input: CreateInvoiceBody,
      idempotencyKey: string,
      ipAddress: string,
    ): Promise<{
      invoice: InvoiceDTO & { initialPaymentReceipt?: InitialPaymentReceiptDTO };
      replayed: boolean;
      statusCode: number;
    }> {
      // Enforce strict RBAC separation: billing:create alone cannot record payments.
      if (input.initialPayment && !hasPermission(auth.permissions, 'payments:record')) {
        throw AppError.forbidden(
          'PERMISSION_DENIED',
          'You do not have permission to record payments during checkout.',
        );
      }

      // Reject duplicate product lines so overrides or quantities cannot silently conflict.
      const seenProductIds = new Set<string>();
      for (const item of input.items) {
        if (seenProductIds.has(item.productId)) {
          throw AppError.badRequest(
            'DUPLICATE_PRODUCT_LINE',
            'Each product may only appear once per invoice. Adjust its quantity instead.',
          );
        }
        seenProductIds.add(item.productId);
      }

      const actor = await authRepo.findStaffUserById(auth.businessId, auth.userId);
      const createdByName = actor?.fullName ?? 'Staff';

      const execResult = await idempotency.executeInTransaction({
        businessId: auth.businessId,
        staffUserId: auth.userId,
        key: idempotencyKey,
        operation: 'POST:/api/v1/invoices',
        payload: {
          customerId: input.customerId,
          items: input.items,
          discountPaise: input.discountPaise,
          paymentMethod: input.paymentMethod,
          ...(input.initialPayment
            ? {
                initialPayment: {
                  amountPaise: input.initialPayment.amountPaise,
                  paymentMethod: input.initialPayment.paymentMethod,
                  paymentDate: input.initialPayment.paymentDate,
                  transactionReference: input.initialPayment.transactionReference ?? '',
                  notes: input.initialPayment.notes ?? '',
                },
              }
            : {}),
        },
        handler: async (session) => {
          const now = nowFn();
          const businessDateKey = getBusinessDateKey(now);
          const fyPeriod = getIndianFinancialYearPeriod(now);

          // 1. Validate & snapshot customer (or Walk-in sentinel when customerId === null).
          let customerSnapshot: InvoiceCustomerSnapshotDTO = { ...WALK_IN_SNAPSHOT };
          if (input.customerId) {
            const customer = await repo.findActiveOrAnyCustomerById(
              auth.businessId,
              input.customerId,
              session,
            );
            if (!customer) {
              throw AppError.notFound('CUSTOMER_NOT_FOUND', 'Selected customer was not found.');
            }
            if (customer.status !== 'ACTIVE') {
              throw AppError.badRequest(
                'CUSTOMER_INACTIVE',
                `Customer "${customer.name}" is inactive and cannot be billed.`,
              );
            }
            customerSnapshot = {
              customerCode: customer.customerCode,
              name: customer.name,
              phone: customer.phone,
              ...(customer.gstin ? { gstin: customer.gstin } : {}),
              ...(customer.address ? { address: customer.address } : {}),
              customerType: customer.customerType,
              ...(customer.beatId ? { beatId: customer.beatId } : {}),
              ...(customer.beatCode ? { beatCode: customer.beatCode } : {}),
              ...(customer.beatName ? { beatName: customer.beatName } : {}),
            };
          }

          // 2. Load authoritative products, check status & price override permission.
          const resolvedLines: Array<{
            product: NonNullable<Awaited<ReturnType<typeof repo.findProductById>>>;
            quantity: number;
            unitPricePaise: number;
            priceOverriddenBy?: string;
          }> = [];

          for (const item of input.items) {
            const product = await repo.findProductById(auth.businessId, item.productId, session);
            if (!product) {
              throw AppError.notFound('PRODUCT_NOT_FOUND', 'One or more products were not found.');
            }
            if (product.status !== 'ACTIVE') {
              throw AppError.badRequest(
                'PRODUCT_INACTIVE',
                `Product "${product.name}" is inactive/archived and cannot be billed.`,
              );
            }

            let unitPricePaise = product.sellingPricePaise;
            let priceOverriddenBy: string | undefined;

            if (
              item.overrideUnitPricePaise !== undefined &&
              item.overrideUnitPricePaise !== product.sellingPricePaise
            ) {
              if (!hasPermission(auth.permissions, 'pos:edit_wholesale_rate')) {
                throw AppError.forbidden(
                  'PERMISSION_DENIED',
                  'You do not have permission to override product unit prices.',
                );
              }
              unitPricePaise = item.overrideUnitPricePaise;
              priceOverriddenBy = auth.userId;
            }

            resolvedLines.push({
              product,
              quantity: item.quantity,
              unitPricePaise,
              priceOverriddenBy,
            });
          }

          // 3. Server-side integer-paise calculation (never trust client-computed totals).
          const prelimSubtotal = resolvedLines.reduce(
            (sum, line) => sum + line.unitPricePaise * line.quantity,
            0,
          );
          if (input.discountPaise > prelimSubtotal) {
            throw AppError.badRequest(
              'INVALID_DISCOUNT',
              'Discount cannot exceed the invoice subtotal.',
            );
          }

          const totals = calculateInvoiceTotals(
            resolvedLines.map((line) => ({
              productId: line.product.id,
              unitPricePaise: line.unitPricePaise,
              quantity: line.quantity,
              taxRatePercent: line.product.taxRatePercent,
            })),
            input.discountPaise,
          );

          // 3b. Validate optional initial payment against authoritative server-calculated total
          //     BEFORE deducting inventory or allocating sequential document numbers.
          if (input.initialPayment) {
            if (input.initialPayment.amountPaise <= 0) {
              throw AppError.badRequest(
                'INVALID_PAYMENT_AMOUNT',
                'Initial payment amount must be greater than zero.',
              );
            }
            if (input.initialPayment.amountPaise > totals.grandTotalPaise) {
              throw AppError.badRequest(
                'PAYMENT_EXCEEDS_TOTAL',
                `Initial payment (${input.initialPayment.amountPaise} paise) cannot exceed the invoice grand total (${totals.grandTotalPaise} paise).`,
              );
            }
          }

          // 4. Conditional atomic stock deduction inside the same transaction.
          const stockAfterByProductId = new Map<string, number>();
          for (const line of resolvedLines) {
            const afterStock = await repo.decrementProductStockAtomic(
              auth.businessId,
              line.product.id,
              line.quantity,
              session,
            );
            if (afterStock === null) {
              throw AppError.conflict(
                'INSUFFICIENT_STOCK',
                `Insufficient stock for "${line.product.name}" (${line.product.sku}). Available: ${line.product.availableStock}, requested: ${line.quantity}.`,
              );
            }
            stockAfterByProductId.set(line.product.id, afterStock);
          }

          // 5. Allocate business-scoped invoice number atomically inside the transaction.
          const { seq } = await counters.nextSequence(auth.businessId, 'INVOICE', {
            period: fyPeriod,
            session,
          });
          const invoiceNumber = formatDocumentReference('INV', fyPeriod, seq, 4);

          const invoiceItems: InvoiceItemDTO[] = resolvedLines.map((line, index) => {
            const calc = totals.lines[index];
            return {
              productId: line.product.id,
              productName: line.product.name,
              sku: line.product.sku,
              category: line.product.category,
              unit: line.product.unit,
              quantity: line.quantity,
              unitPricePaise: line.unitPricePaise,
              standardPricePaise: line.product.sellingPricePaise,
              ...(line.priceOverriddenBy ? { priceOverriddenBy: line.priceOverriddenBy } : {}),
              taxRatePercent: line.product.taxRatePercent,
              lineSubtotalPaise: calc.lineSubtotalPaise,
              lineDiscountPaise: calc.lineDiscountPaise,
              lineTaxablePaise: calc.lineTaxablePaise,
              lineTaxPaise: calc.lineTaxPaise,
              lineTotalPaise: calc.lineTotalPaise,
            };
          });

          const created = await repo.createInvoice(
            auth.businessId,
            {
              invoiceNumber,
              customerId: input.customerId,
              customerSnapshot,
              invoiceDate: now,
              businessDateKey,
              items: invoiceItems,
              subtotalPaise: totals.subtotalPaise,
              discountPaise: totals.discountPaise,
              taxableAmountPaise: totals.taxableAmountPaise,
              taxPaise: totals.taxPaise,
              grandTotalPaise: totals.grandTotalPaise,
              initialPaymentMethod: input.paymentMethod,
              createdBy: auth.userId,
              createdByName,
            },
            session,
          );

          // 6. Append immutable SALE_OUT StockMovement entries in the same transaction.
          const movements: StockMovementEntryInput[] = invoiceItems.map((item) => ({
            productId: item.productId,
            movementType: 'SALE_OUT',
            quantityDelta: -item.quantity,
            resultingQuantity: stockAfterByProductId.get(item.productId)!,
            sourceId: created.id,
            actorStaffId: auth.userId,
            reference: created.invoiceNumber,
            reason: `Stock deducted for invoice ${created.invoiceNumber}`,
            occurredAt: now,
          }));
          await repo.createStockMovements(auth.businessId, movements, session);

          // 6b. Optionally record initial payment atomically inside the SAME transaction.
          let invoiceResultDTO = toInvoiceDTO(created);
          let initialPaymentReceipt: InitialPaymentReceiptDTO | undefined;
          if (input.initialPayment) {
            const paid = await recordInitialPaymentInSession({
              paymentsRepo,
              counters,
              businessId: auth.businessId,
              actorUserId: auth.userId,
              recordedByName: createdByName,
              ipAddress,
              now,
              fyPeriod,
              invoice: {
                id: created.id,
                invoiceNumber: created.invoiceNumber,
                customerId: created.customerId,
                customerSnapshot: {
                  customerCode: created.customerSnapshot.customerCode,
                  name: created.customerSnapshot.name,
                  phone: created.customerSnapshot.phone,
                  customerType: created.customerSnapshot.customerType,
                  ...(created.customerSnapshot.beatId
                    ? { beatId: created.customerSnapshot.beatId }
                    : {}),
                  ...(created.customerSnapshot.beatCode
                    ? { beatCode: created.customerSnapshot.beatCode }
                    : {}),
                  ...(created.customerSnapshot.beatName
                    ? { beatName: created.customerSnapshot.beatName }
                    : {}),
                },
                grandTotalPaise: created.grandTotalPaise,
                amountPaidPaise: created.amountPaidPaise,
                returnedCreditPaise: created.returnedCreditPaise,
              },
              initialPayment: input.initialPayment,
              session,
            });
            invoiceResultDTO = {
              ...invoiceResultDTO,
              amountPaidPaise: paid.amountPaidPaise,
              effectiveBalanceDuePaise: paid.effectiveBalanceDuePaise,
              paymentStatus: paid.paymentStatus,
            };
            initialPaymentReceipt = paid.receipt;
          }

          // 7. Write immutable audit log inside the same transaction.
          await repo.createAuditLog(
            {
              businessId: auth.businessId,
              staffUserId: auth.userId,
              category: 'BILLING',
              action: 'INVOICE_CREATED',
              entityType: 'Invoice',
              entityId: created.id,
              details: `Created invoice ${created.invoiceNumber} for ${customerSnapshot.name} (total ${created.grandTotalPaise} paise).`,
              metadata: {
                invoiceNumber: created.invoiceNumber,
                customerId: created.customerId,
                itemCount: created.items.length,
                grandTotalPaise: created.grandTotalPaise,
                paymentMethod: created.initialPaymentMethod,
                initialPaymentAmountPaise: initialPaymentReceipt?.amountPaise ?? 0,
                initialPaymentReceipt: initialPaymentReceipt?.receiptReference ?? null,
                priceOverrides: invoiceItems
                  .filter((i) => i.priceOverriddenBy)
                  .map((i) => ({
                    sku: i.sku,
                    standardPricePaise: i.standardPricePaise,
                    unitPricePaise: i.unitPricePaise,
                  })),
              },
              ipAddress,
            },
            session,
          );

          return {
            statusCode: 201,
            body: {
              ...invoiceResultDTO,
              ...(initialPaymentReceipt ? { initialPaymentReceipt } : {}),
            } as unknown as Record<string, unknown>,
          };
        },
      });

      return {
        invoice: execResult.body as unknown as InvoiceDTO & {
          initialPaymentReceipt?: InitialPaymentReceiptDTO;
        },
        replayed: execResult.replayed,
        statusCode: execResult.replayed ? 200 : execResult.statusCode,
      };
    },

    async cancelInvoice(
      auth: AuthContext,
      invoiceId: string,
      input: CancelInvoiceBody,
      ipAddress: string,
    ): Promise<InvoiceDTO> {
      const cancelled = await runTx(async (session) => {
        const current = await repo.findInvoiceById(auth.businessId, invoiceId, session);
        if (!current) {
          throw AppError.notFound('INVOICE_NOT_FOUND', 'Invoice not found.');
        }
        if (current.invoiceStatus === 'CANCELLED') {
          throw AppError.conflict('ALREADY_CANCELLED', 'Invoice is already cancelled.');
        }
        if (current.amountPaidPaise > 0 || current.returnedCreditPaise > 0) {
          throw AppError.conflict(
            'INVOICE_NOT_CANCELLABLE',
            'Invoices with recorded payments or sales returns cannot be cancelled directly.',
          );
        }

        const now = nowFn();
        const reason = input.reason?.trim() || null;
        const updated = await repo.markInvoiceCancelled(
          auth.businessId,
          invoiceId,
          auth.userId,
          now,
          reason,
          session,
        );
        if (!updated) {
          throw AppError.conflict(
            'INVOICE_NOT_CANCELLABLE',
            'Invoice state changed before cancellation completed. Please refresh and retry.',
          );
        }

        // Restore stock atomically & record SALE_CANCEL_IN ledger entries.
        const movements: StockMovementEntryInput[] = [];
        for (const item of updated.items) {
          const afterStock = await repo.incrementProductStockAtomic(
            auth.businessId,
            item.productId,
            item.quantity,
            session,
          );
          if (afterStock === null) {
            throw AppError.conflict(
              'PRODUCT_NOT_FOUND',
              `Cannot restore stock for missing product "${item.productName}" (${item.sku}).`,
            );
          }
          movements.push({
            productId: item.productId,
            movementType: 'SALE_CANCEL_IN',
            quantityDelta: item.quantity,
            resultingQuantity: afterStock,
            sourceId: updated.id,
            actorStaffId: auth.userId,
            reference: updated.invoiceNumber,
            reason: reason ?? `Stock restored on cancellation of ${updated.invoiceNumber}`,
            occurredAt: now,
          });
        }
        await repo.createStockMovements(auth.businessId, movements, session);

        await repo.createAuditLog(
          {
            businessId: auth.businessId,
            staffUserId: auth.userId,
            category: 'BILLING',
            action: 'INVOICE_CANCELLED',
            entityType: 'Invoice',
            entityId: updated.id,
            details: `Cancelled invoice ${updated.invoiceNumber} and restored stock.`,
            metadata: {
              invoiceNumber: updated.invoiceNumber,
              reason,
            },
            ipAddress,
          },
          session,
        );

        return updated;
      });

      return toInvoiceDTO(cancelled);
    },
  };
};

export type InvoicesService = ReturnType<typeof createInvoicesService>;
