import { Router } from 'express';
import { createOriginCheck } from '../../middleware/originCheck';
import { createRequireAuth } from '../../middleware/requireAuth';
import { requireAnyPermission, requirePermission } from '../../middleware/requirePermission';
import { validateRequest } from '../../middleware/validate';
import type { CounterService } from '../../services/counter.service';
import type { IdempotencyService } from '../../services/idempotency.service';
import { mongooseAuthRepository, type AuthRepository } from '../auth/auth.repository';
import { createReturnsController } from './returns.controller';
import { mongooseReturnsRepository, type ReturnsRepository } from './returns.repository';
import {
  createReturnSchema,
  listRefundsQuerySchema,
  listReturnsQuerySchema,
  processRefundSchema,
  returnIdParamSchema,
} from './returns.schemas';
import { createReturnsService } from './returns.service';

export interface ReturnsRouterDeps {
  repo?: ReturnsRepository;
  authRepo?: AuthRepository;
  counterService?: CounterService;
  idempotencyService?: IdempotencyService;
  allowedOriginsProvider?: () => string[];
  now?: () => Date;
}

const buildDeps = (deps: ReturnsRouterDeps) => {
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const service = createReturnsService({
    repo: deps.repo ?? mongooseReturnsRepository,
    authRepo,
    counterService: deps.counterService,
    idempotencyService: deps.idempotencyService,
    now: deps.now,
  });
  return {
    controller: createReturnsController(service),
    requireAuth: createRequireAuth(authRepo),
    originCheck: createOriginCheck(deps.allowedOriginsProvider),
  };
};

export const createReturnsRouter = (deps: ReturnsRouterDeps = {}): Router => {
  const { controller, requireAuth, originCheck } = buildDeps(deps);
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requireAnyPermission(['billing:view_history', 'billing:cancel_adjust']),
    validateRequest({ query: listReturnsQuerySchema }),
    controller.listReturns,
  );
  router.get(
    '/:returnId',
    requireAnyPermission(['billing:view_history', 'billing:cancel_adjust']),
    validateRequest({ params: returnIdParamSchema }),
    controller.getReturn,
  );
  router.post(
    '/',
    originCheck,
    requirePermission('billing:cancel_adjust'),
    validateRequest({ body: createReturnSchema }),
    controller.createReturn,
  );
  router.post(
    '/:returnId/refunds',
    originCheck,
    requirePermission('billing:cancel_adjust'),
    validateRequest({ params: returnIdParamSchema, body: processRefundSchema }),
    controller.processRefund,
  );
  return router;
};

export const createRefundsRouter = (deps: ReturnsRouterDeps = {}): Router => {
  const { controller, requireAuth } = buildDeps(deps);
  const router = Router();
  router.use(requireAuth);
  router.get(
    '/',
    requireAnyPermission(['billing:view_history', 'billing:cancel_adjust']),
    validateRequest({ query: listRefundsQuerySchema }),
    controller.listRefunds,
  );
  return router;
};
