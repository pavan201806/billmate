import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashPassword, verifyPassword } from '../src/utils/password';

describe('password utilities (Argon2id)', () => {
  it('hashes a password using argon2id and verifies matching plaintext', async () => {
    const hash = await hashPassword('StrongPass123');
    assert.ok(hash.startsWith('$argon2id$'), 'Hash should use argon2id format');
    assert.equal(await verifyPassword(hash, 'StrongPass123'), true);
    assert.equal(await verifyPassword(hash, 'WrongPass123'), false);
  });

  it('produces different salted hashes for identical passwords', async () => {
    const hash1 = await hashPassword('SamePassword1');
    const hash2 = await hashPassword('SamePassword1');
    assert.notEqual(hash1, hash2);
  });

  it('rejects empty passwords during hashing', async () => {
    await assert.rejects(() => hashPassword(''));
  });

  it('returns false safely on invalid or empty verification inputs', async () => {
    assert.equal(await verifyPassword('', 'SomePassword1'), false);
    assert.equal(await verifyPassword('$argon2id$invalid', 'SomePassword1'), false);
  });
});
