import type { ClientSession } from 'mongoose';
import { runInTransaction, type RunInTransactionOptions } from '../../database/transaction';
import type { BeatStatus } from '../../models/Beat';
import {
  counterService as defaultCounterService,
  formatDocumentReference,
  type CounterService,
} from '../../services/counter.service';
import type { AuthContext } from '../../types/auth';
import { AppError } from '../../utils/AppError';
import { normalizeLookupName } from '../../utils/query';
import {
  mongooseBeatsRepository,
  type BeatDTO,
  type BeatDetailDTO,
  type BeatOptionDTO,
  type BeatRecord,
  type BeatSalespersonOptionDTO,
  type BeatSummaryCounts,
  type BeatsRepository,
} from './beats.repository';
import type { CreateBeatBody, ListBeatsQuery, UpdateBeatBody } from './beats.schemas';

export interface ListBeatsResponse {
  items: BeatDTO[];
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
  summary: BeatSummaryCounts;
}

export interface BeatsServiceDeps {
  repo?: BeatsRepository;
  counterService?: CounterService;
  transactionRunner?: <T>(
    fn: (session: ClientSession) => Promise<T>,
    options?: RunInTransactionOptions,
  ) => Promise<T>;
}

const toBeatDTO = (record: BeatRecord): BeatDTO => ({
  id: record.id,
  beatCode: record.beatCode,
  name: record.name,
  ...(record.area ? { area: record.area } : {}),
  ...(record.description ? { description: record.description } : {}),
  assignedSalespersonId: record.assignedSalespersonId,
  ...(record.assignedSalespersonName
    ? { assignedSalespersonName: record.assignedSalespersonName }
    : {}),
  status: record.status,
  customerCount: record.customerCount,
  activeCustomerCount: record.activeCustomerCount,
  totalSalesPaise: record.totalSalesPaise,
  totalOutstandingPaise: record.totalOutstandingPaise,
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
});

const isDuplicateKeyError = (err: unknown): boolean =>
  typeof err === 'object' &&
  err !== null &&
  'code' in err &&
  (err as { code?: number }).code === 11000;

export const createBeatsService = (deps: BeatsServiceDeps = {}) => {
  const repo = deps.repo ?? mongooseBeatsRepository;
  const counters = deps.counterService ?? defaultCounterService;
  const runTx = deps.transactionRunner ?? runInTransaction;

  const ensureUniqueCodeAndName = async (
    businessId: string,
    beatCode: string,
    normalizedName: string,
    excludeBeatId?: string,
    session?: ClientSession,
  ): Promise<void> => {
    const existingCode = await repo.findBeatByCode(businessId, beatCode, excludeBeatId, session);
    if (existingCode) {
      throw AppError.conflict(
        'DUPLICATE_BEAT_CODE',
        `A beat with code "${beatCode}" already exists.`,
      );
    }

    const existingName = await repo.findBeatByName(
      businessId,
      normalizedName,
      excludeBeatId,
      session,
    );
    if (existingName) {
      throw AppError.conflict(
        'DUPLICATE_BEAT_NAME',
        'A beat with this name already exists in your business.',
      );
    }
  };

  const resolveSalesperson = async (
    businessId: string,
    salespersonId: string | null | undefined,
    session?: ClientSession,
  ): Promise<{ id: string | null; name: string | undefined }> => {
    if (!salespersonId) return { id: null, name: undefined };
    const staff = await repo.findSalespersonById(businessId, salespersonId, session);
    if (!staff) {
      throw AppError.notFound('SALESPERSON_NOT_FOUND', 'Assigned salesperson not found.');
    }
    if (staff.status !== 'ACTIVE') {
      throw AppError.badRequest(
        'SALESPERSON_INACTIVE',
        'Cannot assign an inactive staff account to a beat.',
      );
    }
    return { id: staff.id, name: staff.fullName };
  };

  return {
    async listBeats(auth: AuthContext, query: ListBeatsQuery): Promise<ListBeatsResponse> {
      const result = await repo.listBeats(auth.businessId, query);
      return {
        items: result.items.map(toBeatDTO),
        pagination: {
          page: query.page,
          limit: query.limit,
          totalItems: result.totalItems,
          totalPages: Math.max(1, Math.ceil(result.totalItems / query.limit)),
        },
        summary: result.summary,
      };
    },

    async listBeatOptions(auth: AuthContext, includeInactive: boolean): Promise<BeatOptionDTO[]> {
      return repo.listBeatOptions(auth.businessId, includeInactive);
    },

    async listSalespersonOptions(auth: AuthContext): Promise<BeatSalespersonOptionDTO[]> {
      return repo.listSalespersonOptions(auth.businessId);
    },

    async getBeatDetail(auth: AuthContext, beatId: string): Promise<BeatDetailDTO> {
      const detail = await repo.getBeatDetail(auth.businessId, beatId);
      if (!detail) {
        throw AppError.notFound('BEAT_NOT_FOUND', 'Beat not found.');
      }
      return detail;
    },

    async createBeat(
      auth: AuthContext,
      input: CreateBeatBody,
      ipAddress: string,
    ): Promise<BeatDTO> {
      const name = input.name.trim().replace(/\s+/g, ' ');
      const normalizedName = normalizeLookupName(name);

      try {
        const created = await runTx(async (session) => {
          let beatCode = input.beatCode;

          if (!beatCode) {
            for (let attempt = 0; attempt < 20; attempt += 1) {
              const { seq } = await counters.nextSequence(auth.businessId, 'BEAT', {
                period: 'GLOBAL',
                session,
              });
              const candidate = formatDocumentReference('BEAT', 'GLOBAL', seq, 4);
              const clash = await repo.findBeatByCode(
                auth.businessId,
                candidate,
                undefined,
                session,
              );
              if (!clash) {
                beatCode = candidate;
                break;
              }
            }
            if (!beatCode) {
              throw AppError.conflict(
                'BEAT_CODE_EXHAUSTED',
                'Could not allocate a unique beat code. Please supply one explicitly.',
              );
            }
          }

          await ensureUniqueCodeAndName(
            auth.businessId,
            beatCode,
            normalizedName,
            undefined,
            session,
          );
          const salesperson = await resolveSalesperson(
            auth.businessId,
            input.assignedSalespersonId,
            session,
          );

          const saved = await repo.createBeat(
            auth.businessId,
            {
              beatCode,
              name,
              normalizedName,
              area: input.area,
              description: input.description,
              assignedSalespersonId: salesperson.id,
              assignedSalespersonName: salesperson.name,
              status: input.status,
              actorStaffId: auth.userId,
            },
            session,
          );

          await repo.createAuditLog(
            {
              businessId: auth.businessId,
              staffUserId: auth.userId,
              category: 'BILLING',
              action: 'BEAT_CREATED',
              entityType: 'Beat',
              entityId: saved.id,
              details: `Created beat "${saved.name}" (${saved.beatCode}).`,
              metadata: {
                beatCode: saved.beatCode,
                status: saved.status,
                assignedSalespersonId: saved.assignedSalespersonId,
              },
              ipAddress,
            },
            session,
          );

          return saved;
        });

        return toBeatDTO(created);
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw AppError.conflict(
            'DUPLICATE_BEAT_KEY',
            'A beat with the same code or name already exists.',
          );
        }
        throw err;
      }
    },

    async updateBeat(
      auth: AuthContext,
      beatId: string,
      input: UpdateBeatBody,
      ipAddress: string,
    ): Promise<BeatDTO> {
      const name = input.name.trim().replace(/\s+/g, ' ');
      const normalizedName = normalizeLookupName(name);

      try {
        const updated = await runTx(async (session) => {
          const current = await repo.findBeatById(auth.businessId, beatId, session);
          if (!current) {
            throw AppError.notFound('BEAT_NOT_FOUND', 'Beat not found.');
          }

          await ensureUniqueCodeAndName(
            auth.businessId,
            input.beatCode,
            normalizedName,
            beatId,
            session,
          );

          const nextSalespersonId =
            input.assignedSalespersonId === undefined
              ? current.assignedSalespersonId
              : input.assignedSalespersonId;

          const salesperson =
            nextSalespersonId === current.assignedSalespersonId
              ? {
                  id: current.assignedSalespersonId,
                  name: current.assignedSalespersonName,
                }
              : await resolveSalesperson(auth.businessId, nextSalespersonId, session);

          const saved = await repo.updateBeat(
            auth.businessId,
            beatId,
            {
              beatCode: input.beatCode,
              name,
              normalizedName,
              area: input.area,
              description: input.description,
              assignedSalespersonId: salesperson.id,
              assignedSalespersonName: salesperson.name,
              actorStaffId: auth.userId,
            },
            session,
          );
          if (!saved) {
            throw AppError.notFound('BEAT_NOT_FOUND', 'Beat not found.');
          }

          await repo.createAuditLog(
            {
              businessId: auth.businessId,
              staffUserId: auth.userId,
              category: 'BILLING',
              action: 'BEAT_UPDATED',
              entityType: 'Beat',
              entityId: saved.id,
              details: `Updated beat "${saved.name}" (${saved.beatCode}).`,
              metadata: {
                beatCode: saved.beatCode,
                previousName: current.name,
                assignedSalespersonId: saved.assignedSalespersonId,
              },
              ipAddress,
            },
            session,
          );

          return saved;
        });

        return toBeatDTO(updated);
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw AppError.conflict(
            'DUPLICATE_BEAT_KEY',
            'Another beat already uses the same code or name.',
          );
        }
        throw err;
      }
    },

    async setBeatStatus(
      auth: AuthContext,
      beatId: string,
      status: BeatStatus,
      ipAddress: string,
    ): Promise<{ beat: BeatDTO; warning?: string }> {
      const updated = await repo.setBeatStatus(auth.businessId, beatId, status, auth.userId);
      if (!updated) {
        throw AppError.notFound('BEAT_NOT_FOUND', 'Beat not found.');
      }

      await repo.createAuditLog({
        businessId: auth.businessId,
        staffUserId: auth.userId,
        category: 'BILLING',
        action: status === 'INACTIVE' ? 'BEAT_DEACTIVATED' : 'BEAT_REACTIVATED',
        entityType: 'Beat',
        entityId: updated.id,
        details: `${status === 'INACTIVE' ? 'Deactivated' : 'Reactivated'} beat "${updated.name}" (${updated.beatCode}).`,
        metadata: {
          assignedCustomerCount: updated.customerCount,
        },
        ipAddress,
      });

      const warning =
        status === 'INACTIVE' && updated.customerCount > 0
          ? `${updated.customerCount} customer(s) remain linked to this beat for historical reporting, but it can no longer be assigned to new customers.`
          : undefined;

      return { beat: toBeatDTO(updated), ...(warning ? { warning } : {}) };
    },
  };
};

export type BeatsService = ReturnType<typeof createBeatsService>;
