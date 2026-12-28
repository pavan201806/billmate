import { Router } from 'express';
import { createOriginCheck } from '../../middleware/originCheck';
import { createRequireAuth } from '../../middleware/requireAuth';
import { requirePermission } from '../../middleware/requirePermission';
import { validateRequest } from '../../middleware/validate';
import type { CounterService } from '../../services/counter.service';
import type { IdempotencyService } from '../../services/idempotency.service';
import { mongooseAuthRepository, type AuthRepository } from '../auth/auth.repository';
import { createPaymentsController } from './payments.controller';
import { mongoosePaymentsRepository, type PaymentsRepository } from './payments.repository';
import {
  createPaymentSchema,
  listPaymentsQuerySchema,
  paymentIdParamSchema,
} from './payments.schemas';
import { createPaymentsService } from './payments.service';

export interface PaymentsRouterDeps {
  repo?: PaymentsRepository;
  authRepo?: AuthRepository;
  counterService?: CounterService;
  idempotencyService?: IdempotencyService;
  allowedOriginsProvider?: () => string[];
  now?: () => Date;
}

const buildDeps = (deps: PaymentsRouterDeps) => {
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const service = createPaymentsService({
    repo: deps.repo ?? mongoosePaymentsRepository,
    authRepo,
    counterService: deps.counterService,
    idempotencyService: deps.idempotencyService,
    now: deps.now,
  });
  return {
    controller: createPaymentsController(service),
    requireAuth: createRequireAuth(authRepo),
    originCheck: createOriginCheck(deps.allowedOriginsProvider),
  };
};

export const createPaymentsRouter = (deps: PaymentsRouterDeps = {}): Router => {
  const { controller, requireAuth, originCheck } = buildDeps(deps);
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requirePermission('payments:record'),
    validateRequest({ query: listPaymentsQuerySchema }),
    controller.listPayments,
  );
  router.get(
    '/:paymentId',
    requirePermission('payments:record'),
    validateRequest({ params: paymentIdParamSchema }),
    controller.getPayment,
  );
  router.post(
    '/',
    originCheck,
    requirePermission('payments:record'),
    validateRequest({ body: createPaymentSchema }),
    controller.createPayment,
  );
  return router;
};

export const createCollectionsRouter = (deps: PaymentsRouterDeps = {}): Router => {
  const { controller, requireAuth } = buildDeps(deps);
  const router = Router();
  router.use(requireAuth);
  router.get('/summary', requirePermission('payments:record'), controller.getCollectionsSummary);
  return router;
};
