import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import type {
  BeatOptionsQuery,
  CreateBeatBody,
  ListBeatsQuery,
  UpdateBeatBody,
  UpdateBeatStatusBody,
} from './beats.schemas';
import type { BeatsService } from './beats.service';

const getIp = (req: Request): string => req.ip ?? req.socket.remoteAddress ?? '';

const getAuthOrThrow = (req: Request) => {
  if (!req.auth) {
    throw AppError.unauthorized('UNAUTHORIZED', 'Authentication required.');
  }
  return req.auth;
};

export const createBeatsController = (service: BeatsService) => ({
  listBeats: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = req.query as unknown as ListBeatsQuery;
      const data = await service.listBeats(getAuthOrThrow(req), query);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  listBeatOptions: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = req.query as unknown as BeatOptionsQuery;
      const items = await service.listBeatOptions(
        getAuthOrThrow(req),
        query.includeInactive ?? false,
      );
      res.status(200).json({ success: true, data: { items } });
    } catch (err) {
      next(err);
    }
  },

  listSalespersonOptions: async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const items = await service.listSalespersonOptions(getAuthOrThrow(req));
      res.status(200).json({ success: true, data: { items } });
    } catch (err) {
      next(err);
    }
  },

  getBeatDetail: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await service.getBeatDetail(getAuthOrThrow(req), req.params.beatId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  createBeat: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as CreateBeatBody;
      const data = await service.createBeat(getAuthOrThrow(req), body, getIp(req));
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  updateBeat: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as UpdateBeatBody;
      const data = await service.updateBeat(
        getAuthOrThrow(req),
        req.params.beatId,
        body,
        getIp(req),
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  updateBeatStatus: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as UpdateBeatStatusBody;
      const { beat, warning } = await service.setBeatStatus(
        getAuthOrThrow(req),
        req.params.beatId,
        body.status,
        getIp(req),
      );
      res.status(200).json({ success: true, data: beat, ...(warning ? { warning } : {}) });
    } catch (err) {
      next(err);
    }
  },
});
