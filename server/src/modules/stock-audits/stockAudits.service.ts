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
import { getIndianFinancialYearPeriod } from '../../utils/billing';
import { mongooseAuthRepository, type AuthRepository } from '../auth/auth.repository';
import {
  mongooseStockAuditsRepository,
  type AuditDashboardSummary,
  type StockAdjustmentDTO,
  type StockAuditDTO,
  type StockAuditItemDTO,
  type StockAuditRecord,
  type StockAuditsRepository,
} from './stockAudits.repository';
import type {
  CreateAuditBody,
  FinalizeAuditBody,
  ListAdjustmentsQuery,
  ListAuditsQuery,
  RefreshStaleBody,
  UpdateAuditBody,
} from './stockAudits.schemas';

export interface StockAuditsServiceDeps {
  repo?: StockAuditsRepository;
  authRepo?: AuthRepository;
  counterService?: CounterService;
  idempotencyService?: IdempotencyService;
  now?: () => Date;
  transactionRunner?: <T>(
    fn: (session: ClientSession) => Promise<T>,
    options?: RunInTransactionOptions,
  ) => Promise<T>;
}

const toAuditDTO = (r: StockAuditRecord): StockAuditDTO => ({
  id: r.id,
  auditReference: r.auditReference,
  ...(r.title ? { title: r.title } : {}),
  auditDate: r.auditDate,
  status: r.status,
  ...(r.notes ? { notes: r.notes } : {}),
  items: r.items,
  adjustments: r.adjustments,
  createdBy: r.createdBy,
  ...(r.completedBy ? { completedBy: r.completedBy } : {}),
  ...(r.completedAt ? { completedAt: r.completedAt } : {}),
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
});

export const createStockAuditsService = (deps: StockAuditsServiceDeps = {}) => {
  const repo = deps.repo ?? mongooseStockAuditsRepository;
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const counters = deps.counterService ?? defaultCounterService;
  const idempotency = deps.idempotencyService ?? defaultIdempotencyService;
  const nowFn = deps.now ?? (() => new Date());
  const runTx = deps.transactionRunner ?? runInTransaction;

  return {
    async listAudits(
      auth: AuthContext,
      query: ListAuditsQuery,
    ): Promise<{
      items: StockAuditDTO[];
      pagination: { page: number; limit: number; totalItems: number; totalPages: number };
      summary: AuditDashboardSummary;
    }> {
      const res = await repo.listAudits(auth.businessId, query);
      return {
        items: res.items.map(toAuditDTO),
        pagination: {
          page: query.page,
          limit: query.limit,
          totalItems: res.totalItems,
          totalPages: Math.max(1, Math.ceil(res.totalItems / query.limit)),
        },
        summary: res.summary,
      };
    },

    async getAuditById(auth: AuthContext, auditId: string): Promise<StockAuditDTO> {
      const doc = await repo.findAuditById(auth.businessId, auditId);
      if (!doc) throw AppError.notFound('AUDIT_NOT_FOUND', 'Stock audit not found.');
      return toAuditDTO(doc);
    },

    async listAdjustments(
      auth: AuthContext,
      query: ListAdjustmentsQuery,
    ): Promise<{
      items: StockAdjustmentDTO[];
      pagination: { page: number; limit: number; totalItems: number; totalPages: number };
    }> {
      const res = await repo.listAdjustments(auth.businessId, query);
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

    async createAudit(
      auth: AuthContext,
      input: CreateAuditBody,
      ipAddress: string,
    ): Promise<StockAuditDTO> {
      const actor = await authRepo.findStaffUserById(auth.businessId, auth.userId);
      const createdByName = actor?.fullName ?? 'Staff';

      const created = await runTx(async (session) => {
        const now = nowFn();
        const fyPeriod = getIndianFinancialYearPeriod(now);
        const dedup = new Map<string, StockAuditItemDTO>();

        for (const item of input.items) {
          const product = await repo.findProductById(auth.businessId, item.productId, session);
          if (!product) {
            throw AppError.notFound('PRODUCT_NOT_FOUND', 'One or more products were not found.');
          }
          if (product.status !== 'ACTIVE') {
            throw AppError.badRequest(
              'PRODUCT_INACTIVE',
              `Archived product "${product.name}" cannot be added to an audit.`,
            );
          }
          dedup.set(product.id, {
            productId: product.id,
            productName: product.name,
            sku: product.sku,
            unit: product.unit,
            systemQuantity: product.availableStock,
            physicalQuantity: item.physicalQuantity,
          });
        }

        const { seq } = await counters.nextSequence(auth.businessId, 'AUDIT', {
          period: fyPeriod,
          session,
        });
        const auditReference = formatDocumentReference('AUD', fyPeriod, seq, 4);

        const doc = await repo.createAudit(
          auth.businessId,
          {
            auditReference,
            title: input.title,
            auditDate: input.auditDate,
            notes: input.notes,
            items: Array.from(dedup.values()),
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
            action: 'STOCK_AUDIT_CREATED',
            entityType: 'StockAudit',
            entityId: doc.id,
            details: `Created draft stock audit ${auditReference} with ${doc.items.length} products.`,
            metadata: { auditReference, itemCount: doc.items.length },
            ipAddress,
          },
          session,
        );

        return doc;
      });

      return toAuditDTO(created);
    },

    async updateDraftAudit(
      auth: AuthContext,
      auditId: string,
      input: UpdateAuditBody,
    ): Promise<StockAuditDTO> {
      const current = await repo.findAuditById(auth.businessId, auditId);
      if (!current) throw AppError.notFound('AUDIT_NOT_FOUND', 'Stock audit not found.');
      if (current.status !== 'DRAFT') {
        throw AppError.conflict('AUDIT_NOT_EDITABLE', 'Only Draft stock audits can be edited.');
      }

      const nextItems = current.items.map((item) => {
        if (Object.prototype.hasOwnProperty.call(input.counts, item.productId)) {
          return { ...item, physicalQuantity: input.counts[item.productId] };
        }
        return item;
      });

      const updated = await repo.updateDraftAudit(auth.businessId, auditId, {
        auditDate: input.auditDate,
        title: input.title,
        notes: input.notes,
        items: nextItems,
      });
      if (!updated) {
        throw AppError.conflict('AUDIT_NOT_EDITABLE', 'Audit state changed before save.');
      }
      return toAuditDTO(updated);
    },

    async refreshStaleItems(
      auth: AuthContext,
      auditId: string,
      input: RefreshStaleBody,
    ): Promise<StockAuditDTO> {
      const current = await repo.findAuditById(auth.businessId, auditId);
      if (!current) throw AppError.notFound('AUDIT_NOT_FOUND', 'Stock audit not found.');
      if (current.status !== 'DRAFT') {
        throw AppError.conflict(
          'AUDIT_NOT_EDITABLE',
          'Only Draft stock audits can refresh snapshots.',
        );
      }

      const targetIds = input.productIds ? new Set(input.productIds) : null;
      const nextItems: StockAuditItemDTO[] = [];
      for (const item of current.items) {
        const shouldCheck = !targetIds || targetIds.has(item.productId);
        if (!shouldCheck) {
          nextItems.push(item);
          continue;
        }
        const live = await repo.findProductById(auth.businessId, item.productId);
        if (live && live.availableStock !== item.systemQuantity) {
          // Update snapshot to live stock and CLEAR physicalQuantity so user recounts!
          nextItems.push({
            ...item,
            systemQuantity: live.availableStock,
            physicalQuantity: null,
          });
        } else {
          // Preserve unaffected product count intact.
          nextItems.push(item);
        }
      }

      const updated = await repo.updateDraftAudit(auth.businessId, auditId, { items: nextItems });
      if (!updated) {
        throw AppError.conflict('AUDIT_NOT_EDITABLE', 'Audit state changed before refresh.');
      }
      return toAuditDTO(updated);
    },

    async finalizeAudit(
      auth: AuthContext,
      auditId: string,
      input: FinalizeAuditBody,
      idempotencyKey: string,
      ipAddress: string,
    ): Promise<{ audit: StockAuditDTO; replayed: boolean; statusCode: number }> {
      const actor = await authRepo.findStaffUserById(auth.businessId, auth.userId);
      const appliedByName = actor?.fullName ?? 'Staff';

      const outcome = await idempotency.executeInTransaction({
        businessId: auth.businessId,
        staffUserId: auth.userId,
        key: idempotencyKey,
        operation: `POST:/api/v1/stock-audits/${auditId}/finalize`,
        payload: { auditId, ...input },
        handler: async (session) => {
          const current = await repo.findAuditById(auth.businessId, auditId, session);
          if (!current) throw AppError.notFound('AUDIT_NOT_FOUND', 'Stock audit not found.');
          if (current.status === 'COMPLETED') {
            throw AppError.conflict('AUDIT_ALREADY_COMPLETED', 'This audit is already completed.');
          }
          if (current.status === 'CANCELLED') {
            throw AppError.conflict('AUDIT_CANCELLED', 'Cancelled audits cannot be finalized.');
          }

          const uncounted = current.items.filter((i) => i.physicalQuantity === null);
          if (uncounted.length > 0) {
            throw AppError.badRequest(
              'INCOMPLETE_AUDIT_COUNTS',
              `Enter physical counts for all selected products before finalizing (${uncounted.length} remaining).`,
            );
          }

          // Revalidate ALL selected products against their captured snapshots BEFORE any write!
          const stale: Array<{
            productId: string;
            sku: string;
            name: string;
            snapshotQuantity: number;
            currentQuantity: number;
          }> = [];
          const diffs: Array<{ item: StockAuditItemDTO; diff: number; physical: number }> = [];

          for (const item of current.items) {
            const live = await repo.findProductById(auth.businessId, item.productId, session);
            if (!live) {
              throw AppError.conflict(
                'PRODUCT_NOT_FOUND',
                `Product "${item.productName}" (${item.sku}) no longer exists.`,
              );
            }
            if (live.status !== 'ACTIVE') {
              throw AppError.conflict(
                'PRODUCT_INACTIVE',
                `Product "${item.productName}" (${item.sku}) is archived and cannot be adjusted.`,
              );
            }
            if (live.availableStock !== item.systemQuantity) {
              stale.push({
                productId: item.productId,
                sku: item.sku,
                name: item.productName,
                snapshotQuantity: item.systemQuantity,
                currentQuantity: live.availableStock,
              });
              continue;
            }
            const physical = item.physicalQuantity!;
            const diff = physical - item.systemQuantity;
            if (diff !== 0) {
              diffs.push({ item, diff, physical });
            }
          }

          if (stale.length > 0) {
            throw new AppError(
              409,
              'STALE_STOCK_SNAPSHOT',
              `Inventory changed for ${stale.length} product(s) after the audit snapshot was created. Refresh affected items and recount before finalizing.`,
              { affected: stale },
            );
          }

          const now = nowFn();
          const completed = await repo.completeAuditAtomic(
            auth.businessId,
            current.id,
            auth.userId,
            appliedByName,
            now,
            session,
          );
          if (!completed) {
            throw AppError.conflict(
              'AUDIT_ALREADY_COMPLETED',
              'Audit state changed before finalization completed.',
            );
          }

          const adjustmentEntries = [];
          const movementEntries = [];

          for (const { item, diff, physical } of diffs) {
            const afterStock = await repo.applyProductDeltaAtomic(
              auth.businessId,
              item.productId,
              item.systemQuantity,
              diff,
              session,
            );
            if (afterStock === null || afterStock < 0) {
              throw AppError.conflict(
                'STALE_STOCK_SNAPSHOT',
                `Stock changed concurrently for "${item.productName}". Please refresh and recount.`,
              );
            }
            adjustmentEntries.push({
              auditId: current.id,
              auditReference: current.auditReference,
              productId: item.productId,
              productName: item.productName,
              sku: item.sku,
              unit: item.unit,
              systemQtyBefore: item.systemQuantity,
              physicalQuantity: physical,
              difference: diff,
              systemQtyAfter: afterStock,
              adjustmentDate: input.adjustmentDate,
              reason: input.reason,
              appliedBy: auth.userId,
              appliedByName,
            });
            movementEntries.push({
              productId: item.productId,
              quantityDelta: diff,
              resultingQuantity: afterStock,
              sourceId: current.id,
              actorStaffId: auth.userId,
              reference: current.auditReference,
              reason: input.reason ?? `Physical audit reconciliation (${current.auditReference})`,
              occurredAt: now,
            });
          }

          const createdAdjustments = await repo.createAdjustments(
            auth.businessId,
            adjustmentEntries,
            session,
          );
          await repo.createAuditMovements(auth.businessId, movementEntries, session);

          await repo.createAuditLog(
            {
              businessId: auth.businessId,
              staffUserId: auth.userId,
              category: 'INVENTORY',
              action: 'STOCK_AUDIT_FINALIZED',
              entityType: 'StockAudit',
              entityId: completed.id,
              details: `Finalized audit ${completed.auditReference} with ${createdAdjustments.length} adjustment(s).`,
              metadata: {
                auditReference: completed.auditReference,
                adjustmentCount: createdAdjustments.length,
              },
              ipAddress,
            },
            session,
          );

          return {
            statusCode: 200,
            body: toAuditDTO({
              ...completed,
              adjustments: createdAdjustments,
            }) as unknown as Record<string, unknown>,
          };
        },
      });

      return {
        audit: outcome.body as unknown as StockAuditDTO,
        replayed: outcome.replayed,
        statusCode: outcome.statusCode,
      };
    },

    async cancelAudit(
      auth: AuthContext,
      auditId: string,
      ipAddress: string,
    ): Promise<StockAuditDTO> {
      const cancelled = await runTx(async (session) => {
        const current = await repo.findAuditById(auth.businessId, auditId, session);
        if (!current) throw AppError.notFound('AUDIT_NOT_FOUND', 'Stock audit not found.');
        if (current.status !== 'DRAFT') {
          throw AppError.conflict(
            'AUDIT_NOT_CANCELLABLE',
            'Only Draft stock audits can be cancelled.',
          );
        }
        const updated = await repo.cancelAuditAtomic(
          auth.businessId,
          auditId,
          auth.userId,
          nowFn(),
          session,
        );
        if (!updated) {
          throw AppError.conflict('AUDIT_NOT_CANCELLABLE', 'Audit state changed before cancel.');
        }
        await repo.createAuditLog(
          {
            businessId: auth.businessId,
            staffUserId: auth.userId,
            category: 'INVENTORY',
            action: 'STOCK_AUDIT_CANCELLED',
            entityType: 'StockAudit',
            entityId: updated.id,
            details: `Cancelled draft stock audit ${updated.auditReference}.`,
            ipAddress,
          },
          session,
        );
        return updated;
      });
      return toAuditDTO(cancelled);
    },
  };
};

export type StockAuditsService = ReturnType<typeof createStockAuditsService>;
