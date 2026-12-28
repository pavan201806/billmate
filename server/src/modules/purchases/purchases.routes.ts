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
import { createPurchasesController } from './purchases.controller';
import { mongoosePurchasesRepository, type PurchasesRepository } from './purchases.repository';
import {
  createPurchaseSchema,
  listPurchasesQuerySchema,
  purchaseIdParamSchema,
  receivePurchaseSchema,
} from './purchases.schemas';
import { createPurchasesService } from './purchases.service';

export interface PurchasesRouterDeps {
  repo?: PurchasesRepository;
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

export const createPurchasesRouter = (deps: PurchasesRouterDeps = {}): Router => {
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const service = createPurchasesService({
    repo: deps.repo ?? mongoosePurchasesRepository,
    authRepo,
    counterService: deps.counterService,
    idempotencyService: deps.idempotencyService,
    now: deps.now,
    transactionRunner: deps.transactionRunner,
  });
  const controller = createPurchasesController(service);
  const requireAuth = createRequireAuth(authRepo);
  const originCheck = createOriginCheck(deps.allowedOriginsProvider);

  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requireAnyPermission(['inventory:update_stock', 'inventory:manage_products']),
    validateRequest({ query: listPurchasesQuerySchema }),
    controller.listPurchases,
  );
  router.get(
    '/:purchaseId',
    requireAnyPermission(['inventory:update_stock', 'inventory:manage_products']),
    validateRequest({ params: purchaseIdParamSchema }),
    controller.getPurchase,
  );
  router.post(
    '/',
    originCheck,
    requireAnyPermission(['inventory:update_stock', 'inventory:manage_products']),
    validateRequest({ body: createPurchaseSchema }),
    controller.createPurchase,
  );
  router.post(
    '/:purchaseId/receive',
    originCheck,
    requirePermission('inventory:update_stock'),
    validateRequest({ params: purchaseIdParamSchema, body: receivePurchaseSchema }),
    controller.receivePurchase,
  );
  router.post(
    '/:purchaseId/cancel',
    originCheck,
    requireAnyPermission(['inventory:update_stock', 'inventory:manage_products']),
    validateRequest({ params: purchaseIdParamSchema }),
    controller.cancelPurchase,
  );

  return router;
};
