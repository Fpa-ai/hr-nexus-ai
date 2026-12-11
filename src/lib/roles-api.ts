import type {
  AssignableRole,
  CreateCustomRoleInput,
  CustomRoleItem,
  CustomRolesResponse,
  OrgUser,
  RoleProfileItem,
  RoleProfilesResponse,
  UpdateCustomRoleInput,
  UpdateRoleGrantsInput,
} from '@pulsefeedback/shared';
import { ApiError, authFetch, messageFrom } from './api';

/**
 * Keeps the HTTP status, which `apiFetch` discards — the editor needs it to tell a version
 * conflict (409) from a permission error (403) or a validation error (400).
 * Authentication is reused from lib/api.ts (`authFetch`); nothing is bypassed.
 */
export class RolesApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'RolesApiError';
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await authFetch(path, init);
  } catch (e) {
    if (e instanceof ApiError) throw new RolesApiError(e.message, e.status);
    throw e;
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new RolesApiError(messageFrom(text, res.status), res.status);
  }
  return (await res.json()) as T;
}

/** Display-only rename: the backend still identifies this role as "Owner". */
export function displayOwner(text: string): string {
  return text.replace(/\bOwners\b/g, 'Super Admins').replace(/\bOwner\b/g, 'Super Admin');
}

export async function fetchRoleProfiles(): Promise<RoleProfilesResponse> {
  const res = await call<RoleProfilesResponse>('/api/roles/profiles');
  return {
    ...res,
    items: res.items.map((i) => ({
      ...i,
      name: displayOwner(i.name),
      description: displayOwner(i.description),
      readOnlyReason: i.readOnlyReason ? displayOwner(i.readOnlyReason) : i.readOnlyReason,
    })),
  };
}

export function saveRoleGrants(
  profileKey: string,
  input: UpdateRoleGrantsInput,
): Promise<RoleProfileItem> {
  return call<RoleProfileItem>(`/api/roles/profiles/${encodeURIComponent(profileKey)}/grants`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

// ---- Custom roles & assignment (Stage 5) -----------------------------------------------------

export async function fetchCustomRoles(): Promise<CustomRolesResponse> {
  const res = await call<CustomRolesResponse>('/api/roles/custom');
  return {
    ...res,
    createBlockedReason: res.createBlockedReason ? displayOwner(res.createBlockedReason) : res.createBlockedReason,
  };
}

export function createCustomRole(input: CreateCustomRoleInput): Promise<CustomRoleItem> {
  return call<CustomRoleItem>('/api/roles/custom', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateCustomRole(
  id: string,
  input: UpdateCustomRoleInput,
): Promise<CustomRoleItem> {
  return call<CustomRoleItem>(`/api/roles/custom/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deleteCustomRole(id: string): Promise<{ deleted: true }> {
  return call<{ deleted: true }>(`/api/roles/custom/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function fetchAssignableRoles(): Promise<{ items: AssignableRole[] }> {
  return call<{ items: AssignableRole[] }>('/api/users/assignable-roles');
}

export function fetchOrgUsers(): Promise<{ items: OrgUser[] }> {
  return call<{ items: OrgUser[] }>('/api/users');
}

export function assignUserRole(userId: string, roleId: string): Promise<OrgUser> {
  return call<OrgUser>(`/api/users/${encodeURIComponent(userId)}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ roleId }),
  });
}
