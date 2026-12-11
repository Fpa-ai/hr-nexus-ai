'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AssignableRole, OrgUser } from '@pulsefeedback/shared';
import { errorMessage } from '@/components/contacts/modal';
import { useHasPermission } from '@/lib/use-permissions';
import {
  RolesApiError,
  assignUserRole,
  displayOwner,
  fetchAssignableRoles,
  fetchOrgUsers,
} from '@/lib/roles-api';
import { Alert, Initials, PanelHeader, SettingsCard } from './ui';

function statusFor(user: OrgUser): { label: string; warn: boolean } {
  if (user.roleName === 'Unknown') return { label: 'Role missing', warn: true };
  if (user.roleKind === 'custom') return { label: 'Custom role · configuration only', warn: false };
  return { label: 'Assigned', warn: false };
}

export function UserManagementPanel() {
  const canAssign = useHasPermission('users:write');
  const [users, setUsers] = useState<OrgUser[]>([]);
  const [assignable, setAssignable] = useState<AssignableRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const savingRef = useRef(false); // synchronous guard against double submits
  const [error, setError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersRes, rolesRes] = await Promise.all([
        fetchOrgUsers(),
        canAssign ? fetchAssignableRoles() : Promise.resolve({ items: [] as AssignableRole[] }),
      ]);
      setUsers(usersRes.items);
      setAssignable(rolesRes.items);
    } catch (e) {
      setError(errorMessage(e, 'Failed to load users'));
    } finally {
      setLoading(false);
    }
  }, [canAssign]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onRoleChange(user: OrgUser, roleId: string) {
    if (roleId === user.roleId || savingRef.current) return;
    savingRef.current = true;
    setSavingId(user.id);
    setNotice(null);
    setRowErrors((prev) => {
      const copy = { ...prev };
      delete copy[user.id];
      return copy;
    });
    try {
      const updated = await assignUserRole(user.id, roleId);
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, ...updated } : u)));
      setNotice(`Updated ${updated.name} → ${displayOwner(updated.roleName)}`);
    } catch (e) {
      // The select is controlled, so it snaps back to the saved role; the reason is shown on the row.
      setRowErrors((prev) => ({
        ...prev,
        [user.id]: e instanceof Error ? e.message : 'Failed to assign role',
      }));
      // A conflict means this row is stale: refresh quietly so the next attempt starts from truth.
      if (e instanceof RolesApiError && e.status === 409) void load();
    } finally {
      savingRef.current = false;
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <PanelHeader
        icon="users"
        title="User Management"
        description="Assign org roles to team members."
      />

      {error ? (
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <Alert tone="error">{error}</Alert>
          </div>
          <button type="button" className="btn btn-secondary h-8! text-xs!" onClick={() => void load()}>
            Retry
          </button>
        </div>
      ) : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {!loading && !error && canAssign && assignable.length === 0 ? (
        <p className="rp-note">
          There are no roles you are allowed to assign, so roles are shown read-only.
        </p>
      ) : null}
      {!canAssign ? (
        <p className="rp-note">
          You can view users and their roles, but you don’t have permission to change them.
        </p>
      ) : null}

      <SettingsCard
        title="Team members"
        aside={
          loading ? null : (
            <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent">
              {users.length} {users.length === 1 ? 'member' : 'members'}
            </span>
          )
        }
        flush
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead className="border-b border-line bg-bg/70 text-[11px] uppercase tracking-[0.1em] text-ink-muted">
              <tr>
                <th className="px-5 py-3 font-semibold sm:px-6">Member</th>
                <th className="px-5 py-3 font-semibold">Role</th>
                <th className="px-5 py-3 font-semibold sm:px-6">Locale</th>
              </tr>
            </thead>
            <tbody>
              {loading
                ? Array.from({ length: 3 }).map((_, i) => (
                    <tr key={i} className="border-b border-line last:border-b-0">
                      <td colSpan={3} className="px-5 py-4 sm:px-6">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 animate-pulse rounded-full bg-info-soft" />
                          <div className="space-y-1.5">
                            <div className="h-3.5 w-32 animate-pulse rounded bg-info-soft" />
                            <div className="h-3 w-44 animate-pulse rounded bg-info-soft" />
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))
                : users.map((user) => {
                    const status = statusFor(user);
                    // Older API responses have no canChangeRole; the server still enforces everything.
                    const changeable = canAssign && user.canChangeRole !== false && assignable.length > 0;
                    const options = assignable.some((r) => r.id === user.roleId)
                      ? assignable
                      : [{ id: user.roleId, name: user.roleName, kind: user.roleKind ?? 'system' }, ...assignable];
                    return (
                      <tr
                        key={user.id}
                        className="border-b border-line align-top transition last:border-b-0 hover:bg-bg/60"
                      >
                        <td className="px-5 py-3 sm:px-6">
                          <div className="flex items-center gap-3">
                            <Initials name={user.name} className="h-10 w-10 rounded-full text-xs ring-2 ring-white" />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-ink">{user.name}</p>
                              <p className="truncate text-xs text-ink-muted">{user.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3">
                          {changeable ? (
                            <select
                              className="min-h-10 w-full max-w-[13rem] rounded-xl border border-line bg-bg px-2.5 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent-soft disabled:opacity-60"
                              value={user.roleId}
                              disabled={savingId !== null}
                              onChange={(e) => void onRoleChange(user, e.target.value)}
                              aria-label={`Role for ${user.name}`}
                            >
                              {options.map((role) => (
                                <option
                                  key={role.id}
                                  value={role.id}
                                  disabled={!assignable.some((r) => r.id === role.id)}
                                >
                                  {displayOwner(role.name)}
                                  {role.kind === 'custom' ? ' (custom)' : ''}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="font-medium text-ink">{displayOwner(user.roleName)}</span>
                          )}
                          <p
                            className={`um-status mt-1.5 ${status.warn ? 'um-status-warn' : user.roleKind === 'custom' ? 'um-status-custom' : ''}`}
                          >
                            {savingId === user.id ? 'Saving…' : status.label}
                          </p>
                          {!changeable && canAssign && user.roleChangeBlockedReason ? (
                            <p className="mt-0.5 max-w-[16rem] text-[11px] text-ink-muted">
                              {user.roleChangeBlockedReason}
                            </p>
                          ) : null}
                          {rowErrors[user.id] ? (
                            <p role="alert" className="mt-1 max-w-[16rem] text-xs font-medium text-red-700">
                              {rowErrors[user.id]}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-5 py-3 sm:px-6">
                          <span className="rounded-md border border-line bg-bg px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                            {user.locale}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>
        {!loading && !error && users.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <span className="rp-role-chip mx-auto mb-3" aria-hidden>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
            </span>
            <p className="text-sm font-medium text-ink">No users in this organization.</p>
          </div>
        ) : null}
      </SettingsCard>
    </div>
  );
}
