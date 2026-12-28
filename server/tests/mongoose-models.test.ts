import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Types } from 'mongoose';
import { AuditLog, PasswordResetToken, Session, StaffUser } from '../src/models';

describe('Mongoose model security & index configuration', () => {
  it('enforces compound unique username index scoped by businessId on StaffUser', () => {
    const indexes = StaffUser.schema.indexes();
    const hasScopedUsername = indexes.some(
      ([fields, options]) =>
        fields.businessId === 1 && fields.username === 1 && options?.unique === true,
    );
    assert.equal(hasScopedUsername, true);
  });

  it('hides passwordHash via select: false and toJSON transform', () => {
    const hashPath = StaffUser.schema.path('passwordHash');
    assert.equal(hashPath.options.select, false);

    const doc = new StaffUser({
      businessId: new Types.ObjectId(),
      roleId: new Types.ObjectId(),
      fullName: 'Test Staff',
      username: 'test.staff',
      phone: '9876543210',
      passwordHash: '$argon2id$secret',
    });
    const json = doc.toJSON();
    assert.equal('passwordHash' in json, false);
  });

  it('hides token hashes on Session and PasswordResetToken and configures TTL indexes', () => {
    assert.equal(Session.schema.path('refreshTokenHash').options.select, false);
    assert.equal(Session.schema.path('previousTokenHash').options.select, false);
    assert.equal(PasswordResetToken.schema.path('tokenHash').options.select, false);

    const sessionTtl = Session.schema
      .indexes()
      .some(
        ([fields, options]) =>
          fields.expiresAt === 1 && typeof options?.expireAfterSeconds === 'number',
      );
    const resetTtl = PasswordResetToken.schema
      .indexes()
      .some(
        ([fields, options]) =>
          fields.expiresAt === 1 && typeof options?.expireAfterSeconds === 'number',
      );
    assert.equal(sessionTtl, true);
    assert.equal(resetTtl, true);

    const sessionDoc = new Session({
      businessId: new Types.ObjectId(),
      staffUserId: new Types.ObjectId(),
      refreshTokenHash: 'hashed-token',
      previousTokenHash: 'prev-hashed-token',
      deviceLabel: 'Counter 1',
      expiresAt: new Date(Date.now() + 60000),
    });
    const sessionJson = sessionDoc.toJSON();
    assert.equal('refreshTokenHash' in sessionJson, false);
    assert.equal('previousTokenHash' in sessionJson, false);
  });

  it('marks AuditLog fields as immutable with no updatedAt timestamp', () => {
    assert.equal(AuditLog.schema.path('action').options.immutable, true);
    assert.equal(AuditLog.schema.path('businessId').options.immutable, true);
    assert.deepEqual(AuditLog.schema.get('timestamps'), { createdAt: true, updatedAt: false });
  });
});
