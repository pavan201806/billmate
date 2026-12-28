import { Router, type NextFunction, type Request, type Response } from 'express';
import type { ClientSession } from 'mongoose';
import type { RunInTransactionOptions } from '../../database/transaction';
import { createOriginCheck } from '../../middleware/originCheck';
import { createRequireAuth } from '../../middleware/requireAuth';
import { requireAnyPermission, requirePermission } from '../../middleware/requirePermission';
import { validateRequest } from '../../middleware/validate';
import type { CounterService } from '../../services/counter.service';
import type { PermissionCode } from '../../types/auth';
import { AppError } from '../../utils/AppError';
import { mongooseAuthRepository, type AuthRepository } from '../auth/auth.repository';
import { createCustomersController } from './customers.controller';
import { mongooseCustomersRepository, type CustomersRepository } from './customers.repository';
import {
  createCustomerSchema,
  customerIdParamSchema,
  listCustomersQuerySchema,
  updateCustomerSchema,
  updateCustomerStatusSchema,
} from './customers.schemas';
import { createCustomersService } from './customers.service';

export interface CustomersRouterDeps {
  repo?: CustomersRepository;
  authRepo?: AuthRepository;
  counterService?: CounterService;
  allowedOriginsProvider?: () => string[];
  transactionRunner?: <T>(
    fn: (session: ClientSession) => Promise<T>,
    options?: RunInTransactionOptions,
  ) => Promise<T>;
}

const READ_CUSTOMER_PERMISSIONS: readonly PermissionCode[] = [
  'billing:create',
  'payments:record',
  'billing:view_history',
];

const rejectDerivedBalanceWrite = (req: Request, _res: Response, next: NextFunction): void => {
  if (
    req.body &&
    typeof req.body === 'object' &&
    Object.prototype.hasOwnProperty.call(req.body, 'outstandingBalancePaise')
  ) {
    next(
      AppError.badRequest(
        'DERIVED_BALANCE_NOT_WRITABLE',
        'Outstanding balance is derived and cannot be set directly. Use openingBalancePaise on creation only.',
      ),
    );
    return;
  }
  next();
};

const rejectOpeningBalanceUpdate = (req: Request, _res: Response, next: NextFunction): void => {
  if (
    req.body &&
    typeof req.body === 'object' &&
    Object.prototype.hasOwnProperty.call(req.body, 'openingBalancePaise')
  ) {
    next(
      AppError.badRequest(
        'OPENING_BALANCE_IMMUTABLE',
        'Opening balance cannot be modified through customer profile updates.',
      ),
    );
    return;
  }
  next();
};

export const createCustomersRouter = (deps: CustomersRouterDeps = {}): Router => {
  const repo = deps.repo ?? mongooseCustomersRepository;
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const service = createCustomersService({
    repo,
    counterService: deps.counterService,
    transactionRunner: deps.transactionRunner,
  });
  const controller = createCustomersController(service);
  const requireAuth = createRequireAuth(authRepo);
  const originCheck = createOriginCheck(deps.allowedOriginsProvider);

  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requireAnyPermission(READ_CUSTOMER_PERMISSIONS),
    validateRequest({ query: listCustomersQuerySchema }),
    controller.listCustomers,
  );

  router.get(
    '/:customerId',
    requireAnyPermission(READ_CUSTOMER_PERMISSIONS),
    validateRequest({ params: customerIdParamSchema }),
    controller.getCustomer,
  );

  router.post(
    '/',
    originCheck,
    requirePermission('billing:create'),
    rejectDerivedBalanceWrite,
    validateRequest({ body: createCustomerSchema }),
    controller.createCustomer,
  );

  router.patch(
    '/:customerId',
    originCheck,
    requirePermission('billing:create'),
    rejectDerivedBalanceWrite,
    rejectOpeningBalanceUpdate,
    validateRequest({ params: customerIdParamSchema, body: updateCustomerSchema }),
    controller.updateCustomer,
  );

  router.patch(
    '/:customerId/status',
    originCheck,
    requirePermission('billing:create'),
    validateRequest({ params: customerIdParamSchema, body: updateCustomerStatusSchema }),
    controller.updateCustomerStatus,
  );

  return router;
};
