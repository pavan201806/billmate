import type { NextFunction, Request, Response } from 'express';
import { type ZodTypeAny } from 'zod';
import { AppError } from '../utils/AppError';

export interface RequestValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

export const formatZodIssues = (
  issues: ReadonlyArray<{ path: (string | number)[]; message: string }>,
): Record<string, string[]> => {
  const formatted: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_root';
    formatted[key] = formatted[key] ? [...formatted[key], issue.message] : [issue.message];
  }
  return formatted;
};

export const validateRequest = (schemas: RequestValidationSchemas) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const fieldErrors: Record<string, string[]> = {};

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        Object.assign(fieldErrors, formatZodIssues(result.error.issues));
      } else {
        req.params = result.data as Request['params'];
      }
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) {
        Object.assign(fieldErrors, formatZodIssues(result.error.issues));
      } else {
        req.query = result.data as Request['query'];
      }
    }

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) {
        Object.assign(fieldErrors, formatZodIssues(result.error.issues));
      } else {
        req.body = result.data;
      }
    }

    if (Object.keys(fieldErrors).length > 0) {
      next(AppError.badRequest('VALIDATION_ERROR', 'Request validation failed.', fieldErrors));
      return;
    }

    next();
  };
};
