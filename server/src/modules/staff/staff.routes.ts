import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import mongoose, { Types } from 'mongoose';
import { z } from 'zod';
import { runInTransaction } from '../../database/transaction';
import { createOriginCheck } from '../../middleware/originCheck';
import { createRequireAuth } from '../../middleware/requireAuth';
import { requirePermission } from '../../middleware/requirePermission';
import { validateRequest } from '../../middleware/validate';
import { AuditLog, Role, Session, StaffUser } from '../../models';
import { sanitizeAuditMetadata } from '../../services/audit.service';
import type { RoleKey } from '../../types/auth';
import { AppError } from '../../utils/AppError';
import { hashPassword } from '../../utils/password';
import { escapeRegex } from '../../utils/query';
import { mongooseAuthRepository, type AuthRepository } from '../auth/auth.repository';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier.');
const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,32}$/, 'Username must be 3–32 characters (a-z, 0-9, ., _, -).');
const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s\-()]/g, '').replace(/^\+91/, ''))
  .refine((v) => /^[6-9]\d{9}$/.test(v), 'Enter a valid 10-digit Indian mobile number.');
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => !v || z.string().email().safeParse(v).success, 'Enter a valid email address.');

export const staffIdParamSchema = z.object({ staffId: objectIdSchema });
export const listStaffQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(80).optional(),
  role: z.enum(['OWNER', 'BILLING', 'INVENTORY']).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});
export const createStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  username: usernameSchema,
  email: emailSchema,
  phone: phoneSchema,
  role: z.enum(['OWNER', 'BILLING', 'INVENTORY']),
  temporaryPassword: z.string().min(8).max(128).optional(),
});
export const updateStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  email: emailSchema,
  phone: phoneSchema.optional(),
  role: z.enum(['OWNER', 'BILLING', 'INVENTORY']).optional(),
});
export const setStaffStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE']),
});

export interface StaffDTO {
  id: string;
  fullName: string;
  username: string;
  email?: string;
  phone: string;
  role: RoleKey;
  roleName: string;
  status: 'ACTIVE' | 'INACTIVE';
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffUserRecord {
  id: string;
  businessId: string;
  roleId: string;
  fullName: string;
  username: string;
  email?: string;
  phone: string;
  status: 'ACTIVE' | 'INACTIVE';
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffRoleRecord {
  id: string;
  key: RoleKey;
  name: string;
}

export interface StaffRepository {
  listRoles(businessId: string, session?: mongoose.ClientSession): Promise<StaffRoleRecord[]>;
  listStaff(
    businessId: string,
    query: z.infer<typeof listStaffQuerySchema>,
    roleIdFilter?: string,
  ): Promise<{ items: StaffUserRecord[]; totalItems: number }>;
  findStaffById(
    businessId: string,
    staffId: string,
    session?: mongoose.ClientSession,
  ): Promise<StaffUserRecord | null>;
  findStaffByUsername(
    businessId: string,
    username: string,
    session?: mongoose.ClientSession,
  ): Promise<StaffUserRecord | null>;
  countActiveByRole(
    businessId: string,
    roleId: string,
    session?: mongoose.ClientSession,
  ): Promise<number>;
  createStaff(
    businessId: string,
    data: {
      roleId: string;
      fullName: string;
      username: string;
      email?: string;
      phone: string;
      passwordHash: string;
    },
    session?: mongoose.ClientSession,
  ): Promise<StaffUserRecord>;
  updateStaff(
    businessId: string,
    staffId: string,
    patch: { fullName?: string; email?: string; phone?: string; roleId?: string },
    session?: mongoose.ClientSession,
  ): Promise<StaffUserRecord | null>;
  setStaffStatus(
    businessId: string,
    staffId: string,
    status: 'ACTIVE' | 'INACTIVE',
    session?: mongoose.ClientSession,
  ): Promise<StaffUserRecord | null>;
  revokeActiveSessions(
    businessId: string,
    staffId: string,
    reason: string,
    session?: mongoose.ClientSession,
  ): Promise<void>;
  createAuditLog(
    entry: {
      businessId: string;
      staffUserId: string;
      category: 'STAFF';
      action: string;
      entityType: 'StaffUser';
      entityId: string;
      details: string;
      metadata: Record<string, unknown>;
      ipAddress: string;
    },
    session?: mongoose.ClientSession,
  ): Promise<void>;
}

const toStaffRecord = (u: {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  roleId: Types.ObjectId;
  fullName: string;
  username: string;
  email?: string;
  phone?: string;
  status: 'ACTIVE' | 'INACTIVE';
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): StaffUserRecord => ({
  id: u._id.toString(),
  businessId: u.businessId.toString(),
  roleId: u.roleId.toString(),
  fullName: u.fullName,
  username: u.username,
  ...(u.email ? { email: u.email } : {}),
  phone: u.phone ?? '',
  status: u.status,
  lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
  createdAt: u.createdAt.toISOString(),
  updatedAt: u.updatedAt.toISOString(),
});

const mongooseStaffRepository: StaffRepository = {
  async listRoles(businessId, session) {
    const q = Role.find({ businessId: new Types.ObjectId(businessId) });
    if (session) q.session(session);
    const docs = await q.lean();
    return docs.map((r) => ({ id: r._id.toString(), key: r.key, name: r.name }));
  },
  async listStaff(businessId, query, roleIdFilter) {
    const bid = new Types.ObjectId(businessId);
    const filter: Record<string, unknown> = { businessId: bid };
    if (query.status) filter.status = query.status;
    if (roleIdFilter) filter.roleId = new Types.ObjectId(roleIdFilter);
    if (query.search?.trim()) {
      const safe = escapeRegex(query.search.trim());
      filter.$or = [
        { fullName: { $regex: safe, $options: 'i' } },
        { username: { $regex: safe, $options: 'i' } },
        { email: { $regex: safe, $options: 'i' } },
        { phone: { $regex: safe, $options: 'i' } },
      ];
    }
    const skip = (query.page - 1) * query.limit;
    const [users, totalItems] = await Promise.all([
      StaffUser.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit).lean(),
      StaffUser.countDocuments(filter),
    ]);
    return {
      items: users.map((u) => toStaffRecord(u as Parameters<typeof toStaffRecord>[0])),
      totalItems,
    };
  },
  async findStaffById(businessId, staffId, session) {
    if (!mongoose.isValidObjectId(staffId)) return null;
    const q = StaffUser.findOne({
      _id: new Types.ObjectId(staffId),
      businessId: new Types.ObjectId(businessId),
    });
    if (session) q.session(session);
    const doc = await q.lean();
    return doc ? toStaffRecord(doc as Parameters<typeof toStaffRecord>[0]) : null;
  },
  async findStaffByUsername(businessId, username, session) {
    const q = StaffUser.findOne({ businessId: new Types.ObjectId(businessId), username });
    if (session) q.session(session);
    const doc = await q.lean();
    return doc ? toStaffRecord(doc as Parameters<typeof toStaffRecord>[0]) : null;
  },
  async countActiveByRole(businessId, roleId, session) {
    const q = StaffUser.countDocuments({
      businessId: new Types.ObjectId(businessId),
      roleId: new Types.ObjectId(roleId),
      status: 'ACTIVE',
    });
    if (session) q.session(session);
    return q;
  },
  async createStaff(businessId, data, session) {
    const [doc] = await StaffUser.create(
      [
        {
          businessId: new Types.ObjectId(businessId),
          roleId: new Types.ObjectId(data.roleId),
          fullName: data.fullName,
          username: data.username,
          ...(data.email ? { email: data.email } : {}),
          phone: data.phone,
          passwordHash: data.passwordHash,
          status: 'ACTIVE',
          grantedPermissions: [],
          revokedPermissions: [],
        },
      ],
      session ? { session } : undefined,
    );
    return toStaffRecord(doc as unknown as Parameters<typeof toStaffRecord>[0]);
  },
  async updateStaff(businessId, staffId, patch, session) {
    const q = StaffUser.findOne({
      _id: new Types.ObjectId(staffId),
      businessId: new Types.ObjectId(businessId),
    });
    if (session) q.session(session);
    const user = await q;
    if (!user) return null;
    if (patch.fullName !== undefined) user.fullName = patch.fullName;
    if (patch.email !== undefined) user.email = patch.email;
    if (patch.phone !== undefined) user.phone = patch.phone;
    if (patch.roleId !== undefined) user.roleId = new Types.ObjectId(patch.roleId);
    await user.save(session ? { session } : undefined);
    return toStaffRecord(user as unknown as Parameters<typeof toStaffRecord>[0]);
  },
  async setStaffStatus(businessId, staffId, status, session) {
    const q = StaffUser.findOne({
      _id: new Types.ObjectId(staffId),
      businessId: new Types.ObjectId(businessId),
    });
    if (session) q.session(session);
    const user = await q;
    if (!user) return null;
    user.status = status;
    await user.save(session ? { session } : undefined);
    return toStaffRecord(user as unknown as Parameters<typeof toStaffRecord>[0]);
  },
  async revokeActiveSessions(businessId, staffId, reason, session) {
    await Session.updateMany(
      {
        businessId: new Types.ObjectId(businessId),
        staffUserId: new Types.ObjectId(staffId),
        revokedAt: null,
      },
      { $set: { revokedAt: new Date(), revokeReason: reason } },
      session ? { session } : undefined,
    );
  },
  async createAuditLog(entry, session) {
    await AuditLog.create(
      [
        {
          businessId: new Types.ObjectId(entry.businessId),
          staffUserId: new Types.ObjectId(entry.staffUserId),
          category: entry.category,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId,
          details: entry.details,
          metadata: sanitizeAuditMetadata(entry.metadata),
          ipAddress: entry.ipAddress,
        },
      ],
      session ? { session } : undefined,
    );
  },
};

const toStaffDTO = (
  u: StaffUserRecord,
  roleMap: Map<string, { key: RoleKey; name: string }>,
): StaffDTO => {
  const role = roleMap.get(u.roleId) ?? { key: 'BILLING' as RoleKey, name: 'Billing Staff' };
  return {
    id: u.id,
    fullName: u.fullName,
    username: u.username,
    ...(u.email ? { email: u.email } : {}),
    phone: u.phone,
    role: role.key,
    roleName: role.name,
    status: u.status,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
};

export interface StaffRouterDeps {
  repo?: StaffRepository;
  authRepo?: AuthRepository;
  allowedOriginsProvider?: () => string[];
  transactionRunner?: <T>(fn: (session: mongoose.ClientSession) => Promise<T>) => Promise<T>;
}

export const createStaffRouter = (deps: StaffRouterDeps = {}): Router => {
  const repo = deps.repo ?? mongooseStaffRepository;
  const txRunner = deps.transactionRunner ?? runInTransaction;
  const authRepo = deps.authRepo ?? mongooseAuthRepository;
  const requireAuth = createRequireAuth(authRepo);
  const originCheck = createOriginCheck(deps.allowedOriginsProvider);

  const router = Router();
  router.use(requireAuth, requirePermission('admin:staff_settings'));

  router.get(
    '/',
    validateRequest({ query: listStaffQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const bid = req.auth!.businessId;
        const query = req.query as unknown as z.infer<typeof listStaffQuerySchema>;
        const roles = await repo.listRoles(bid);
        const roleMap = new Map(roles.map((r) => [r.id, { key: r.key, name: r.name }]));

        let roleIdFilter: string | undefined;
        if (query.role) {
          const matchingRole = roles.find((r) => r.key === query.role);
          if (!matchingRole) {
            res.status(200).json({
              success: true,
              data: {
                items: [],
                pagination: { page: query.page, limit: query.limit, totalItems: 0, totalPages: 1 },
              },
            });
            return;
          }
          roleIdFilter = matchingRole.id;
        }

        const { items, totalItems } = await repo.listStaff(bid, query, roleIdFilter);

        res.status(200).json({
          success: true,
          data: {
            items: items.map((u) => toStaffDTO(u, roleMap)),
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

  router.get(
    '/:staffId',
    validateRequest({ params: staffIdParamSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const bid = req.auth!.businessId;
        const user = await repo.findStaffById(bid, req.params.staffId);
        if (!user) throw AppError.notFound('STAFF_NOT_FOUND', 'Staff account not found.');
        const roles = await repo.listRoles(bid);
        const roleMap = new Map(roles.map((r) => [r.id, { key: r.key, name: r.name }]));
        res.status(200).json({ success: true, data: toStaffDTO(user, roleMap) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    originCheck,
    validateRequest({ body: createStaffSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = req.auth!;
        const body = req.body as z.infer<typeof createStaffSchema>;
        const roles = await repo.listRoles(auth.businessId);
        const roleDoc = roles.find((r) => r.key === body.role);
        if (!roleDoc) {
          throw AppError.badRequest(
            'ROLE_NOT_FOUND',
            `Role "${body.role}" is not configured for this business.`,
          );
        }
        const rawPassword = body.temporaryPassword ?? crypto.randomBytes(18).toString('base64url');
        const passwordHash = await hashPassword(rawPassword);

        const created = await txRunner(async (session) => {
          const dup = await repo.findStaffByUsername(auth.businessId, body.username, session);
          if (dup) {
            throw AppError.conflict(
              'DUPLICATE_USERNAME',
              'Username already exists in this business.',
            );
          }
          const doc = await repo.createStaff(
            auth.businessId,
            {
              roleId: roleDoc.id,
              fullName: body.fullName,
              username: body.username,
              ...(body.email ? { email: body.email } : {}),
              phone: body.phone,
              passwordHash,
            },
            session,
          );
          await repo.createAuditLog(
            {
              businessId: auth.businessId,
              staffUserId: auth.userId,
              category: 'STAFF',
              action: 'STAFF_CREATED',
              entityType: 'StaffUser',
              entityId: doc.id,
              details: `Created staff account ${doc.username} (${body.role}).`,
              metadata: { username: doc.username, role: body.role },
              ipAddress: req.ip ?? '',
            },
            session,
          );
          return doc;
        });

        const roleMap = new Map([[roleDoc.id, { key: roleDoc.key, name: roleDoc.name }]]);
        res.status(201).json({ success: true, data: toStaffDTO(created, roleMap) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:staffId',
    originCheck,
    validateRequest({ params: staffIdParamSchema, body: updateStaffSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = req.auth!;
        const body = req.body as z.infer<typeof updateStaffSchema>;
        const sid = req.params.staffId;

        const updated = await txRunner(async (session) => {
          const user = await repo.findStaffById(auth.businessId, sid, session);
          if (!user) throw AppError.notFound('STAFF_NOT_FOUND', 'Staff account not found.');
          const roles = await repo.listRoles(auth.businessId, session);
          const currentRole = roles.find((r) => r.id === user.roleId);
          let nextRoleId: string | undefined;

          if (body.role && body.role !== currentRole?.key) {
            if (sid === auth.userId && currentRole?.key === 'OWNER') {
              throw AppError.conflict(
                'SELF_DEMOTION_BLOCKED',
                'You cannot demote your own OWNER account.',
              );
            }
            if (currentRole?.key === 'OWNER') {
              const activeOwners = await repo.countActiveByRole(
                auth.businessId,
                currentRole.id,
                session,
              );
              if (activeOwners <= 1) {
                throw AppError.conflict(
                  'LAST_OWNER_PROTECTED',
                  'Cannot change role of the last active OWNER.',
                );
              }
            }
            const nextRole = roles.find((r) => r.key === body.role);
            if (!nextRole) {
              throw AppError.badRequest('ROLE_NOT_FOUND', `Role "${body.role}" not found.`);
            }
            nextRoleId = nextRole.id;
          }

          const saved = await repo.updateStaff(
            auth.businessId,
            sid,
            {
              ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
              ...(body.email !== undefined ? { email: body.email } : {}),
              ...(body.phone !== undefined ? { phone: body.phone } : {}),
              ...(nextRoleId ? { roleId: nextRoleId } : {}),
            },
            session,
          );
          if (!saved) throw AppError.notFound('STAFF_NOT_FOUND', 'Staff account not found.');

          await repo.createAuditLog(
            {
              businessId: auth.businessId,
              staffUserId: auth.userId,
              category: 'STAFF',
              action: 'STAFF_UPDATED',
              entityType: 'StaffUser',
              entityId: saved.id,
              details: `Updated staff account ${saved.username}.`,
              metadata: { username: saved.username, role: body.role },
              ipAddress: req.ip ?? '',
            },
            session,
          );
          return { user: saved, roles };
        });

        const roleMap = new Map(updated.roles.map((r) => [r.id, { key: r.key, name: r.name }]));
        res.status(200).json({ success: true, data: toStaffDTO(updated.user, roleMap) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:staffId/status',
    originCheck,
    validateRequest({ params: staffIdParamSchema, body: setStaffStatusSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = req.auth!;
        const { status } = req.body as z.infer<typeof setStaffStatusSchema>;
        const sid = req.params.staffId;

        if (sid === auth.userId && status === 'INACTIVE') {
          throw AppError.conflict(
            'SELF_DEACTIVATION_BLOCKED',
            'You cannot deactivate your own account.',
          );
        }

        const updated = await txRunner(async (session) => {
          const user = await repo.findStaffById(auth.businessId, sid, session);
          if (!user) throw AppError.notFound('STAFF_NOT_FOUND', 'Staff account not found.');
          const roles = await repo.listRoles(auth.businessId, session);
          const currentRole = roles.find((r) => r.id === user.roleId);

          if (status === 'INACTIVE' && currentRole?.key === 'OWNER' && user.status === 'ACTIVE') {
            const activeOwners = await repo.countActiveByRole(
              auth.businessId,
              currentRole.id,
              session,
            );
            if (activeOwners <= 1) {
              throw AppError.conflict(
                'LAST_OWNER_PROTECTED',
                'Cannot deactivate the last active OWNER account.',
              );
            }
          }

          const saved = await repo.setStaffStatus(auth.businessId, sid, status, session);
          if (!saved) throw AppError.notFound('STAFF_NOT_FOUND', 'Staff account not found.');

          if (status === 'INACTIVE') {
            await repo.revokeActiveSessions(auth.businessId, sid, 'ACCOUNT_DEACTIVATED', session);
          }

          await repo.createAuditLog(
            {
              businessId: auth.businessId,
              staffUserId: auth.userId,
              category: 'STAFF',
              action: status === 'INACTIVE' ? 'STAFF_DEACTIVATED' : 'STAFF_REACTIVATED',
              entityType: 'StaffUser',
              entityId: saved.id,
              details: `${status === 'INACTIVE' ? 'Deactivated' : 'Reactivated'} staff account ${saved.username}.`,
              metadata: { username: saved.username, status },
              ipAddress: req.ip ?? '',
            },
            session,
          );
          return { user: saved, roles };
        });

        const roleMap = new Map(updated.roles.map((r) => [r.id, { key: r.key, name: r.name }]));
        res.status(200).json({ success: true, data: toStaffDTO(updated.user, roleMap) });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
};
