import type { NextFunction, Request, Response } from 'express';
import {
  IDEMPOTENCY_HEADER_NAME,
  idempotencyKeyValueSchema,
} from '../../services/idempotency.service';
import { AppError } from '../../utils/AppError';
import type { CancelInvoiceBody, CreateInvoiceBody, ListInvoicesQuery } from './invoices.schemas';
import type { InvoicesService } from './invoices.service';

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
      'A valid Idempotency-Key header (8–128 characters) is required to create an invoice.',
    );
  }
  return parsed.data;
};

export const createInvoicesController = (service: InvoicesService) => ({
  listInvoices: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.listInvoices(
        getAuthOrThrow(req),
        req.query as unknown as ListInvoicesQuery,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  getInvoice: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.getInvoiceById(getAuthOrThrow(req), req.params.invoiceId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  createInvoice: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const idempotencyKey = requireIdempotencyKey(req);
      const result = await service.createInvoice(
        getAuthOrThrow(req),
        req.body as CreateInvoiceBody,
        idempotencyKey,
        getIp(req),
      );
      if (result.replayed) {
        res.setHeader('X-Idempotent-Replay', 'true');
      }
      res.status(result.statusCode).json({ success: true, data: result.invoice });
    } catch (err) {
      next(err);
    }
  },

  cancelInvoice: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.cancelInvoice(
        getAuthOrThrow(req),
        req.params.invoiceId,
        req.body as CancelInvoiceBody,
        getIp(req),
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
});
