import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import type {
  CreateCategoryInput,
  CreateProductBody,
  ListCategoriesQuery,
  ListProductsQuery,
  UpdateCategoryInput,
  UpdateCategoryStatusInput,
  UpdateProductBody,
  UpdateProductStatusBody,
} from './products.schemas';
import type { ProductsService } from './products.service';

const getIp = (req: Request): string => req.ip ?? req.socket.remoteAddress ?? '';

const getAuthOrThrow = (req: Request) => {
  if (!req.auth) {
    throw AppError.unauthorized('UNAUTHORIZED', 'Authentication required.');
  }
  return req.auth;
};

export const createProductsController = (service: ProductsService) => ({
  // Categories
  listCategories: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.listCategories(
        getAuthOrThrow(req),
        req.query as unknown as ListCategoriesQuery,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  createCategory: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.createCategory(
        getAuthOrThrow(req),
        req.body as CreateCategoryInput,
        getIp(req),
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  updateCategory: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.updateCategory(
        getAuthOrThrow(req),
        req.params.categoryId,
        req.body as UpdateCategoryInput,
        getIp(req),
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  updateCategoryStatus: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as UpdateCategoryStatusInput;
      const data = await service.setCategoryStatus(
        getAuthOrThrow(req),
        req.params.categoryId,
        body.isActive,
        getIp(req),
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  deleteCategory: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await service.deleteCategory(getAuthOrThrow(req), req.params.categoryId, getIp(req));
      res.status(200).json({ success: true, data: { deleted: true } });
    } catch (err) {
      next(err);
    }
  },

  // Products
  listProducts: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.listProducts(
        getAuthOrThrow(req),
        req.query as unknown as ListProductsQuery,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  getProduct: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.getProductById(getAuthOrThrow(req), req.params.productId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  createProduct: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.createProduct(
        getAuthOrThrow(req),
        req.body as CreateProductBody,
        getIp(req),
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  updateProduct: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.updateProduct(
        getAuthOrThrow(req),
        req.params.productId,
        req.body as UpdateProductBody,
        getIp(req),
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  updateProductStatus: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as UpdateProductStatusBody;
      const data = await service.setProductStatus(
        getAuthOrThrow(req),
        req.params.productId,
        body.status,
        getIp(req),
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
});
