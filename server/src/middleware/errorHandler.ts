import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';
import { formatZodIssues } from './validate';

interface MongoDuplicateError extends Error {
  code?: number;
  keyPattern?: Record<string, number>;
}

const isMongoDuplicateKeyError = (err: unknown): err is MongoDuplicateError => {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as MongoDuplicateError).code === 11000
  );
};

export const notFoundHandler = (_req: Request, _res: Response, next: NextFunction): void => {
  next(AppError.notFound('ROUTE_NOT_FOUND', 'The requested endpoint does not exist.'));
};

export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  void _next;

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details: formatZodIssues(err.issues),
      },
    });
    return;
  }

  if (isMongoDuplicateKeyError(err)) {
    const duplicateFields = Object.keys(err.keyPattern ?? {});
    res.status(409).json({
      success: false,
      error: {
        code: 'DUPLICATE_RESOURCE',
        message: 'A record with the provided unique value already exists.',
        ...(duplicateFields.length > 0 ? { details: { fields: duplicateFields } } : {}),
      },
    });
    return;
  }

  // Handle malformed JSON bodies safely without leaking internals.
  if (err instanceof SyntaxError && 'status' in err && err.status === 400) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Request body contains malformed JSON.',
      },
    });
    return;
  }

  const message = err instanceof Error ? err.message : 'Unknown error';
  if (env.NODE_ENV !== 'production') {
    console.error('[UnhandledError]', message);
  } else {
    console.error('[UnhandledError] Internal server error');
  }

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred.',
    },
  });
};
