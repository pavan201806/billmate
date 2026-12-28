import type { NextFunction, Request, Response } from 'express';
import {
  IDEMPOTENCY_HEADER_NAME,
  idempotencyKeyValueSchema,
} from '../../services/idempotency.service';
import { AppError } from '../../utils/AppError';
import type {
  CreateReturnBody,
  ListRefundsQuery,
  ListReturnsQuery,
  ProcessRefundBody,
} from './returns.schemas';
import type { ReturnsService } from './returns.service';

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
      'A valid Idempotency-Key header (8–128 characters) is required.',
    );
  }
  return parsed.data;
};

export const createReturnsController = (service: ReturnsService) => ({
  listReturns: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.listReturns(
        getAuthOrThrow(req),
        req.query as unknown as ListReturnsQuery,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
  getReturn: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.getReturnById(getAuthOrThrow(req), req.params.returnId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
  listRefunds: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.listRefunds(
        getAuthOrThrow(req),
        req.query as unknown as ListRefundsQuery,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
  createReturn: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const key = requireIdempotencyKey(req);
      const outcome = await service.createReturn(
        getAuthOrThrow(req),
        req.body as CreateReturnBody,
        key,
        getIp(req),
      );
      if (outcome.replayed) res.setHeader('X-Idempotent-Replay', 'true');
      res.status(outcome.statusCode).json({ success: true, data: outcome.salesReturn });
    } catch (err) {
      next(err);
    }
  },
  processRefund: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const key = requireIdempotencyKey(req);
      const outcome = await service.processRefund(
        getAuthOrThrow(req),
        req.params.returnId,
        req.body as ProcessRefundBody,
        key,
        getIp(req),
      );
      if (outcome.replayed) res.setHeader('X-Idempotent-Replay', 'true');
      res.status(outcome.statusCode).json({
        success: true,
        data: { refund: outcome.refund, salesReturn: outcome.salesReturn },
      });
    } catch (err) {
      next(err);
    }
  },
});
