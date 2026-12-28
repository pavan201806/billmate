import type { NextFunction, Request, Response } from 'express';
import {
  IDEMPOTENCY_HEADER_NAME,
  idempotencyKeyValueSchema,
} from '../../services/idempotency.service';
import { AppError } from '../../utils/AppError';
import type {
  CreatePurchaseBody,
  ListPurchasesQuery,
  ReceivePurchaseBody,
} from './purchases.schemas';
import type { PurchasesService } from './purchases.service';

const getIp = (req: Request): string => req.ip ?? req.socket.remoteAddress ?? '';
const getAuthOrThrow = (req: Request) => {
  if (!req.auth) throw AppError.unauthorized('UNAUTHORIZED', 'Authentication required.');
  return req.auth;
};

const requireIdempotencyKey = (req: Request): string => {
  const raw = req.headers[IDEMPOTENCY_HEADER_NAME];
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  const parsed = idempotencyKeyValueSchema.safeParse(candidate ?? '');
  if (!parsed.success) {
    throw AppError.badRequest(
      'INVALID_IDEMPOTENCY_KEY',
      'A valid Idempotency-Key header (8–128 characters) is required to receive stock.',
    );
  }
  return parsed.data;
};

export const createPurchasesController = (service: PurchasesService) => ({
  listPurchases: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.listPurchases(
        getAuthOrThrow(req),
        req.query as unknown as ListPurchasesQuery,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
  getPurchase: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.getPurchaseById(getAuthOrThrow(req), req.params.purchaseId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
  createPurchase: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.createPurchase(
        getAuthOrThrow(req),
        req.body as CreatePurchaseBody,
        getIp(req),
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
  receivePurchase: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const key = requireIdempotencyKey(req);
      const outcome = await service.receivePurchase(
        getAuthOrThrow(req),
        req.params.purchaseId,
        req.body as ReceivePurchaseBody,
        key,
        getIp(req),
      );
      if (outcome.replayed) res.setHeader('X-Idempotent-Replay', 'true');
      res.status(outcome.statusCode).json({
        success: true,
        data: { purchase: outcome.purchase, movementsCreated: outcome.movementsCreated },
      });
    } catch (err) {
      next(err);
    }
  },
  cancelPurchase: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.cancelPurchase(
        getAuthOrThrow(req),
        req.params.purchaseId,
        getIp(req),
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
});
