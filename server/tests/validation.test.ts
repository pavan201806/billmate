import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { envSchema } from '../src/config/env';
import { formatZodIssues } from '../src/middleware/validate';
import {
  businessCodeSchema,
  normalizedEmailSchema,
  normalizedUsernameSchema,
  objectIdSchema,
  passwordSchema,
  phoneSchema,
  seedProvisionSchema,
} from '../src/modules/auth/auth.schemas';

describe('Zod validation schemas', () => {
  it('normalizes and validates usernames', () => {
    assert.equal(normalizedUsernameSchema.parse('  Rajesh.Owner  '), 'rajesh.owner');
    assert.equal(normalizedUsernameSchema.safeParse('ab').success, false);
    assert.equal(normalizedUsernameSchema.safeParse('bad user!').success, false);
  });

  it('normalizes and validates email addresses', () => {
    assert.equal(normalizedEmailSchema.parse('  Owner@Example.COM '), 'owner@example.com');
    assert.equal(normalizedEmailSchema.safeParse('not-an-email').success, false);
  });

  it('normalizes and validates business codes', () => {
    assert.equal(businessCodeSchema.parse(' sbm01 '), 'SBM01');
    assert.equal(businessCodeSchema.safeParse('a').success, false);
  });

  it('normalizes and validates 10-digit Indian mobile numbers', () => {
    assert.equal(phoneSchema.parse('+91 98765-43210'), '9876543210');
    assert.equal(phoneSchema.safeParse('12345').success, false);
  });

  it('enforces password policy', () => {
    assert.equal(passwordSchema.safeParse('ValidPass1').success, true);
    assert.equal(passwordSchema.safeParse('short1').success, false);
    assert.equal(passwordSchema.safeParse('OnlyLetters').success, false);
    assert.equal(passwordSchema.safeParse('123456789').success, false);
  });

  it('validates Mongo ObjectIds', () => {
    assert.equal(objectIdSchema.safeParse('507f1f77bcf86cd799439011').success, true);
    assert.equal(objectIdSchema.safeParse('invalid-id').success, false);
  });

  it('validates complete seed provisioning payload and strips unknown keys', () => {
    const parsed = seedProvisionSchema.parse({
      businessName: 'Sri Balaji Mart',
      businessCode: 'sbm01',
      ownerName: 'Rajesh Sharma',
      ownerUsername: 'Rajesh.Owner',
      ownerEmail: 'OWNER@EXAMPLE.COM',
      ownerPhone: '+91 98765 43210',
      ownerPassword: 'Password123',
      unexpectedField: 'should-be-stripped',
    });
    assert.equal(parsed.businessCode, 'SBM01');
    assert.equal(parsed.ownerUsername, 'rajesh.owner');
    assert.equal(parsed.ownerPhone, '9876543210');
    assert.equal('unexpectedField' in parsed, false);
  });

  it('validates production environment requirements', () => {
    const missingProd = envSchema.safeParse({ NODE_ENV: 'production' });
    assert.equal(missingProd.success, false);

    const badMongo = envSchema.safeParse({
      NODE_ENV: 'development',
      MONGODB_URI: 'postgres://invalid',
    });
    assert.equal(badMongo.success, false);

    const badCookie = envSchema.safeParse({
      NODE_ENV: 'development',
      COOKIE_SAME_SITE: 'none',
      COOKIE_SECURE: 'false',
    });
    assert.equal(badCookie.success, false);

    const validProd = envSchema.safeParse({
      NODE_ENV: 'production',
      PORT: '5000',
      CLIENT_ORIGIN: 'https://billmate.example.com',
      MONGODB_URI: 'mongodb+srv://cluster.example.mongodb.net/billmate',
      JWT_ACCESS_SECRET: 'a'.repeat(32),
    });
    assert.equal(validProd.success, true);
  });

  it('formats Zod issues cleanly by field path', () => {
    const formatted = formatZodIssues([
      { path: ['owner', 'username'], message: 'Too short' },
      { path: [], message: 'Invalid object' },
    ]);
    assert.deepEqual(formatted, {
      'owner.username': ['Too short'],
      _root: ['Invalid object'],
    });
  });
});
