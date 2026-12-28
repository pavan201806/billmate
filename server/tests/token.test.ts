import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { generateOpaqueToken, hashToken, safeCompareHashes } from '../src/utils/token';

describe('token utilities', () => {
  it('generates unique CSPRNG opaque tokens', () => {
    const t1 = generateOpaqueToken();
    const t2 = generateOpaqueToken();
    assert.ok(t1.length >= 48);
    assert.notEqual(t1, t2);
  });

  it('hashes tokens deterministically using SHA-256 hex', () => {
    const raw = 'sample-opaque-token';
    const h1 = hashToken(raw);
    const h2 = hashToken(raw);
    assert.equal(h1.length, 64);
    assert.equal(h1, h2);
    assert.notEqual(h1, raw);
  });

  it('compares hashes in constant time safely', () => {
    const h1 = hashToken('token-a');
    const h2 = hashToken('token-b');
    assert.equal(safeCompareHashes(h1, h1), true);
    assert.equal(safeCompareHashes(h1, h2), false);
    assert.equal(safeCompareHashes(h1, 'short'), false);
  });
});
