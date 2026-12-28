import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import type { RoleKey } from '../types/auth';
import { AppError } from './AppError';

export interface AccessTokenClaims {
  sub: string;
  bid: string;
  sid: string;
  role: RoleKey;
  iat?: number;
  exp?: number;
}

const getJwtSecret = (): string => {
  const secret = env.JWT_ACCESS_SECRET;
  if (!secret || secret.length < 32) {
    throw AppError.internal('JWT signing secret is not properly configured.');
  }
  return secret;
};

export const signAccessToken = (
  payload: Omit<AccessTokenClaims, 'iat' | 'exp'>,
  expiresIn: SignOptions['expiresIn'] = env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
): string => {
  return jwt.sign(payload, getJwtSecret(), {
    algorithm: 'HS256',
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    expiresIn,
  });
};

export const verifyAccessToken = (token: string): AccessTokenClaims => {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), {
      algorithms: ['HS256'],
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    }) as JwtPayload;

    if (
      typeof decoded.sub !== 'string' ||
      typeof decoded.bid !== 'string' ||
      typeof decoded.sid !== 'string' ||
      typeof decoded.role !== 'string'
    ) {
      throw AppError.unauthorized('INVALID_TOKEN', 'Access token claims are invalid.');
    }

    return {
      sub: decoded.sub,
      bid: decoded.bid,
      sid: decoded.sid,
      role: decoded.role as RoleKey,
      iat: decoded.iat,
      exp: decoded.exp,
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    if (err instanceof jwt.TokenExpiredError) {
      throw AppError.unauthorized('TOKEN_EXPIRED', 'Access token has expired.');
    }
    throw AppError.unauthorized('INVALID_TOKEN', 'Invalid access token.');
  }
};
