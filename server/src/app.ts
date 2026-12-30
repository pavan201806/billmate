import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { env, getAllowedOrigins, normalizeOrigin, parseTrustProxySetting } from './config/env';
import { getDatabaseStatus, type DatabaseStatus } from './database/mongoose';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { createAuthRouter, type AuthRouterDeps } from './modules/auth';
import { createBeatsRouter, type BeatsRouterDeps } from './modules/beats';
import { createCustomersRouter, type CustomersRouterDeps } from './modules/customers';
import { createInvoicesRouter, type InvoicesRouterDeps } from './modules/invoices';
import {
  createCollectionsRouter,
  createPaymentsRouter,
  type PaymentsRouterDeps,
} from './modules/payments';
import {
  createCategoriesRouter,
  createProductsRouter,
  type ProductsRouterDeps,
} from './modules/products';
import { createPurchasesRouter, type PurchasesRouterDeps } from './modules/purchases';
import {
  createDashboardRouter,
  createReportsRouter,
  type ReportsRouterDeps,
} from './modules/reports/reports.routes';
import {
  createRefundsRouter,
  createReturnsRouter,
  type ReturnsRouterDeps,
} from './modules/returns';
import {
  createAdminSessionsRouter,
  createAuditLogsRouter,
  createSettingsRouter,
  type SettingsRouterDeps,
} from './modules/settings/settings.routes';
import { createStaffRouter, type StaffRouterDeps } from './modules/staff/staff.routes';
import {
  createStockAdjustmentsRouter,
  createStockAuditsRouter,
  type StockAuditsRouterDeps,
} from './modules/stock-audits';

export interface CreateAppOptions {
  auth?: AuthRouterDeps;
  products?: ProductsRouterDeps;
  beats?: BeatsRouterDeps;
  customers?: CustomersRouterDeps;
  invoices?: InvoicesRouterDeps;
  payments?: PaymentsRouterDeps;
  purchases?: PurchasesRouterDeps;
  returns?: ReturnsRouterDeps;
  stockAudits?: StockAuditsRouterDeps;
  staff?: StaffRouterDeps;
  settings?: SettingsRouterDeps;
  reports?: ReportsRouterDeps;
  registerExtraRoutes?: (app: Express) => void;
  databaseStatusProvider?: () => DatabaseStatus;
  /**
   * Optional override validated strictly through parseTrustProxySetting (never accepts `true`).
   */
  trustProxy?: string;
}

export const createApp = (options: CreateAppOptions = {}): Express => {
  const application = express();
  const allowedOriginsProvider = options.auth?.allowedOriginsProvider ?? getAllowedOrigins;
  const dbStatusProvider = options.databaseStatusProvider ?? getDatabaseStatus;

  // Explicit, validated trust proxy setting (defaults to false — never trusts unbounded proxy hops).
  application.set('trust proxy', parseTrustProxySetting(options.trustProxy ?? env.TRUST_PROXY));

  application.use(helmet());
  application.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalizedOrigin = normalizeOrigin(origin);
        if (!normalizedOrigin) {
          callback(null, false);
          return;
        }
        const allowed = allowedOriginsProvider()
          .map((item) => normalizeOrigin(item))
          .filter((item): item is string => item !== null);
        if (allowed.includes(normalizedOrigin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );
  application.use(cookieParser());
  application.use(express.json({ limit: '1mb' }));

  const globalApiLimiter = rateLimit({
    windowMs: 60_000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.path === '/health' || req.path === '/ready',
    message: {
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' },
    },
  });
  application.use('/api', globalApiLimiter);

  // Liveness endpoint (preserved contract — reports process health).
  application.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: 'billmate-server',
      database: dbStatusProvider(),
      timestamp: new Date().toISOString(),
    });
  });

  // Readiness endpoint (separate from liveness — returns 503 when MongoDB is unavailable).
  application.get('/api/ready', (_req: Request, res: Response) => {
    const database = dbStatusProvider();
    if (database === 'connected') {
      res.status(200).json({
        status: 'ready',
        service: 'billmate-server',
        database,
        timestamp: new Date().toISOString(),
      });
      return;
    }
    res.status(503).json({
      status: 'not_ready',
      service: 'billmate-server',
      database,
      timestamp: new Date().toISOString(),
    });
  });

  application.use('/api/v1/auth', createAuthRouter(options.auth));

  const productsDeps: ProductsRouterDeps = {
    ...options.products,
    authRepo: options.products?.authRepo ?? options.auth?.repo,
    allowedOriginsProvider: options.products?.allowedOriginsProvider ?? allowedOriginsProvider,
  };
  application.use('/api/v1/categories', createCategoriesRouter(productsDeps));
  application.use('/api/v1/products', createProductsRouter(productsDeps));

  const beatsDeps: BeatsRouterDeps = {
    ...options.beats,
    authRepo: options.beats?.authRepo ?? options.auth?.repo,
    allowedOriginsProvider: options.beats?.allowedOriginsProvider ?? allowedOriginsProvider,
  };
  application.use('/api/v1/beats', createBeatsRouter(beatsDeps));

  const customersDeps: CustomersRouterDeps = {
    ...options.customers,
    authRepo: options.customers?.authRepo ?? options.auth?.repo,
    allowedOriginsProvider: options.customers?.allowedOriginsProvider ?? allowedOriginsProvider,
  };
  application.use('/api/v1/customers', createCustomersRouter(customersDeps));

  const invoicesDeps: InvoicesRouterDeps = {
    ...options.invoices,
    paymentsRepo: options.invoices?.paymentsRepo ?? options.payments?.repo,
    authRepo: options.invoices?.authRepo ?? options.auth?.repo,
    allowedOriginsProvider: options.invoices?.allowedOriginsProvider ?? allowedOriginsProvider,
  };
  application.use('/api/v1/invoices', createInvoicesRouter(invoicesDeps));

  const paymentsDeps: PaymentsRouterDeps = {
    ...options.payments,
    authRepo: options.payments?.authRepo ?? options.auth?.repo,
    allowedOriginsProvider: options.payments?.allowedOriginsProvider ?? allowedOriginsProvider,
  };
  application.use('/api/v1/payments', createPaymentsRouter(paymentsDeps));
  application.use('/api/v1/collections', createCollectionsRouter(paymentsDeps));

  const purchasesDeps: PurchasesRouterDeps = {
    ...options.purchases,
    authRepo: options.purchases?.authRepo ?? options.auth?.repo,
    allowedOriginsProvider: options.purchases?.allowedOriginsProvider ?? allowedOriginsProvider,
  };
  application.use('/api/v1/purchases', createPurchasesRouter(purchasesDeps));

  const stockAuditsDeps: StockAuditsRouterDeps = {
    ...options.stockAudits,
    authRepo: options.stockAudits?.authRepo ?? options.auth?.repo,
    allowedOriginsProvider: options.stockAudits?.allowedOriginsProvider ?? allowedOriginsProvider,
  };
  application.use('/api/v1/stock-audits', createStockAuditsRouter(stockAuditsDeps));
  application.use('/api/v1/stock-adjustments', createStockAdjustmentsRouter(stockAuditsDeps));

  const returnsDeps: ReturnsRouterDeps = {
    ...options.returns,
    authRepo: options.returns?.authRepo ?? options.auth?.repo,
    allowedOriginsProvider: options.returns?.allowedOriginsProvider ?? allowedOriginsProvider,
  };
  application.use('/api/v1/returns', createReturnsRouter(returnsDeps));
  application.use('/api/v1/refunds', createRefundsRouter(returnsDeps));

  const staffDeps: StaffRouterDeps = {
    ...options.staff,
    authRepo: options.staff?.authRepo ?? options.auth?.repo,
    allowedOriginsProvider: options.staff?.allowedOriginsProvider ?? allowedOriginsProvider,
  };
  application.use('/api/v1/staff', createStaffRouter(staffDeps));

  const settingsDeps: SettingsRouterDeps = {
    ...options.settings,
    authRepo: options.settings?.authRepo ?? options.auth?.repo,
    allowedOriginsProvider: options.settings?.allowedOriginsProvider ?? allowedOriginsProvider,
  };
  application.use('/api/v1/settings', createSettingsRouter(settingsDeps));
  application.use('/api/v1/audit-logs', createAuditLogsRouter(settingsDeps));
  application.use('/api/v1/admin', createAdminSessionsRouter(settingsDeps));

  const reportsDeps: ReportsRouterDeps = {
    ...options.reports,
    authRepo: options.reports?.authRepo ?? options.auth?.repo,
  };
  application.use('/api/v1/dashboard', createDashboardRouter(reportsDeps));
  application.use('/api/v1/reports', createReportsRouter(reportsDeps));

  if (options.registerExtraRoutes) {
    options.registerExtraRoutes(application);
  }

  application.use(notFoundHandler);
  application.use(errorHandler);

  return application;
};

export const app = createApp();
