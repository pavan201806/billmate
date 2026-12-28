import { Router, type NextFunction, type Request, type Response } from 'express';
import type { ClientSession } from 'mongoose';
import type { RunInTransactionOptions } from '../../database/transaction';
import { createOriginCheck } from '../../middleware/originCheck';
import { createRequireAuth } from '../../middleware/requireAuth';
import { requireAnyPermission, requirePermission } from '../../middleware/requirePermission';
import { validateRequest } from '../../middleware/validate';
import type { PermissionCode } from '../../types/auth';
import { AppError } from '../../utils/AppError';
import { mongooseAuthRepository, type AuthRepository } from '../auth/auth.repository';
import { createProductsController } from './products.controller';
import { mongooseProductsRepository, type ProductsRepository } from './products.repository';
import {
  categoryIdParamSchema,
  createCategorySchema,
  createProductSchema,
  listCategoriesQuerySchema,
  listProductsQuerySchema,
  productIdParamSchema,
  updateCategorySchema,
  updateCategoryStatusSchema,
  updateProductSchema,
  updateProductStatusSchema,
} from './products.schemas';
import { createProductsService } from './products.service';

export interface ProductsRouterDeps {
  repo?: ProductsRepository;
  authRepo?: AuthRepository;
  allowedOriginsProvider?: () => string[];
  transactionRunner?: <T>(
    fn: (session: ClientSession) => Promise<T>,
    options?: RunInTransactionOptions,
  ) => Promise<T>;
}

const READ_CATALOG_PERMISSIONS: readonly PermissionCode[] = [
  'inventory:manage_products',
  'inventory:update_stock',
  'inventory:view_reports',
  'billing:create',
];

const FORBIDDEN_UPDATE_STOCK_FIELDS = ['availableStock', 'openingStock', 'stock'] as const;

/**
 * Explicitly rejects attempts to mutate stock quantities through normal product edits
 * instead of silently ignoring them.
 */
const rejectDirectStockMutation = (req: Request, _res: Response, next: NextFunction): void => {
  if (req.body && typeof req.body === 'object') {
    for (const field of FORBIDDEN_UPDATE_STOCK_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(req.body, field)) {
        next(
          AppError.badRequest(
            'STOCK_EDIT_NOT_ALLOWED',
            'Stock quantities cannot be modified through product edits. Use dedicated inventory workflows.',
          ),
        );
        return;
      }
    }
  }
  next();
};

const rejectAvailableStockOnCreate = (req: Request, _res: Response, next: NextFunction): void => {
  if (
    req.body &&
    typeof req.body === 'object' &&
    Object.prototype.hasOwnProperty.call(req.body, 'availableStock')
  ) {
    next(
      AppError.badRequest(
        'USE_OPENING_STOCK',
        'Use openingStock when creating a product; availableStock cannot be set directly.',
      ),
    );
    return;
  }
  next();
};

export const createCategoriesRouter = (deps: ProductsRouterDeps = {}): Router => {
  const repo = deps.repo ?? mongooseProductsRepository;
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const service = createProductsService({ repo, transactionRunner: deps.transactionRunner });
  const controller = createProductsController(service);
  const requireAuth = createRequireAuth(authRepo);
  const originCheck = createOriginCheck(deps.allowedOriginsProvider);

  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requireAnyPermission(READ_CATALOG_PERMISSIONS),
    validateRequest({ query: listCategoriesQuerySchema }),
    controller.listCategories,
  );

  router.post(
    '/',
    originCheck,
    requirePermission('inventory:manage_products'),
    validateRequest({ body: createCategorySchema }),
    controller.createCategory,
  );

  router.patch(
    '/:categoryId',
    originCheck,
    requirePermission('inventory:manage_products'),
    validateRequest({ params: categoryIdParamSchema, body: updateCategorySchema }),
    controller.updateCategory,
  );

  router.patch(
    '/:categoryId/status',
    originCheck,
    requirePermission('inventory:manage_products'),
    validateRequest({ params: categoryIdParamSchema, body: updateCategoryStatusSchema }),
    controller.updateCategoryStatus,
  );

  router.delete(
    '/:categoryId',
    originCheck,
    requirePermission('inventory:manage_products'),
    validateRequest({ params: categoryIdParamSchema }),
    controller.deleteCategory,
  );

  return router;
};

export const createProductsRouter = (deps: ProductsRouterDeps = {}): Router => {
  const repo = deps.repo ?? mongooseProductsRepository;
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const service = createProductsService({ repo, transactionRunner: deps.transactionRunner });
  const controller = createProductsController(service);
  const requireAuth = createRequireAuth(authRepo);
  const originCheck = createOriginCheck(deps.allowedOriginsProvider);

  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requireAnyPermission(READ_CATALOG_PERMISSIONS),
    validateRequest({ query: listProductsQuerySchema }),
    controller.listProducts,
  );

  router.get(
    '/:productId',
    requireAnyPermission(READ_CATALOG_PERMISSIONS),
    validateRequest({ params: productIdParamSchema }),
    controller.getProduct,
  );

  router.post(
    '/',
    originCheck,
    requirePermission('inventory:manage_products'),
    rejectAvailableStockOnCreate,
    validateRequest({ body: createProductSchema }),
    controller.createProduct,
  );

  router.patch(
    '/:productId',
    originCheck,
    requirePermission('inventory:manage_products'),
    rejectDirectStockMutation,
    validateRequest({ params: productIdParamSchema, body: updateProductSchema }),
    controller.updateProduct,
  );

  router.patch(
    '/:productId/status',
    originCheck,
    requirePermission('inventory:manage_products'),
    validateRequest({ params: productIdParamSchema, body: updateProductStatusSchema }),
    controller.updateProductStatus,
  );

  return router;
};
