import type { InvoicePaymentStatus } from '../../models';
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
import { mongooseAuthRepository, type AuthRepository } from '../auth/auth.repository';
import {
  mongoosePaymentsRepository,
  type CollectionsSummaryDTO,
  type PaymentAllocationDTO,
  type PaymentDTO,
  type PaymentInvoiceSnapshot,
  type PaymentRecord,
  type PaymentsRepository,
} from './payments.repository';
import type { CreatePaymentBody, ListPaymentsQuery } from './payments.schemas';

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface ListPaymentsResponse {
  items: PaymentDTO[];
  pagination: PaginationMeta;
}

export interface CreatePaymentResult {
  payment: PaymentDTO;
  updatedInvoices: Array<{
    id: string;
    invoiceNumber: string;
    amountPaidPaise: number;
    effectiveBalanceDuePaise: number;
    paymentStatus: InvoicePaymentStatus;
  }>;
}

export interface PaymentsServiceDeps {
  repo?: PaymentsRepository;
  authRepo?: AuthRepository;
  counterService?: CounterService;
  idempotencyService?: IdempotencyService;
  now?: () => Date;
}

const toPaymentDTO = (record: PaymentRecord): PaymentDTO => ({
  id: record.id,
  receiptReference: record.receiptReference,
  customerId: record.customerId,
  customerSnapshot: record.customerSnapshot,
  amountPaise: record.amountPaise,
  paymentMethod: record.paymentMethod,
  paymentDate: record.paymentDate,
  paidAt: record.paidAt,
  ...(record.transactionReference ? { transactionReference: record.transactionReference } : {}),
  ...(record.notes ? { notes: record.notes } : {}),
  recordedBy: record.recordedBy,
  recordedByName: record.recordedByName,
  status: record.status,
  allocations: record.allocations,
  createdAt: record.createdAt,
});

export const derivePaymentStatus = (
  amountPaidPaise: number,
  effectiveBalanceDuePaise: number,
): InvoicePaymentStatus => {
  if (effectiveBalanceDuePaise <= 0) return 'PAID';
  if (amountPaidPaise > 0) return 'PARTIAL';
  return 'PENDING';
};

export interface InitialPaymentReceiptDTO {
  id: string;
  receiptReference: string;
  amountPaise: number;
  paymentMethod: CreatePaymentBody['paymentMethod'];
  paymentDate: string;
  transactionReference?: string;
}

/**
 * Transaction-aware helper shared with `invoices.service.ts` to record an initial
 * payment against a newly created invoice inside the caller's existing MongoDB session.
 * Never opens a nested transaction or separate idempotency lease.
 */
export const recordInitialPaymentInSession = async (params: {
  paymentsRepo: PaymentsRepository;
  counters: CounterService;
  businessId: string;
  actorUserId: string;
  recordedByName: string;
  ipAddress: string;
  now: Date;
  fyPeriod: string;
  invoice: {
    id: string;
    invoiceNumber: string;
    customerId: string | null;
    customerSnapshot: PaymentInvoiceSnapshot['customerSnapshot'];
    grandTotalPaise: number;
    amountPaidPaise: number;
    returnedCreditPaise: number;
  };
  initialPayment: {
    amountPaise: number;
    paymentMethod: CreatePaymentBody['paymentMethod'];
    paymentDate: string;
    transactionReference?: string;
    notes?: string;
  };
  session: Parameters<PaymentsRepository['createPayment']>[2];
}): Promise<{
  receipt: InitialPaymentReceiptDTO;
  amountPaidPaise: number;
  effectiveBalanceDuePaise: number;
  paymentStatus: InvoicePaymentStatus;
}> => {
  const {
    paymentsRepo,
    counters,
    businessId,
    actorUserId,
    recordedByName,
    ipAddress,
    now,
    fyPeriod,
    invoice,
    initialPayment,
    session,
  } = params;

  const effectiveCollectible = Math.max(0, invoice.grandTotalPaise - invoice.returnedCreditPaise);
  if (effectiveCollectible <= 0) {
    throw AppError.conflict(
      'INVOICE_ALREADY_PAID',
      `Invoice ${invoice.invoiceNumber} has no balance due.`,
    );
  }
  if (initialPayment.amountPaise <= 0) {
    throw AppError.badRequest(
      'INVALID_PAYMENT_AMOUNT',
      'Initial payment amount must be greater than zero.',
    );
  }
  if (initialPayment.amountPaise > effectiveCollectible) {
    throw AppError.badRequest(
      'PAYMENT_EXCEEDS_TOTAL',
      `Initial payment (${initialPayment.amountPaise} paise) cannot exceed the invoice grand total (${effectiveCollectible} paise).`,
    );
  }

  const nextAmountPaidPaise = initialPayment.amountPaise;
  const nextEffectiveBalanceDuePaise = Math.max(0, effectiveCollectible - nextAmountPaidPaise);
  const nextPaymentStatus = derivePaymentStatus(nextAmountPaidPaise, nextEffectiveBalanceDuePaise);

  const { seq } = await counters.nextSequence(businessId, 'PAYMENT', {
    period: fyPeriod,
    session,
  });
  const receiptReference = formatDocumentReference('REC', fyPeriod, seq, 4);

  const paymentBase = await paymentsRepo.createPayment(
    businessId,
    {
      receiptReference,
      customerId: invoice.customerId,
      customerSnapshot: invoice.customerSnapshot,
      amountPaise: initialPayment.amountPaise,
      paymentMethod: initialPayment.paymentMethod,
      paymentDate: initialPayment.paymentDate,
      paidAt: now,
      transactionReference: initialPayment.transactionReference,
      notes: initialPayment.notes,
      recordedBy: actorUserId,
      recordedByName,
    },
    session,
  );

  await paymentsRepo.createAllocations(
    businessId,
    paymentBase.id,
    [{ invoiceId: invoice.id, allocatedAmountPaise: initialPayment.amountPaise }],
    session,
  );

  const updated = await paymentsRepo.updateInvoicePaymentSummaryAtomic(
    businessId,
    invoice.id,
    invoice.amountPaidPaise,
    invoice.returnedCreditPaise,
    nextAmountPaidPaise,
    nextEffectiveBalanceDuePaise,
    nextPaymentStatus,
    session,
  );
  if (!updated) {
    throw AppError.conflict(
      'CONCURRENT_PAYMENT_CONFLICT',
      `Invoice ${invoice.invoiceNumber} changed while recording initial payment.`,
    );
  }

  await paymentsRepo.createAuditLog(
    {
      businessId,
      staffUserId: actorUserId,
      category: 'PAYMENT',
      action: 'PAYMENT_RECORDED',
      entityType: 'Payment',
      entityId: paymentBase.id,
      details: `Recorded initial checkout payment ${receiptReference} (${initialPayment.amountPaise} paise) via ${initialPayment.paymentMethod} for ${invoice.invoiceNumber}.`,
      metadata: {
        receiptReference,
        amountPaise: initialPayment.amountPaise,
        paymentMethod: initialPayment.paymentMethod,
        invoiceNumbers: [invoice.invoiceNumber],
        source: 'atomic_checkout',
      },
      ipAddress,
    },
    session,
  );

  return {
    receipt: {
      id: paymentBase.id,
      receiptReference,
      amountPaise: initialPayment.amountPaise,
      paymentMethod: initialPayment.paymentMethod,
      paymentDate: initialPayment.paymentDate,
      ...(initialPayment.transactionReference
        ? { transactionReference: initialPayment.transactionReference }
        : {}),
    },
    amountPaidPaise: updated.amountPaidPaise,
    effectiveBalanceDuePaise: updated.effectiveBalanceDuePaise,
    paymentStatus: updated.paymentStatus,
  };
};

export const createPaymentsService = (deps: PaymentsServiceDeps = {}) => {
  const repo = deps.repo ?? mongoosePaymentsRepository;
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const counters = deps.counterService ?? defaultCounterService;
  const idempotency = deps.idempotencyService ?? defaultIdempotencyService;
  const nowFn = deps.now ?? (() => new Date());

  return {
    async listPayments(auth: AuthContext, query: ListPaymentsQuery): Promise<ListPaymentsResponse> {
      const result = await repo.listPayments(auth.businessId, query);
      return {
        items: result.items.map(toPaymentDTO),
        pagination: {
          page: query.page,
          limit: query.limit,
          totalItems: result.totalItems,
          totalPages: Math.max(1, Math.ceil(result.totalItems / query.limit)),
        },
      };
    },

    async getPaymentById(auth: AuthContext, paymentId: string): Promise<PaymentDTO> {
      const record = await repo.findPaymentById(auth.businessId, paymentId);
      if (!record) {
        throw AppError.notFound('PAYMENT_NOT_FOUND', 'Payment receipt not found.');
      }
      return toPaymentDTO(record);
    },

    async getCollectionsSummary(auth: AuthContext): Promise<CollectionsSummaryDTO> {
      return repo.getCollectionsSummary(auth.businessId);
    },

    async createPayment(
      auth: AuthContext,
      input: CreatePaymentBody,
      idempotencyKey: string,
      ipAddress: string,
    ): Promise<{ result: CreatePaymentResult; replayed: boolean; statusCode: number }> {
      const actor = await authRepo.findStaffUserById(auth.businessId, auth.userId);
      const recordedByName = actor?.fullName ?? 'Staff';

      const execResult = await idempotency.executeInTransaction({
        businessId: auth.businessId,
        staffUserId: auth.userId,
        key: idempotencyKey,
        operation: 'POST:/api/v1/payments',
        payload: {
          amountPaise: input.amountPaise,
          paymentMethod: input.paymentMethod,
          paymentDate: input.paymentDate,
          transactionReference: input.transactionReference ?? '',
          notes: input.notes ?? '',
          allocations: input.allocations,
        },
        handler: async (session) => {
          const now = nowFn();
          const fyPeriod = getIndianFinancialYearPeriod(now);

          // 1. Load every target invoice and verify tenant scope, eligibility & customer consistency.
          const resolved: Array<{
            invoice: PaymentInvoiceSnapshot;
            allocatedAmountPaise: number;
            authoritativePaidPaise: number;
            nextAmountPaidPaise: number;
            nextEffectiveBalanceDuePaise: number;
            nextPaymentStatus: InvoicePaymentStatus;
          }> = [];

          let sharedCustomerKey: string | null = null;
          let paymentCustomer: PaymentInvoiceSnapshot | null = null;

          for (const alloc of input.allocations) {
            const invoice = await repo.findInvoiceForPayment(
              auth.businessId,
              alloc.invoiceId,
              session,
            );
            if (!invoice) {
              throw AppError.notFound('INVOICE_NOT_FOUND', 'One or more invoices were not found.');
            }
            if (invoice.invoiceStatus !== 'ACTIVE') {
              throw AppError.conflict(
                'INVOICE_CANCELLED',
                `Invoice ${invoice.invoiceNumber} is cancelled and cannot accept payments.`,
              );
            }

            const custKey = invoice.customerId ?? 'WALK-IN';
            if (sharedCustomerKey === null) {
              sharedCustomerKey = custKey;
              paymentCustomer = invoice;
            } else if (sharedCustomerKey !== custKey) {
              throw AppError.badRequest(
                'CUSTOMER_MISMATCH',
                'All invoices in a single payment allocation must belong to the same customer.',
              );
            }

            // Recompute authoritative paid total from immutable payment_allocations ledger.
            const authoritativePaidPaise = await repo.sumAllocatedForInvoice(
              auth.businessId,
              invoice.id,
              session,
            );
            const effectiveCollectible = Math.max(
              0,
              invoice.grandTotalPaise - invoice.returnedCreditPaise,
            );
            const effectiveDue = Math.max(0, effectiveCollectible - authoritativePaidPaise);

            if (effectiveDue <= 0) {
              throw AppError.conflict(
                'INVOICE_ALREADY_PAID',
                `Invoice ${invoice.invoiceNumber} has no remaining balance due.`,
              );
            }
            if (alloc.amountPaise > effectiveDue) {
              throw AppError.conflict(
                'PAYMENT_EXCEEDS_BALANCE',
                `Allocation for invoice ${invoice.invoiceNumber} (${alloc.amountPaise} paise) exceeds remaining balance (${effectiveDue} paise).`,
              );
            }

            const nextAmountPaidPaise = authoritativePaidPaise + alloc.amountPaise;
            const nextEffectiveBalanceDuePaise = Math.max(
              0,
              effectiveCollectible - nextAmountPaidPaise,
            );
            const nextPaymentStatus = derivePaymentStatus(
              nextAmountPaidPaise,
              nextEffectiveBalanceDuePaise,
            );

            resolved.push({
              invoice,
              allocatedAmountPaise: alloc.amountPaise,
              authoritativePaidPaise,
              nextAmountPaidPaise,
              nextEffectiveBalanceDuePaise,
              nextPaymentStatus,
            });
          }

          // 2. Allocate sequential business-scoped payment receipt reference.
          const { seq } = await counters.nextSequence(auth.businessId, 'PAYMENT', {
            period: fyPeriod,
            session,
          });
          const receiptReference = formatDocumentReference('REC', fyPeriod, seq, 4);

          const customerSource = paymentCustomer!;
          const paymentBase = await repo.createPayment(
            auth.businessId,
            {
              receiptReference,
              customerId: customerSource.customerId,
              customerSnapshot: customerSource.customerSnapshot,
              amountPaise: input.amountPaise,
              paymentMethod: input.paymentMethod,
              paymentDate: input.paymentDate,
              paidAt: now,
              transactionReference: input.transactionReference,
              notes: input.notes,
              recordedBy: auth.userId,
              recordedByName,
            },
            session,
          );

          // 3. Insert immutable payment_allocations entries.
          await repo.createAllocations(
            auth.businessId,
            paymentBase.id,
            resolved.map((r) => ({
              invoiceId: r.invoice.id,
              allocatedAmountPaise: r.allocatedAmountPaise,
            })),
            session,
          );

          // 4. Optimistically update cached Invoice summaries inside the same transaction.
          const updatedInvoices: CreatePaymentResult['updatedInvoices'] = [];
          for (const r of resolved) {
            const updated = await repo.updateInvoicePaymentSummaryAtomic(
              auth.businessId,
              r.invoice.id,
              r.invoice.amountPaidPaise,
              r.invoice.returnedCreditPaise,
              r.nextAmountPaidPaise,
              r.nextEffectiveBalanceDuePaise,
              r.nextPaymentStatus,
              session,
            );
            if (!updated) {
              throw AppError.conflict(
                'CONCURRENT_PAYMENT_CONFLICT',
                `Invoice ${r.invoice.invoiceNumber} changed concurrently. Please refresh and retry.`,
              );
            }
            updatedInvoices.push({
              id: updated.id,
              invoiceNumber: updated.invoiceNumber,
              amountPaidPaise: updated.amountPaidPaise,
              effectiveBalanceDuePaise: updated.effectiveBalanceDuePaise,
              paymentStatus: updated.paymentStatus,
            });
          }

          const allocationDTOs: PaymentAllocationDTO[] = resolved.map((r) => ({
            invoiceId: r.invoice.id,
            invoiceNumber: r.invoice.invoiceNumber,
            allocatedAmountPaise: r.allocatedAmountPaise,
          }));

          const paymentDTO = toPaymentDTO({
            ...paymentBase,
            allocations: allocationDTOs,
          });

          await repo.createAuditLog(
            {
              businessId: auth.businessId,
              staffUserId: auth.userId,
              category: 'PAYMENT',
              action: 'PAYMENT_RECORDED',
              entityType: 'Payment',
              entityId: paymentBase.id,
              details: `Recorded payment ${receiptReference} (${input.amountPaise} paise) via ${input.paymentMethod}.`,
              metadata: {
                receiptReference,
                amountPaise: input.amountPaise,
                paymentMethod: input.paymentMethod,
                invoiceNumbers: allocationDTOs.map((a) => a.invoiceNumber),
              },
              ipAddress,
            },
            session,
          );

          return {
            statusCode: 201,
            body: {
              payment: paymentDTO,
              updatedInvoices,
            } as unknown as Record<string, unknown>,
          };
        },
      });

      return {
        result: execResult.body as unknown as CreatePaymentResult,
        replayed: execResult.replayed,
        statusCode: execResult.replayed ? 200 : execResult.statusCode,
      };
    },
  };
};

export type PaymentsService = ReturnType<typeof createPaymentsService>;
