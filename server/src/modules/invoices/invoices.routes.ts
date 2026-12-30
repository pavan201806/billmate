import { Router } from 'express';
import type { ClientSession } from 'mongoose';
import type { RunInTransactionOptions } from '../../database/transaction';
import { createOriginCheck } from '../../middleware/originCheck';
import { createRequireAuth } from '../../middleware/requireAuth';
import { requirePermission } from '../../middleware/requirePermission';
import { validateRequest } from '../../middleware/validate';
import type { CounterService } from '../../services/counter.service';
import type { IdempotencyService } from '../../services/idempotency.service';
import { mongooseAuthRepository, type AuthRepository } from '../auth/auth.repository';
import type { PaymentsRepository } from '../payments/payments.repository';
import { createInvoicesController } from './invoices.controller';
import { mongooseInvoicesRepository, type InvoicesRepository } from './invoices.repository';
import {
  cancelInvoiceSchema,
  createInvoiceSchema,
  invoiceIdParamSchema,
  listInvoicesQuerySchema,
} from './invoices.schemas';
import { createInvoicesService } from './invoices.service';

export interface InvoicesRouterDeps {
  repo?: InvoicesRepository;
  paymentsRepo?: PaymentsRepository;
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

export const createInvoicesRouter = (deps: InvoicesRouterDeps = {}): Router => {
  const repo = deps.repo ?? mongooseInvoicesRepository;
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const service = createInvoicesService({
    repo,
    paymentsRepo: deps.paymentsRepo,
    authRepo,
    counterService: deps.counterService,
    idempotencyService: deps.idempotencyService,
    now: deps.now,
    transactionRunner: deps.transactionRunner,
  });
  const controller = createInvoicesController(service);
  const requireAuth = createRequireAuth(authRepo);
  const originCheck = createOriginCheck(deps.allowedOriginsProvider);

  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requirePermission('billing:view_history'),
    validateRequest({ query: listInvoicesQuerySchema }),
    controller.listInvoices,
  );

  router.get(
    '/:invoiceId',
    requirePermission('billing:view_history'),
    validateRequest({ params: invoiceIdParamSchema }),
    controller.getInvoice,
  );

  router.post(
    '/',
    originCheck,
    requirePermission('billing:create'),
    validateRequest({ body: createInvoiceSchema }),
    controller.createInvoice,
  );

  router.post(
    '/:invoiceId/cancel',
    originCheck,
    requirePermission('billing:cancel_adjust'),
    validateRequest({ params: invoiceIdParamSchema, body: cancelInvoiceSchema }),
    controller.cancelInvoice,
  );

  return router;
};
