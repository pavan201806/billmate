import { Router, type NextFunction, type Request, type Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { createOriginCheck } from '../../middleware/originCheck';
import { createRequireAuth } from '../../middleware/requireAuth';
import { requirePermission } from '../../middleware/requirePermission';
import { validateRequest } from '../../middleware/validate';
import { AuditLog, Business, Session } from '../../models';
import { sanitizeAuditMetadata } from '../../services/audit.service';
import { AppError } from '../../utils/AppError';
import { mongooseAuthRepository, type AuthRepository } from '../auth/auth.repository';

const prefixSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{2,8}$/, 'Prefix must be 2–8 uppercase letters/numbers.');

const updateBusinessSettingsSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().toLowerCase().email().optional(),
  phone: z.string().trim().max(20).optional(),
  settings: z
    .object({
      legalName: z.string().trim().max(160).optional(),
      gstin: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, 'Invalid GSTIN format.')
        .optional(),
      address: z.string().trim().max(300).optional(),
      stateCode: z
        .string()
        .trim()
        .regex(/^\d{2}$/, 'State code must be 2 digits.')
        .optional(),
      invoicePrefix: prefixSchema.optional(),
      purchasePrefix: prefixSchema.optional(),
      returnPrefix: prefixSchema.optional(),
      refundPrefix: prefixSchema.optional(),
      auditPrefix: prefixSchema.optional(),
      printerPaperWidth: z.enum(['58mm', '80mm', 'A4']).optional(),
      autoPrintReceipt: z.boolean().optional(),
      notifications: z
        .object({
          lowStockEnabled: z.boolean().optional(),
          paymentDueEnabled: z.boolean().optional(),
        })
        .optional(),
    })
    .optional(),
});

const listAuditLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  category: z.enum(['AUTH', 'STAFF', 'BILLING', 'PAYMENT', 'INVENTORY', 'SETTINGS']).optional(),
  action: z.string().trim().max(80).optional(),
  staffUserId: z
    .string()
    .trim()
    .regex(/^[a-fA-F0-9]{24}$/)
    .optional(),
  fromDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  toDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

const sessionIdParamSchema = z.object({
  sessionId: z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid session identifier.'),
});

export interface BusinessProfileDTO {
  id: string;
  name: string;
  code: string;
  email?: string;
  phone?: string;
  status: 'ACTIVE' | 'SUSPENDED';
  settings: Record<string, unknown>;
  updatedAt: string;
}

export interface AuditLogItemDTO {
  id: string;
  staffUserId: string | null;
  category: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: string;
  metadata: Record<string, unknown>;
  ipAddress: string;
  createdAt: string;
}

export interface AdminSessionDTO {
  id: string;
  staffUserId: string;
  deviceLabel: string;
  rememberTerminal: boolean;
  lastActiveAt: string;
  expiresAt: string;
}

export interface SettingsRepository {
  getBusiness(businessId: string): Promise<BusinessProfileDTO | null>;
  updateBusiness(
    businessId: string,
    patch: z.infer<typeof updateBusinessSettingsSchema>,
  ): Promise<BusinessProfileDTO | null>;
  createAuditLog(entry: {
    businessId: string;
    staffUserId: string;
    category: 'SETTINGS';
    action: string;
    entityType: 'Business';
    entityId: string;
    details: string;
    metadata: Record<string, unknown>;
    ipAddress: string;
  }): Promise<void>;
  listAuditLogs(
    businessId: string,
    query: z.infer<typeof listAuditLogsQuerySchema>,
  ): Promise<{ items: AuditLogItemDTO[]; totalItems: number }>;
  listActiveSessions(businessId: string): Promise<AdminSessionDTO[]>;
  revokeSession(businessId: string, sessionId: string, reason: string): Promise<boolean>;
}

const mongooseSettingsRepository: SettingsRepository = {
  async getBusiness(businessId) {
    const biz = await Business.findById(businessId).lean();
    if (!biz) return null;
    return {
      id: biz._id.toString(),
      name: biz.name,
      code: biz.code,
      email: biz.email,
      phone: biz.phone,
      status: biz.status,
      settings: biz.settings as unknown as Record<string, unknown>,
      updatedAt: biz.updatedAt.toISOString(),
    };
  },
  async updateBusiness(businessId, body) {
    const bid = new Types.ObjectId(businessId);
    const biz = await Business.findById(bid);
    if (!biz) return null;
    if (body.name !== undefined) biz.name = body.name;
    if (body.email !== undefined) biz.email = body.email;
    if (body.phone !== undefined) biz.phone = body.phone;
    if (body.settings) {
      if (body.settings.legalName !== undefined) biz.settings.legalName = body.settings.legalName;
      if (body.settings.gstin !== undefined) biz.settings.gstin = body.settings.gstin;
      if (body.settings.address !== undefined) biz.settings.address = body.settings.address;
      if (body.settings.stateCode !== undefined) biz.settings.stateCode = body.settings.stateCode;
      if (body.settings.invoicePrefix !== undefined)
        biz.settings.invoicePrefix = body.settings.invoicePrefix;
      if (body.settings.purchasePrefix !== undefined)
        biz.settings.purchasePrefix = body.settings.purchasePrefix;
      if (body.settings.returnPrefix !== undefined)
        biz.settings.returnPrefix = body.settings.returnPrefix;
      if (body.settings.refundPrefix !== undefined)
        biz.settings.refundPrefix = body.settings.refundPrefix;
      if (body.settings.auditPrefix !== undefined)
        biz.settings.auditPrefix = body.settings.auditPrefix;
      if (body.settings.printerPaperWidth !== undefined)
        biz.settings.printerPaperWidth = body.settings.printerPaperWidth;
      if (body.settings.autoPrintReceipt !== undefined)
        biz.settings.autoPrintReceipt = body.settings.autoPrintReceipt;
      if (body.settings.notifications) {
        if (body.settings.notifications.lowStockEnabled !== undefined) {
          biz.settings.notifications.lowStockEnabled = body.settings.notifications.lowStockEnabled;
        }
        if (body.settings.notifications.paymentDueEnabled !== undefined) {
          biz.settings.notifications.paymentDueEnabled =
            body.settings.notifications.paymentDueEnabled;
        }
      }
      // Strictly enforce negative billing stock protection off.
      biz.settings.allowBillingStockNegative = false;
    }
    await biz.save();
    return {
      id: biz._id.toString(),
      name: biz.name,
      code: biz.code,
      email: biz.email,
      phone: biz.phone,
      status: biz.status,
      settings: biz.settings as unknown as Record<string, unknown>,
      updatedAt: biz.updatedAt.toISOString(),
    };
  },
  async createAuditLog(entry) {
    await AuditLog.create({
      businessId: new Types.ObjectId(entry.businessId),
      staffUserId: new Types.ObjectId(entry.staffUserId),
      category: entry.category,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      details: entry.details,
      metadata: sanitizeAuditMetadata(entry.metadata),
      ipAddress: entry.ipAddress,
    });
  },
  async listAuditLogs(businessId, query) {
    const bid = new Types.ObjectId(businessId);
    const filter: Record<string, unknown> = { businessId: bid };
    if (query.category) filter.category = query.category;
    if (query.action) filter.action = query.action;
    if (query.staffUserId) filter.staffUserId = new Types.ObjectId(query.staffUserId);
    if (query.fromDate || query.toDate) {
      const cond: Record<string, Date> = {};
      if (query.fromDate) cond.$gte = new Date(`${query.fromDate}T00:00:00.000+05:30`);
      if (query.toDate) cond.$lte = new Date(`${query.toDate}T23:59:59.999+05:30`);
      filter.createdAt = cond;
    }
    const skip = (query.page - 1) * query.limit;
    const [docs, totalItems] = await Promise.all([
      AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit).lean(),
      AuditLog.countDocuments(filter),
    ]);
    return {
      items: docs.map((d) => ({
        id: d._id.toString(),
        staffUserId: d.staffUserId ? d.staffUserId.toString() : null,
        category: d.category,
        action: d.action,
        entityType: d.entityType,
        entityId: d.entityId,
        details: d.details,
        metadata: d.metadata,
        ipAddress: d.ipAddress,
        createdAt: d.createdAt.toISOString(),
      })),
      totalItems,
    };
  },
  async listActiveSessions(businessId) {
    const bid = new Types.ObjectId(businessId);
    const docs = await Session.find({
      businessId: bid,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    })
      .select('-refreshTokenHash -previousTokenHash')
      .sort({ lastActiveAt: -1 })
      .lean();
    return docs.map((s) => ({
      id: s._id.toString(),
      staffUserId: s.staffUserId.toString(),
      deviceLabel: s.deviceLabel,
      rememberTerminal: s.rememberTerminal,
      lastActiveAt: s.lastActiveAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
    }));
  },
  async revokeSession(businessId, sessionId, reason) {
    const result = await Session.updateOne(
      {
        _id: new Types.ObjectId(sessionId),
        businessId: new Types.ObjectId(businessId),
        revokedAt: null,
      },
      { $set: { revokedAt: new Date(), revokeReason: reason } },
    );
    return result.matchedCount > 0;
  },
};

export interface SettingsRouterDeps {
  repo?: SettingsRepository;
  authRepo?: AuthRepository;
  allowedOriginsProvider?: () => string[];
}

export const createSettingsRouter = (deps: SettingsRouterDeps = {}): Router => {
  const repo = deps.repo ?? mongooseSettingsRepository;
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const requireAuth = createRequireAuth(authRepo);
  const originCheck = createOriginCheck(deps.allowedOriginsProvider);

  const router = Router();
  router.use(requireAuth, requirePermission('admin:staff_settings'));

  router.get('/business', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const biz = await repo.getBusiness(req.auth!.businessId);
      if (!biz) throw AppError.notFound('BUSINESS_NOT_FOUND', 'Business not found.');
      res.status(200).json({ success: true, data: biz });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/business',
    originCheck,
    validateRequest({ body: updateBusinessSettingsSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const body = req.body as z.infer<typeof updateBusinessSettingsSchema>;
        const biz = await repo.updateBusiness(req.auth!.businessId, body);
        if (!biz) throw AppError.notFound('BUSINESS_NOT_FOUND', 'Business not found.');

        await repo.createAuditLog({
          businessId: req.auth!.businessId,
          staffUserId: req.auth!.userId,
          category: 'SETTINGS',
          action: 'BUSINESS_SETTINGS_UPDATED',
          entityType: 'Business',
          entityId: req.auth!.businessId,
          details: 'Updated business profile and billing settings.',
          metadata: { updatedFields: Object.keys(body) },
          ipAddress: req.ip ?? '',
        });

        res.status(200).json({ success: true, data: biz });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
};

export const createAuditLogsRouter = (deps: SettingsRouterDeps = {}): Router => {
  const repo = deps.repo ?? mongooseSettingsRepository;
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const requireAuth = createRequireAuth(authRepo);
  const router = Router();
  router.use(requireAuth, requirePermission('admin:staff_settings'));

  router.get(
    '/',
    validateRequest({ query: listAuditLogsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = req.query as unknown as z.infer<typeof listAuditLogsQuerySchema>;
        const { items, totalItems } = await repo.listAuditLogs(req.auth!.businessId, query);
        res.status(200).json({
          success: true,
          data: {
            items,
            pagination: {
              page: query.page,
              limit: query.limit,
              totalItems,
              totalPages: Math.max(1, Math.ceil(totalItems / query.limit)),
            },
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );
  return router;
};

export const createAdminSessionsRouter = (deps: SettingsRouterDeps = {}): Router => {
  const repo = deps.repo ?? mongooseSettingsRepository;
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const requireAuth = createRequireAuth(authRepo);
  const originCheck = createOriginCheck(deps.allowedOriginsProvider);
  const router = Router();
  router.use(requireAuth, requirePermission('admin:staff_settings'));

  router.get('/sessions', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const docs = await repo.listActiveSessions(req.auth!.businessId);
      res.status(200).json({ success: true, data: docs });
    } catch (err) {
      next(err);
    }
  });

  router.delete(
    '/sessions/:sessionId',
    originCheck,
    validateRequest({ params: sessionIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const revoked = await repo.revokeSession(
          req.auth!.businessId,
          req.params.sessionId,
          'ADMIN_REVOKED',
        );
        if (!revoked) {
          throw AppError.notFound('SESSION_NOT_FOUND', 'Active session not found.');
        }
        res.status(200).json({ success: true, data: { revoked: true } });
      } catch (err) {
        next(err);
      }
    },
  );
  return router;
};
