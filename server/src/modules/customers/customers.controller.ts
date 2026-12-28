import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import type {
  CreateCustomerBody,
  ListCustomersQuery,
  UpdateCustomerBody,
  UpdateCustomerStatusBody,
} from './customers.schemas';
import type { CustomersService } from './customers.service';

const getIp = (req: Request): string => req.ip ?? req.socket.remoteAddress ?? '';

const getAuthOrThrow = (req: Request) => {
  if (!req.auth) {
    throw AppError.unauthorized('UNAUTHORIZED', 'Authentication required.');
  }
  return req.auth;
};

export const createCustomersController = (service: CustomersService) => ({
  listCustomers: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.listCustomers(
        getAuthOrThrow(req),
        req.query as unknown as ListCustomersQuery,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  getCustomer: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.getCustomerById(getAuthOrThrow(req), req.params.customerId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  createCustomer: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.createCustomer(
        getAuthOrThrow(req),
        req.body as CreateCustomerBody,
        getIp(req),
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  updateCustomer: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.updateCustomer(
        getAuthOrThrow(req),
        req.params.customerId,
        req.body as UpdateCustomerBody,
        getIp(req),
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  updateCustomerStatus: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as UpdateCustomerStatusBody;
      const data = await service.setCustomerStatus(
        getAuthOrThrow(req),
        req.params.customerId,
        body.status,
        getIp(req),
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
});
