import { Router } from 'express';
import type { ClientSession } from 'mongoose';
import type { RunInTransactionOptions } from '../../database/transaction';
import { createOriginCheck } from '../../middleware/originCheck';
import { createRequireAuth } from '../../middleware/requireAuth';
import { requireAnyPermission, requirePermission } from '../../middleware/requirePermission';
import { validateRequest } from '../../middleware/validate';
import type { CounterService } from '../../services/counter.service';
import type { IdempotencyService } from '../../services/idempotency.service';
import { mongooseAuthRepository, type AuthRepository } from '../auth/auth.repository';
import { createStockAuditsController } from './stockAudits.controller';
import {
  mongooseStockAuditsRepository,
  type StockAuditsRepository,
} from './stockAudits.repository';
import {
  auditIdParamSchema,
  createAuditSchema,
  finalizeAuditSchema,
  listAdjustmentsQuerySchema,
  listAuditsQuerySchema,
  refreshStaleSchema,
  updateAuditSchema,
} from './stockAudits.schemas';
import { createStockAuditsService } from './stockAudits.service';

export interface StockAuditsRouterDeps {
  repo?: StockAuditsRepository;
  authRepo?: AuthRepository;
  counterService?: CounterService;
  idempotencyService?: IdempotencyService;
  allowedOriginsProvider?: () => string[];
  now?: () => Date;
  transactionRunner?: <T>(
    fn: (session: ClientSession) => Promise<T>,
    options?: RunInTransactionOptions,
  ) => Promise<T>;
}

const READ_PERMS = [
  'inventory:update_stock',
  'inventory:approve_writeoff',
  'inventory:view_reports',
] as const;

const buildDeps = (deps: StockAuditsRouterDeps) => {
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const service = createStockAuditsService({
    repo: deps.repo ?? mongooseStockAuditsRepository,
    authRepo,
    counterService: deps.counterService,
    idempotencyService: deps.idempotencyService,
    now: deps.now,
    transactionRunner: deps.transactionRunner,
  });
  return {
    controller: createStockAuditsController(service),
    requireAuth: createRequireAuth(authRepo),
    originCheck: createOriginCheck(deps.allowedOriginsProvider),
  };
};

export const createStockAuditsRouter = (deps: StockAuditsRouterDeps = {}): Router => {
  const { controller, requireAuth, originCheck } = buildDeps(deps);
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requireAnyPermission([...READ_PERMS]),
    validateRequest({ query: listAuditsQuerySchema }),
    controller.listAudits,
  );
  router.get(
    '/:auditId',
    requireAnyPermission([...READ_PERMS]),
    validateRequest({ params: auditIdParamSchema }),
    controller.getAudit,
  );
  router.post(
    '/',
    originCheck,
    requirePermission('inventory:update_stock'),
    validateRequest({ body: createAuditSchema }),
    controller.createAudit,
  );
  router.patch(
    '/:auditId',
    originCheck,
    requirePermission('inventory:update_stock'),
    validateRequest({ params: auditIdParamSchema, body: updateAuditSchema }),
    controller.updateDraftAudit,
  );
  router.post(
    '/:auditId/refresh-stale',
    originCheck,
    requirePermission('inventory:update_stock'),
    validateRequest({ params: auditIdParamSchema, body: refreshStaleSchema }),
    controller.refreshStaleItems,
  );
  router.post(
    '/:auditId/finalize',
    originCheck,
    requirePermission('inventory:approve_writeoff'),
    validateRequest({ params: auditIdParamSchema, body: finalizeAuditSchema }),
    controller.finalizeAudit,
  );
  router.post(
    '/:auditId/cancel',
    originCheck,
    requirePermission('inventory:update_stock'),
    validateRequest({ params: auditIdParamSchema }),
    controller.cancelAudit,
  );
  return router;
};

export const createStockAdjustmentsRouter = (deps: StockAuditsRouterDeps = {}): Router => {
  const { controller, requireAuth } = buildDeps(deps);
  const router = Router();
  router.use(requireAuth);
  router.get(
    '/',
    requireAnyPermission([...READ_PERMS]),
    validateRequest({ query: listAdjustmentsQuerySchema }),
    controller.listAdjustments,
  );
  return router;
};
