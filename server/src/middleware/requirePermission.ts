import type { NextFunction, Request, Response } from 'express';
import { hasPermission } from '../modules/auth/auth.constants';
import type { PermissionCode } from '../types/auth';
import { AppError } from '../utils/AppError';

export const requirePermission = (permission: PermissionCode) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(AppError.unauthorized('UNAUTHORIZED', 'Authentication required.'));
      return;
    }

    if (!hasPermission(req.auth.permissions, permission)) {
      next(
        AppError.forbidden(
          'PERMISSION_DENIED',
          'You do not have the required permission to perform this action.',
        ),
      );
      return;
    }

    next();
  };
};

export const requireAnyPermission = (permissions: readonly PermissionCode[]) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(AppError.unauthorized('UNAUTHORIZED', 'Authentication required.'));
      return;
    }

    const allowed = permissions.some((permission) =>
      hasPermission(req.auth!.permissions, permission),
    );
    if (!allowed) {
      next(
        AppError.forbidden(
          'PERMISSION_DENIED',
          'You do not have the required permission to perform this action.',
        ),
      );
      return;
    }

    next();
  };
};
