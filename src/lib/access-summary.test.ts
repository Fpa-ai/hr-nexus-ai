import { describe, expect, it } from 'vitest';
import {
  ENFORCED_CAPABILITIES,
  EXACT_GRANT_TO_LEGACY,
  GRANT_KEYS,
} from '@pulsefeedback/shared';
import { summarizeAccess } from './access-summary';
import { isLocked, type PermissionDef } from './permission-registry';

describe('summarizeAccess', () => {
  it('users.read + roles.read are configured AND effective; nothing is merely stored', () => {
    const s = summarizeAccess(['roles.read', 'users.read']);
    expect(s.configured.map((g) => g.key)).toEqual(['users.read', 'roles.read']);
    expect(s.effective.map((e) => e.grant.key)).toEqual(['users.read', 'roles.read']);
    expect(s.storedOnly).toEqual([]);
    expect(s.effective[0].capability.routes).toEqual(['GET /api/users']);
  });

  it('selected-but-unmapped grants are reported as stored only, never as effective', () => {
    const s = summarizeAccess(['users.read', 'roles.create', 'sessions.create', 'contacts.export']);
    expect(s.effective.map((e) => e.grant.key)).toEqual(['users.read']);
    expect(s.storedOnly.map((g) => g.key)).toEqual(['roles.create', 'contacts.export', 'sessions.create']);
  });

  it('ignores unknown keys and handles empty input', () => {
    expect(summarizeAccess([])).toEqual({ configured: [], effective: [], storedOnly: [] });
    expect(summarizeAccess(['bogus.key']).configured).toEqual([]);
  });

  it('what the screen calls effective is exactly what the API maps', () => {
    expect(Object.keys(ENFORCED_CAPABILITIES).sort()).toEqual(Object.keys(EXACT_GRANT_TO_LEGACY).sort());
    for (const [grant, cap] of Object.entries(ENFORCED_CAPABILITIES)) {
      expect(EXACT_GRANT_TO_LEGACY[grant]).toBe(cap.legacyKey);
      expect(cap.routes.length).toBeGreaterThan(0);
    }
    for (const key of Object.keys(EXACT_GRANT_TO_LEGACY)) expect(GRANT_KEYS).toContain(key);
  });

  it('selecting every grant makes exactly the six mapped ones effective', () => {
    const s = summarizeAccess(GRANT_KEYS);
    expect(s.effective).toHaveLength(6);
    expect(s.storedOnly).toHaveLength(GRANT_KEYS.length - 6);
  });
});

describe('permission locking (delegation)', () => {
  const def = { key: 'sessions.launch', sensitivity: 'sensitive' } as PermissionDef;
  it('locks keys the signed-in user may not delegate, and nothing else', () => {
    expect(isLocked(def, { readOnly: false, lockProtected: false, lockedKeys: new Set(['sessions.launch']) })).toBe(true);
    expect(isLocked(def, { readOnly: false, lockProtected: false, lockedKeys: new Set(['users.read']) })).toBe(false);
    expect(isLocked(def, { readOnly: false, lockProtected: false })).toBe(false);
    expect(isLocked(def, { readOnly: true, lockProtected: false })).toBe(true);
  });
});
