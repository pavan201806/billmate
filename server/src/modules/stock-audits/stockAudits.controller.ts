import type { NextFunction, Request, Response } from 'express';
import {
  IDEMPOTENCY_HEADER_NAME,
  idempotencyKeyValueSchema,
} from '../../services/idempotency.service';
import { AppError } from '../../utils/AppError';
import type {
  CreateAuditBody,
  FinalizeAuditBody,
  ListAdjustmentsQuery,
  ListAuditsQuery,
  RefreshStaleBody,
  UpdateAuditBody,
} from './stockAudits.schemas';
import type { StockAuditsService } from './stockAudits.service';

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
      'A valid Idempotency-Key header (8–128 characters) is required to finalize a stock audit.',
    );
  }
  return parsed.data;
};

export const createStockAuditsController = (service: StockAuditsService) => ({
  listAudits: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.listAudits(
        getAuthOrThrow(req),
        req.query as unknown as ListAuditsQuery,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
  getAudit: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.getAuditById(getAuthOrThrow(req), req.params.auditId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
  listAdjustments: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.listAdjustments(
        getAuthOrThrow(req),
        req.query as unknown as ListAdjustmentsQuery,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
  createAudit: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.createAudit(
        getAuthOrThrow(req),
        req.body as CreateAuditBody,
        getIp(req),
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
  updateDraftAudit: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.updateDraftAudit(
        getAuthOrThrow(req),
        req.params.auditId,
        req.body as UpdateAuditBody,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
  refreshStaleItems: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.refreshStaleItems(
        getAuthOrThrow(req),
        req.params.auditId,
        req.body as RefreshStaleBody,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
  finalizeAudit: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const key = requireIdempotencyKey(req);
      const outcome = await service.finalizeAudit(
        getAuthOrThrow(req),
        req.params.auditId,
        req.body as FinalizeAuditBody,
        key,
        getIp(req),
      );
      if (outcome.replayed) res.setHeader('X-Idempotent-Replay', 'true');
      res.status(outcome.statusCode).json({ success: true, data: outcome.audit });
    } catch (err) {
      next(err);
    }
  },
  cancelAudit: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.cancelAudit(getAuthOrThrow(req), req.params.auditId, getIp(req));
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
});
