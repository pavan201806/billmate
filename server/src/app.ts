import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import helmet from 'helmet';
import { env, getAllowedOrigins, parseTrustProxySetting } from './config/env';
import { getDatabaseStatus, type DatabaseStatus } from './database/mongoose';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { createAuthRouter, type AuthRouterDeps } from './modules/auth';
import { createCustomersRouter, type CustomersRouterDeps } from './modules/customers';
import { createInvoicesRouter, type InvoicesRouterDeps } from './modules/invoices';
import {
  createCategoriesRouter,
  createProductsRouter,
  type ProductsRouterDeps,
} from './modules/products';

export interface CreateAppOptions {
  auth?: AuthRouterDeps;
  products?: ProductsRouterDeps;
  customers?: CustomersRouterDeps;
  invoices?: InvoicesRouterDeps;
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
        const allowed = allowedOriginsProvider();
        if (allowed.includes(origin.replace(/\/$/, ''))) {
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

  const customersDeps: CustomersRouterDeps = {
    ...options.customers,
    authRepo: options.customers?.authRepo ?? options.auth?.repo,
    allowedOriginsProvider: options.customers?.allowedOriginsProvider ?? allowedOriginsProvider,
  };
  application.use('/api/v1/customers', createCustomersRouter(customersDeps));

  const invoicesDeps: InvoicesRouterDeps = {
    ...options.invoices,
    authRepo: options.invoices?.authRepo ?? options.auth?.repo,
    allowedOriginsProvider: options.invoices?.allowedOriginsProvider ?? allowedOriginsProvider,
  };
  application.use('/api/v1/invoices', createInvoicesRouter(invoicesDeps));

  if (options.registerExtraRoutes) {
    options.registerExtraRoutes(application);
  }

  application.use(notFoundHandler);
  application.use(errorHandler);

  return application;
};

export const app = createApp();
