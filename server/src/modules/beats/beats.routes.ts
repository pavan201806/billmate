import { Router } from 'express';
import type { ClientSession } from 'mongoose';
import type { RunInTransactionOptions } from '../../database/transaction';
import { createOriginCheck } from '../../middleware/originCheck';
import { createRequireAuth } from '../../middleware/requireAuth';
import { requireAnyPermission, requirePermission } from '../../middleware/requirePermission';
import { validateRequest } from '../../middleware/validate';
import type { CounterService } from '../../services/counter.service';
import type { PermissionCode } from '../../types/auth';
import { mongooseAuthRepository, type AuthRepository } from '../auth/auth.repository';
import { createBeatsController } from './beats.controller';
import { mongooseBeatsRepository, type BeatsRepository } from './beats.repository';
import {
  beatIdParamSchema,
  beatOptionsQuerySchema,
  createBeatSchema,
  listBeatsQuerySchema,
  updateBeatSchema,
  updateBeatStatusSchema,
} from './beats.schemas';
import { createBeatsService } from './beats.service';

export interface BeatsRouterDeps {
  repo?: BeatsRepository;
  authRepo?: AuthRepository;
  counterService?: CounterService;
  allowedOriginsProvider?: () => string[];
  transactionRunner?: <T>(
    fn: (session: ClientSession) => Promise<T>,
    options?: RunInTransactionOptions,
  ) => Promise<T>;
}

const READ_BEAT_PERMISSIONS: readonly PermissionCode[] = [
  'billing:create',
  'payments:record',
  'billing:view_history',
  'reports:export',
];

export const createBeatsRouter = (deps: BeatsRouterDeps = {}): Router => {
  const repo = deps.repo ?? mongooseBeatsRepository;
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const service = createBeatsService({
    repo,
    counterService: deps.counterService,
    transactionRunner: deps.transactionRunner,
  });
  const controller = createBeatsController(service);
  const requireAuth = createRequireAuth(authRepo);
  const originCheck = createOriginCheck(deps.allowedOriginsProvider);

  const router = Router();
  router.use(requireAuth);

  // Static routes registered before /:beatId
  router.get(
    '/options',
    requireAnyPermission(READ_BEAT_PERMISSIONS),
    validateRequest({ query: beatOptionsQuerySchema }),
    controller.listBeatOptions,
  );

  router.get(
    '/salespersons',
    requireAnyPermission(READ_BEAT_PERMISSIONS),
    controller.listSalespersonOptions,
  );

  router.get(
    '/',
    requireAnyPermission(READ_BEAT_PERMISSIONS),
    validateRequest({ query: listBeatsQuerySchema }),
    controller.listBeats,
  );

  router.get(
    '/:beatId',
    requireAnyPermission(READ_BEAT_PERMISSIONS),
    validateRequest({ params: beatIdParamSchema }),
    controller.getBeatDetail,
  );

  router.post(
    '/',
    originCheck,
    requirePermission('billing:create'),
    validateRequest({ body: createBeatSchema }),
    controller.createBeat,
  );

  router.patch(
    '/:beatId',
    originCheck,
    requirePermission('billing:create'),
    validateRequest({ params: beatIdParamSchema, body: updateBeatSchema }),
    controller.updateBeat,
  );

  router.patch(
    '/:beatId/status',
    originCheck,
    requirePermission('billing:create'),
    validateRequest({ params: beatIdParamSchema, body: updateBeatStatusSchema }),
    controller.updateBeatStatus,
  );

  return router;
};
