import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ROLE_DEFAULT_PERMISSIONS,
  hasPermission,
  resolveEffectivePermissions,
} from '../src/modules/auth/auth.constants';

describe('role and permission helpers', () => {
  it('merges granted overrides and removes revoked overrides', () => {
    const effective = resolveEffectivePermissions(
      ROLE_DEFAULT_PERMISSIONS.BILLING,
      ['pos:edit_wholesale_rate'],
      ['billing:view_history'],
    );
    assert.equal(effective.includes('billing:create'), true);
    assert.equal(effective.includes('pos:edit_wholesale_rate'), true);
    assert.equal(effective.includes('billing:view_history'), false);
  });

  it('grants every permission when app:full_access is present', () => {
    const ownerEffective = resolveEffectivePermissions(ROLE_DEFAULT_PERMISSIONS.OWNER);
    assert.equal(hasPermission(ownerEffective, 'inventory:approve_writeoff'), true);
    assert.equal(hasPermission(ownerEffective, 'pos:edit_wholesale_rate'), true);
  });

  it('restricts billing staff without override', () => {
    const billingEffective = resolveEffectivePermissions(ROLE_DEFAULT_PERMISSIONS.BILLING);
    assert.equal(hasPermission(billingEffective, 'billing:create'), true);
    assert.equal(hasPermission(billingEffective, 'admin:staff_settings'), false);
  });
});
