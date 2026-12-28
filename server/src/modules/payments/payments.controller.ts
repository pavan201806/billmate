import type { NextFunction, Request, Response } from 'express';
import {
  IDEMPOTENCY_HEADER_NAME,
  idempotencyKeyValueSchema,
} from '../../services/idempotency.service';
import { AppError } from '../../utils/AppError';
import type { CreatePaymentBody, ListPaymentsQuery } from './payments.schemas';
import type { PaymentsService } from './payments.service';

const getIp = (req: Request): string => req.ip ?? req.socket.remoteAddress ?? '';

const getAuthOrThrow = (req: Request) => {
  if (!req.auth) {
    throw AppError.unauthorized('UNAUTHORIZED', 'Authentication required.');
  }
  return req.auth;
};

const requireIdempotencyKey = (req: Request): string => {
  const raw = req.headers[IDEMPOTENCY_HEADER_NAME];
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  const parsed = idempotencyKeyValueSchema.safeParse(candidate ?? '');
  if (!parsed.success) {
    throw AppError.badRequest(
      'INVALID_IDEMPOTENCY_KEY',
      'A valid Idempotency-Key header (8–128 characters) is required to record a payment.',
    );
  }
  return parsed.data;
};

export const createPaymentsController = (service: PaymentsService) => ({
  listPayments: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.listPayments(
        getAuthOrThrow(req),
        req.query as unknown as ListPaymentsQuery,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  getPayment: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.getPaymentById(getAuthOrThrow(req), req.params.paymentId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  createPayment: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const idempotencyKey = requireIdempotencyKey(req);
      const outcome = await service.createPayment(
        getAuthOrThrow(req),
        req.body as CreatePaymentBody,
        idempotencyKey,
        getIp(req),
      );
      if (outcome.replayed) {
        res.setHeader('X-Idempotent-Replay', 'true');
      }
      res.status(outcome.statusCode).json({ success: true, data: outcome.result });
    } catch (err) {
      next(err);
    }
  },

  getCollectionsSummary: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.getCollectionsSummary(getAuthOrThrow(req));
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
});
