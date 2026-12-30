import type { ClientSession } from 'mongoose';
import { runInTransaction, type RunInTransactionOptions } from '../../database/transaction';
import type { CustomerStatus } from '../../models/Customer';
import {
  counterService as defaultCounterService,
  formatDocumentReference,
  type CounterService,
} from '../../services/counter.service';
import type { AuthContext } from '../../types/auth';
import { AppError } from '../../utils/AppError';
import { normalizeLookupName } from '../../utils/query';
import {
  mongooseCustomersRepository,
  type CustomerDTO,
  type CustomerRecord,
  type CustomerSummaryCounts,
  type CustomersRepository,
} from './customers.repository';
import type {
  CreateCustomerBody,
  ListCustomersQuery,
  UpdateCustomerBody,
} from './customers.schemas';

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface ListCustomersResponse {
  items: CustomerDTO[];
  pagination: PaginationMeta;
  summary: CustomerSummaryCounts;
}

export interface CustomersServiceDeps {
  repo?: CustomersRepository;
  counterService?: CounterService;
  transactionRunner?: <T>(
    fn: (session: ClientSession) => Promise<T>,
    options?: RunInTransactionOptions,
  ) => Promise<T>;
}

const toCustomerDTO = (record: CustomerRecord): CustomerDTO => ({
  id: record.id,
  customerCode: record.customerCode,
  name: record.name,
  phone: record.phone,
  ...(record.email ? { email: record.email } : {}),
  customerType: record.customerType,
  ...(record.address ? { address: record.address } : {}),
  ...(record.gstin ? { gstin: record.gstin } : {}),
  ...(record.creditLimitPaise !== undefined ? { creditLimitPaise: record.creditLimitPaise } : {}),
  openingBalancePaise: record.openingBalancePaise,
  outstandingBalancePaise: record.outstandingBalancePaise,
  beatId: record.beatId ?? null,
  ...(record.beat ? { beat: record.beat } : {}),
  status: record.status,
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
});

const isDuplicateKeyError = (err: unknown): boolean =>
  typeof err === 'object' &&
  err !== null &&
  'code' in err &&
  (err as { code?: number }).code === 11000;

export const createCustomersService = (deps: CustomersServiceDeps = {}) => {
  const repo = deps.repo ?? mongooseCustomersRepository;
  const counters = deps.counterService ?? defaultCounterService;
  const runTx = deps.transactionRunner ?? runInTransaction;

  const ensureUniqueCodeAndPhone = async (
    businessId: string,
    customerCode: string,
    phone: string,
    excludeCustomerId?: string,
    session?: ClientSession,
  ): Promise<void> => {
    const existingCode = await repo.findCustomerByCode(
      businessId,
      customerCode,
      excludeCustomerId,
      session,
    );
    if (existingCode) {
      throw AppError.conflict(
        'DUPLICATE_CUSTOMER_CODE',
        `A customer with code "${customerCode}" already exists.`,
      );
    }

    const existingPhone = await repo.findCustomerByPhone(
      businessId,
      phone,
      excludeCustomerId,
      session,
    );
    if (existingPhone) {
      throw AppError.conflict(
        'DUPLICATE_PHONE',
        `A customer with phone number "${phone}" already exists.`,
      );
    }
  };

  return {
    async listCustomers(
      auth: AuthContext,
      query: ListCustomersQuery,
    ): Promise<ListCustomersResponse> {
      const result = await repo.listCustomers(auth.businessId, query);
      const totalPages = Math.max(1, Math.ceil(result.totalItems / query.limit));
      return {
        items: result.items.map(toCustomerDTO),
        pagination: {
          page: query.page,
          limit: query.limit,
          totalItems: result.totalItems,
          totalPages,
        },
        summary: result.summary,
      };
    },

    async getCustomerById(auth: AuthContext, customerId: string): Promise<CustomerDTO> {
      const customer = await repo.findCustomerById(auth.businessId, customerId);
      if (!customer) {
        throw AppError.notFound('CUSTOMER_NOT_FOUND', 'Customer not found.');
      }
      return toCustomerDTO(customer);
    },

    async createCustomer(
      auth: AuthContext,
      input: CreateCustomerBody,
      ipAddress: string,
    ): Promise<CustomerDTO> {
      const name = input.name.trim().replace(/\s+/g, ' ');
      const normalizedName = normalizeLookupName(name);

      try {
        const created = await runTx(async (session) => {
          let customerCode = input.customerCode;

          if (!customerCode) {
            // Allocate business-scoped sequential code atomically inside the transaction.
            // Skip past any manually created codes that already occupy the generated slot.
            for (let attempt = 0; attempt < 20; attempt += 1) {
              const { seq } = await counters.nextSequence(auth.businessId, 'CUSTOMER', {
                period: 'GLOBAL',
                session,
              });
              const candidate = formatDocumentReference('CUST', 'GLOBAL', seq, 4);
              const clash = await repo.findCustomerByCode(
                auth.businessId,
                candidate,
                undefined,
                session,
              );
              if (!clash) {
                customerCode = candidate;
                break;
              }
            }
            if (!customerCode) {
              throw AppError.conflict(
                'CUSTOMER_CODE_EXHAUSTED',
                'Could not allocate a unique customer code. Please supply one explicitly.',
              );
            }
          }

          await ensureUniqueCodeAndPhone(
            auth.businessId,
            customerCode,
            input.phone,
            undefined,
            session,
          );

          if (input.beatId) {
            const beat = await repo.findBeatById(auth.businessId, input.beatId, session);
            if (!beat) {
              throw AppError.notFound('BEAT_NOT_FOUND', 'Selected beat was not found.');
            }
            if (beat.status !== 'ACTIVE') {
              throw AppError.badRequest(
                'BEAT_INACTIVE',
                `Beat "${beat.name}" is inactive and cannot be assigned to a new customer.`,
              );
            }
          }

          const saved = await repo.createCustomer(
            auth.businessId,
            {
              customerCode,
              name,
              normalizedName,
              phone: input.phone,
              email: input.email,
              customerType: input.customerType,
              address: input.address,
              gstin: input.gstin,
              creditLimitPaise: input.creditLimitPaise,
              openingBalancePaise: input.openingBalancePaise,
              beatId: input.beatId ?? null,
              actorStaffId: auth.userId,
            },
            session,
          );

          await repo.createAuditLog(
            {
              businessId: auth.businessId,
              staffUserId: auth.userId,
              category: 'BILLING',
              action: 'CUSTOMER_CREATED',
              entityType: 'Customer',
              entityId: saved.id,
              details: `Created customer "${saved.name}" (${saved.customerCode}).`,
              metadata: {
                customerCode: saved.customerCode,
                customerType: saved.customerType,
                openingBalancePaise: saved.openingBalancePaise,
              },
              ipAddress,
            },
            session,
          );

          return saved;
        });

        return toCustomerDTO(created);
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw AppError.conflict(
            'DUPLICATE_CUSTOMER_KEY',
            'A customer with the same code or phone number already exists.',
          );
        }
        throw err;
      }
    },

    async updateCustomer(
      auth: AuthContext,
      customerId: string,
      input: UpdateCustomerBody,
      ipAddress: string,
    ): Promise<CustomerDTO> {
      const name = input.name.trim().replace(/\s+/g, ' ');
      const normalizedName = normalizeLookupName(name);

      try {
        const updated = await runTx(async (session) => {
          const current = await repo.findCustomerById(auth.businessId, customerId, session);
          if (!current) {
            throw AppError.notFound('CUSTOMER_NOT_FOUND', 'Customer not found.');
          }

          await ensureUniqueCodeAndPhone(
            auth.businessId,
            input.customerCode,
            input.phone,
            customerId,
            session,
          );

          // Allow keeping an already-assigned inactive beat during unrelated edits,
          // but block switching to a different inactive or non-existent beat.
          if (
            input.beatId !== undefined &&
            input.beatId !== null &&
            input.beatId !== current.beatId
          ) {
            const beat = await repo.findBeatById(auth.businessId, input.beatId, session);
            if (!beat) {
              throw AppError.notFound('BEAT_NOT_FOUND', 'Selected beat was not found.');
            }
            if (beat.status !== 'ACTIVE') {
              throw AppError.badRequest(
                'BEAT_INACTIVE',
                `Beat "${beat.name}" is inactive and cannot be newly assigned.`,
              );
            }
          }

          const saved = await repo.updateCustomer(
            auth.businessId,
            customerId,
            {
              customerCode: input.customerCode,
              name,
              normalizedName,
              phone: input.phone,
              email: input.email,
              customerType: input.customerType,
              address: input.address,
              gstin: input.gstin,
              creditLimitPaise: input.creditLimitPaise,
              beatId: input.beatId,
              actorStaffId: auth.userId,
            },
            session,
          );
          if (!saved) {
            throw AppError.notFound('CUSTOMER_NOT_FOUND', 'Customer not found.');
          }

          await repo.createAuditLog(
            {
              businessId: auth.businessId,
              staffUserId: auth.userId,
              category: 'BILLING',
              action: 'CUSTOMER_UPDATED',
              entityType: 'Customer',
              entityId: saved.id,
              details: `Updated customer "${saved.name}" (${saved.customerCode}).`,
              metadata: {
                customerCode: saved.customerCode,
                customerType: saved.customerType,
              },
              ipAddress,
            },
            session,
          );

          return saved;
        });

        return toCustomerDTO(updated);
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw AppError.conflict(
            'DUPLICATE_CUSTOMER_KEY',
            'Another customer already uses the same code or phone number.',
          );
        }
        throw err;
      }
    },

    async setCustomerStatus(
      auth: AuthContext,
      customerId: string,
      status: CustomerStatus,
      ipAddress: string,
    ): Promise<CustomerDTO> {
      const updated = await repo.setCustomerStatus(
        auth.businessId,
        customerId,
        status,
        auth.userId,
      );
      if (!updated) {
        throw AppError.notFound('CUSTOMER_NOT_FOUND', 'Customer not found.');
      }

      await repo.createAuditLog({
        businessId: auth.businessId,
        staffUserId: auth.userId,
        category: 'BILLING',
        action: status === 'INACTIVE' ? 'CUSTOMER_DEACTIVATED' : 'CUSTOMER_REACTIVATED',
        entityType: 'Customer',
        entityId: updated.id,
        details: `${status === 'INACTIVE' ? 'Deactivated' : 'Reactivated'} customer "${updated.name}" (${updated.customerCode}).`,
        ipAddress,
      });

      return toCustomerDTO(updated);
    },
  };
};

export type CustomersService = ReturnType<typeof createCustomersService>;
