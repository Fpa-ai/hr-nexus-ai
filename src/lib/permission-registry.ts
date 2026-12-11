/**
 * UI helpers around the canonical granular permission registry.
 *
 * The registry DATA lives in `@pulsefeedback/shared` (permission-registry.ts, identical copies in
 * the API and dashboard repos) — it is not redefined here. This file only derives UI groupings
 * and the pure selection helpers used by the permission editor.
 *
 * These are saved CONFIGURATION keys (resource.action). They are separate from the legacy
 * `PermissionKey` values (resource:action) the API enforces today, and no mapping is applied.
 * The API validates every submitted key again; client-side checks are for UX only.
 */
import {
  GRANT_KEYS,
  GRANT_REGISTRY,
  GRANT_RESOURCE_LABELS,
  UNREGISTERED_GRANT_AREAS,
  normalizeGrants,
  type GrantDef,
  type GrantResource,
} from '@pulsefeedback/shared';

export type PermissionDef = GrantDef;
export type PermissionResource = GrantResource;

export const ALL_PERMISSION_KEYS: readonly string[] = GRANT_KEYS;
export const UNREGISTERED_RESOURCES = UNREGISTERED_GRANT_AREAS;
export const normalizeSelection = (keys: Iterable<string>): string[] => normalizeGrants(keys);

export interface PermissionGroup {
  resource: PermissionResource;
  label: string;
  permissions: PermissionDef[];
}

export const PERMISSION_GROUPS: readonly PermissionGroup[] = (
  Object.keys(GRANT_RESOURCE_LABELS) as PermissionResource[]
).map((resource) => ({
  resource,
  label: GRANT_RESOURCE_LABELS[resource],
  permissions: GRANT_REGISTRY.filter((p) => p.resource === resource),
}));

export interface EditPolicy {
  /** Whole role is read-only. */
  readOnly: boolean;
  /** Protected (Owner-level) permissions cannot be granted. */
  lockProtected: boolean;
  /**
   * Keys the caller may NOT delegate (anything outside their own grants). UX only — the API
   * rejects them regardless. Keys already selected stay visible but cannot be toggled.
   */
  lockedKeys?: ReadonlySet<string>;
}

export function isLocked(p: PermissionDef, policy: EditPolicy): boolean {
  return (
    policy.readOnly ||
    (policy.lockProtected && p.sensitivity === 'protected') ||
    (policy.lockedKeys?.has(p.key) ?? false)
  );
}

/** Permissions a group checkbox may add/remove: unlocked and not protected. */
export function groupablePermissions(group: PermissionGroup, policy: EditPolicy): PermissionDef[] {
  return group.permissions.filter((p) => p.sensitivity !== 'protected' && !isLocked(p, policy));
}

export function togglePermission(selected: readonly string[], key: string): string[] {
  const set = new Set(selected);
  if (set.has(key)) set.delete(key);
  else set.add(key);
  return normalizeSelection(set);
}

export type GroupState = 'none' | 'some' | 'all';

export function groupState(
  group: PermissionGroup,
  selected: readonly string[],
  policy: EditPolicy,
): GroupState {
  const targets = groupablePermissions(group, policy);
  if (targets.length === 0) return 'none';
  const set = new Set(selected);
  const n = targets.filter((p) => set.has(p.key)).length;
  return n === 0 ? 'none' : n === targets.length ? 'all' : 'some';
}

/** Select or deselect every groupable permission in a group; protected/locked ones are untouched. */
export function setGroup(
  group: PermissionGroup,
  selected: readonly string[],
  checked: boolean,
  policy: EditPolicy,
): string[] {
  const set = new Set(selected);
  for (const p of groupablePermissions(group, policy)) {
    if (checked) set.add(p.key);
    else set.delete(p.key);
  }
  return normalizeSelection(set);
}

/** True when two selections contain the same keys (order-insensitive). */
export function sameSelection(a: readonly string[], b: readonly string[]): boolean {
  return normalizeSelection(a).join('|') === normalizeSelection(b).join('|');
}
