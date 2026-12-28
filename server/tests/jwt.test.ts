import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env';
import { signAccessToken, verifyAccessToken } from '../src/utils/jwt';

process.env.JWT_ACCESS_SECRET = 'test-secret-key-must-be-at-least-32-chars-long!!';
env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET;

describe('JWT access token utilities', () => {
  const basePayload = {
    sub: '507f1f77bcf86cd799439011',
    bid: '507f1f77bcf86cd799439012',
    sid: '507f1f77bcf86cd799439013',
    role: 'OWNER' as const,
  };

  it('signs and verifies minimal access token claims', () => {
    const token = signAccessToken(basePayload);
    const verified = verifyAccessToken(token);
    assert.equal(verified.sub, basePayload.sub);
    assert.equal(verified.bid, basePayload.bid);
    assert.equal(verified.sid, basePayload.sid);
    assert.equal(verified.role, 'OWNER');
    assert.ok(verified.exp && verified.iat);
  });

  it('rejects expired access tokens with TOKEN_EXPIRED', () => {
    const expired = signAccessToken(basePayload, '-10s');
    assert.throws(
      () => verifyAccessToken(expired),
      (err: { code?: string; statusCode?: number }) =>
        err.statusCode === 401 && err.code === 'TOKEN_EXPIRED',
    );
  });

  it('rejects tokens signed with wrong secret, issuer, or audience', () => {
    const wrongSecret = jwt.sign(basePayload, 'different-secret-key-32-chars-minimum!!', {
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    });
    const wrongIssuer = jwt.sign(basePayload, env.JWT_ACCESS_SECRET!, {
      issuer: 'evil-issuer',
      audience: env.JWT_AUDIENCE,
    });
    const wrongAudience = jwt.sign(basePayload, env.JWT_ACCESS_SECRET!, {
      issuer: env.JWT_ISSUER,
      audience: 'other-client',
    });

    for (const token of [wrongSecret, wrongIssuer, wrongAudience]) {
      assert.throws(
        () => verifyAccessToken(token),
        (err: { code?: string; statusCode?: number }) =>
          err.statusCode === 401 && err.code === 'INVALID_TOKEN',
      );
    }
  });
});
