'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  REGISTRY_VERSION,
  normalizeRoleName,
  type CustomRoleItem,
  type CustomRolesResponse,
  type RoleProfileItem,
  type RoleProfilesResponse,
} from '@pulsefeedback/shared';
import {
  ALL_PERMISSION_KEYS,
  sameSelection,
  type EditPolicy,
} from '@/lib/permission-registry';
import {
  RolesApiError,
  createCustomRole,
  deleteCustomRole,
  fetchCustomRoles,
  fetchRoleProfiles,
  saveRoleGrants,
  updateCustomRole,
} from '@/lib/roles-api';
import { CustomRoleEditor, type CustomRoleDraft } from './custom-role-editor';
import { PermissionEditor } from './permission-editor';
import { suggestedPermissionsFor } from './role-prototype-permissions';
import { Alert, PanelHeader } from './ui';

function userCountLabel(n: number | null): string {
  if (n === null) return 'Not assignable yet';
  return `${n} ${n === 1 ? 'user' : 'users'}`;
}

function savedGrants(item: RoleProfileItem): string[] {
  return item.config?.grants ?? [];
}

// Selection keys: a profile's own key, `custom:<id>` for a saved custom role, or NEW_KEY.
const NEW_KEY = '__new__';
const customSelKey = (id: string) => `custom:${id}`;
const EMPTY_DRAFT: CustomRoleDraft = { name: '', description: '', grants: [] };

function baseDraft(role: CustomRoleItem | null): CustomRoleDraft {
  return role
    ? { name: role.name, description: role.description, grants: role.grants }
    : EMPTY_DRAFT;
}

export function RolesPermissionsPanel() {
  const [data, setData] = useState<RoleProfilesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  // Unsaved edits only, keyed by profileKey. A key absent here means "no pending edits".
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});

  const [savingKey, setSavingKey] = useState<string | null>(null);
  const savingRef = useRef(false); // synchronous guard against double submits
  const [saveError, setSaveError] = useState<{
    key: string;
    message: string;
    conflict: boolean;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Custom roles (Stage 5). Drafts are keyed by role id, or 'new' for the unsaved new role.
  const [custom, setCustom] = useState<CustomRolesResponse | null>(null);
  const [customError, setCustomError] = useState<string | null>(null);
  const [customDrafts, setCustomDrafts] = useState<Record<string, CustomRoleDraft>>({});
  const [customSavingKey, setCustomSavingKey] = useState<string | null>(null);
  const [customSaveError, setCustomSaveError] = useState<{
    key: string;
    message: string;
    conflict: boolean;
  } | null>(null);
  const detailsRef = useRef<HTMLElement>(null);

  const load = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    setLoadError(null);
    setCustomError(null);
    try {
      // Independent requests: custom roles failing must not hide the system role directory.
      const [profilesRes, customRes] = await Promise.allSettled([
        fetchRoleProfiles(),
        fetchCustomRoles(),
      ]);
      if (customRes.status === 'fulfilled') setCustom(customRes.value);
      else {
        setCustomError(
          customRes.reason instanceof Error ? customRes.reason.message : 'Failed to load custom roles',
        );
      }
      if (profilesRes.status === 'rejected') {
        const e: unknown = profilesRes.reason;
        setLoadError(e instanceof Error ? e.message : 'Failed to load roles');
        return false;
      }
      setData(profilesRes.value);
      return true;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const items = useMemo(() => data?.items ?? [], [data]);
  const registryMismatch = !!data && data.registryVersion !== REGISTRY_VERSION;

  const isDirty = useCallback(
    (item: RoleProfileItem) => {
      const draft = drafts[item.profileKey];
      return draft !== undefined && !sameSelection(draft, savedGrants(item));
    },
    [drafts],
  );
  const customItems = useMemo(() => custom?.items ?? [], [custom]);

  const customDirty = useCallback(
    (draftKey: string) => {
      const draft = customDrafts[draftKey];
      if (draft === undefined) return false;
      const base = baseDraft(customItems.find((r) => r.id === draftKey) ?? null);
      return (
        normalizeRoleName(draft.name) !== base.name ||
        draft.description.trim() !== base.description.trim() ||
        !sameSelection(draft.grants, base.grants)
      );
    },
    [customDrafts, customItems],
  );
  const anyDirty = items.some(isDirty) || Object.keys(customDrafts).some(customDirty);

  // Warn before leaving the page with unsaved edits.
  useEffect(() => {
    if (!anyDirty) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [anyDirty]);

  const filteredCustom = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customItems;
    return customItems.filter(
      (r) => r.name.toLowerCase().includes(q) || r.description.toLowerCase().includes(q),
    );
  }, [customItems, query]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (r) => r.name.toLowerCase().includes(q) || r.description.toLowerCase().includes(q),
    );
  }, [items, query]);

  const activeKey = selectedKey ?? items[0]?.profileKey ?? null;
  // Only show details for a role that is currently visible in the filtered list.
  const selected = filtered.find((r) => r.profileKey === activeKey);
  const creating = activeKey === NEW_KEY;
  const selectedCustom =
    activeKey?.startsWith('custom:') === true
      ? (customItems.find((r) => customSelKey(r.id) === activeKey) ?? null)
      : null;
  const customDraftKey = creating ? 'new' : (selectedCustom?.id ?? null);

  function selectRole(key: string) {
    setSelectedKey(key);
    setNotice(null);
    if (window.matchMedia('(max-width: 1279px)').matches) {
      requestAnimationFrame(() =>
        detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      );
    }
  }

  function setDraft(key: string, next: string[] | null) {
    setNotice(null);
    setDrafts((prev) => {
      const copy = { ...prev };
      if (next === null) delete copy[key];
      else copy[key] = next;
      return copy;
    });
  }

  async function save(item: RoleProfileItem) {
    const draft = drafts[item.profileKey];
    if (draft === undefined || savingRef.current) return;
    savingRef.current = true;
    setSavingKey(item.profileKey);
    setSaveError(null);
    setNotice(null);
    try {
      const updated = await saveRoleGrants(item.profileKey, {
        grants: draft,
        expectedVersion: item.config?.version ?? 0,
      });
      setData((prev) =>
        prev
          ? { ...prev, items: prev.items.map((i) => (i.profileKey === updated.profileKey ? updated : i)) }
          : prev,
      );
      setDraft(item.profileKey, null);
      setNotice(
        `Saved ${updated.name} (version ${updated.config?.version ?? 1}). This stores configuration only — API access is unchanged.`,
      );
    } catch (e) {
      // Edits are kept: only the error is recorded.
      const status = e instanceof RolesApiError ? e.status : 0;
      setSaveError({
        key: item.profileKey,
        message: e instanceof Error ? e.message : 'Failed to save',
        conflict: status === 409,
      });
    } finally {
      savingRef.current = false;
      setSavingKey(null);
    }
  }

  async function refreshKeepingEdits() {
    const ok = await load();
    if (ok) {
      setSaveError(null);
      setNotice('Latest version loaded. Review your changes, then save again.');
    }
  }

  function setCustomDraft(draftKey: string, next: CustomRoleDraft | null) {
    setNotice(null);
    setCustomDrafts((prev) => {
      const copy = { ...prev };
      if (next === null) delete copy[draftKey];
      else copy[draftKey] = next;
      return copy;
    });
  }

  async function saveCustom(draftKey: string, role: CustomRoleItem | null) {
    const draft = customDrafts[draftKey];
    if (draft === undefined || savingRef.current) return;
    savingRef.current = true;
    setCustomSavingKey(draftKey);
    setCustomSaveError(null);
    setNotice(null);
    let savedId: string;
    try {
      const input = {
        name: draft.name,
        description: draft.description,
        grants: draft.grants,
      };
      const saved = role
        ? await updateCustomRole(role.id, { ...input, expectedVersion: role.version })
        : await createCustomRole(input);
      savedId = saved.id;
    } catch (e) {
      // Edits are kept: only the error is recorded.
      setCustomSaveError({
        key: draftKey,
        message: e instanceof Error ? e.message : 'Failed to save',
        conflict: e instanceof RolesApiError && e.status === 409 && role !== null,
      });
      savingRef.current = false;
      setCustomSavingKey(null);
      return;
    }
    // Saved. Drop the draft first (it also clears the notice), then reload from the backend
    // rather than trusting local state and show the success message.
    setCustomDraft(draftKey, null);
    try {
      setCustom(await fetchCustomRoles());
      setCustomError(null);
      setNotice(
        role
          ? `Saved ${draft.name.trim()}. This stores configuration only — API access is unchanged.`
          : `Created ${draft.name.trim()}. It stores configuration only and adds no API access yet.`,
      );
    } catch {
      setNotice('Saved, but the latest list could not be reloaded. Refresh to see it.');
    }
    setSelectedKey(customSelKey(savedId));
    savingRef.current = false;
    setCustomSavingKey(null);
  }

  async function removeCustom(role: CustomRoleItem) {
    // Rejects on failure so the confirmation dialog can show the server's reason.
    await deleteCustomRole(role.id);
    setCustomDraft(role.id, null);
    setSelectedKey(null);
    try {
      setCustom(await fetchCustomRoles());
    } catch {
      setCustom((prev) => (prev ? { ...prev, items: prev.items.filter((r) => r.id !== role.id) } : prev));
    }
    setNotice(`Deleted ${role.name}.`);
  }

  async function reloadCustomKeepingEdits() {
    try {
      setCustom(await fetchCustomRoles());
      setCustomSaveError(null);
      setNotice('Latest version loaded. Review your changes, then save again.');
    } catch (e) {
      setCustomSaveError((prev) =>
        prev ? { ...prev, message: e instanceof Error ? e.message : 'Could not reload' } : prev,
      );
    }
  }

  // Grants the caller may not delegate are locked in the editor (the API enforces this anyway).
  const lockedKeys = useMemo(
    () =>
      new Set(
        ALL_PERMISSION_KEYS.filter((k) => !(custom?.delegableGrants ?? []).includes(k)),
      ),
    [custom],
  );
  const customPolicy: EditPolicy = {
    readOnly:
      registryMismatch || (creating ? !custom?.canCreate : !selectedCustom?.editable),
    lockProtected: false,
    lockedKeys,
  };
  const customReadOnlyReason = registryMismatch
    ? 'Editing is turned off until the dashboard is updated.'
    : creating
      ? (custom?.createBlockedReason ?? null)
      : (selectedCustom?.editBlockedReason ?? null);

  const editPolicy: EditPolicy | null = selected
    ? { readOnly: !selected.editable || registryMismatch, lockProtected: false }
    : null;

  return (
    <div>
      <PanelHeader
        icon="roles"
        title="Roles & Permissions"
        description="Browse role profiles and configure their permissions."
        actions={
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <button
              type="button"
              className="btn btn-primary disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!custom?.canCreate || registryMismatch}
              title={custom && !custom.canCreate ? (custom.createBlockedReason ?? undefined) : undefined}
              onClick={() => selectRole(NEW_KEY)}
            >
              Create Role
            </button>
            {custom && !custom.canCreate && custom.createBlockedReason ? (
              <span className="max-w-[16rem] text-[11px] text-ink-muted sm:text-right">
                {custom.createBlockedReason}
              </span>
            ) : null}
          </div>
        }
      />

      {registryMismatch ? (
        <div className="mt-4">
          <Alert tone="error">
            The permission list in this dashboard is out of date with the server, so editing is
            turned off. Please update the dashboard and reload.
          </Alert>
        </div>
      ) : null}

      {loadError ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <Alert tone="error">{loadError}</Alert>
          </div>
          <button type="button" className="btn btn-secondary h-8! text-xs!" onClick={() => void load()}>
            Retry
          </button>
        </div>
      ) : null}

      {notice ? (
        <div className="mt-4">
          <Alert tone="success">{notice}</Alert>
        </div>
      ) : null}

      {data ? (
        <dl className="mt-5 grid grid-cols-3 gap-3" aria-label="Role overview">
          <div className="rp-stat rp-stat-roles">
            <dt>System roles</dt>
            <dd>{items.filter((i) => i.kind === 'system').length}</dd>
          </div>
          <div className="rp-stat rp-stat-custom">
            <dt>Custom roles</dt>
            <dd>{customItems.length}</dd>
          </div>
          <div className="rp-stat rp-stat-users">
            <dt>Users with roles</dt>
            <dd>
              {items.reduce((n, i) => n + (i.userCount ?? 0), 0) +
                customItems.reduce((n, r) => n + r.userCount, 0)}
            </dd>
          </div>
        </dl>
      ) : null}

      <div className="relative mt-4">
        <label htmlFor="role-search" className="sr-only">
          Search roles
        </label>
        <svg
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <circle cx="11" cy="11" r="7" />
          <path d="M21 21l-4.3-4.3" />
        </svg>
        <input
          id="role-search"
          type="search"
          className="rp-input bg-bg-elevated pl-10!"
          placeholder="Search roles by name or description"
          value={query}
          disabled={!data}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[17rem_minmax(0,1fr)]">
        <section aria-label="Role directory">
          {data ? <h3 className="rp-section-label mb-2 px-1">System roles</h3> : null}
          {loading && !data ? (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1" aria-busy="true">
              {Array.from({ length: 4 }).map((_, i) => (
                <li
                  key={i}
                  className="h-24 animate-pulse rounded-2xl border border-line bg-bg-elevated shadow-[var(--card-shadow)]"
                />
              ))}
            </ul>
          ) : !data ? null : items.length === 0 ? (
            <div className="rounded-2xl border border-line bg-bg-elevated px-5 py-10 text-center shadow-[var(--card-shadow)]">
              <p className="text-sm font-medium text-ink">No role profiles available</p>
              <p className="mt-1 text-sm text-ink-muted">The server returned no role profiles.</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-line bg-bg-elevated px-5 py-10 text-center shadow-[var(--card-shadow)]">
              <p className="text-sm font-medium text-ink">No roles match “{query.trim()}”</p>
              <p className="mt-1 text-sm text-ink-muted">Try a different name or keyword.</p>
              <button type="button" className="btn btn-secondary mt-4" onClick={() => setQuery('')}>
                Clear search
              </button>
            </div>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
              {filtered.map((role) => {
                const active = role.profileKey === selected?.profileKey;
                return (
                  <li key={role.profileKey}>
                    <button
                      type="button"
                      onClick={() => selectRole(role.profileKey)}
                      aria-pressed={active}
                      className={`rp-card ${active ? 'rp-card-active' : ''}`}
                    >
                      <div className="flex items-start gap-3">
                        <span className="rp-role-chip" aria-hidden>
                          {role.name.trim().charAt(0).toUpperCase() || '?'}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="rp-eyebrow">{role.kind === 'template' ? 'Template' : 'System role'}</p>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-serif text-lg leading-snug text-ink">{role.name}</h3>
                            <span className="rp-pill">{userCountLabel(role.userCount)}</span>
                          </div>
                          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{role.description}</p>
                          {isDirty(role) ? (
                            <p className="rp-unsaved mt-2">Unsaved changes</p>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {data ? (
            <div className="mt-6" aria-label="Custom roles">
              <h3 className="rp-section-label px-1">Custom roles</h3>
              {customError ? (
                <p role="alert" className="mt-2 rounded-xl border border-line bg-warn-soft px-3 py-2 text-xs text-ink">
                  {customError}{' '}
                  <button type="button" className="underline" onClick={() => void load()}>
                    Retry
                  </button>
                </p>
              ) : customItems.length === 0 ? (
                <p className="mt-2 rounded-2xl border border-dashed border-line bg-bg-elevated px-4 py-5 text-center text-sm text-ink-muted">
                  No custom roles yet.
                </p>
              ) : filteredCustom.length === 0 ? (
                <p className="mt-2 rounded-2xl border border-dashed border-line bg-bg-elevated px-4 py-5 text-center text-sm text-ink-muted">
                  No custom roles match “{query.trim()}”.
                </p>
              ) : (
                <ul className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                  {filteredCustom.map((role) => {
                    const active = activeKey === customSelKey(role.id);
                    return (
                      <li key={role.id}>
                        <button
                          type="button"
                          onClick={() => selectRole(customSelKey(role.id))}
                          aria-pressed={active}
                          className={`rp-card ${active ? 'rp-card-active' : ''}`}
                        >
                          <div className="flex items-start gap-3">
                            <span className="rp-role-chip" aria-hidden>
                              {role.name.trim().charAt(0).toUpperCase() || '?'}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="rp-eyebrow">Custom role</p>
                              <div className="flex items-start justify-between gap-2">
                                <h3 className="font-serif text-lg leading-snug text-ink">{role.name}</h3>
                                <span className="rp-pill">{userCountLabel(role.userCount)}</span>
                              </div>
                              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                                {role.description}
                              </p>
                              {customDirty(role.id) ? (
                                <p className="rp-unsaved mt-2">Unsaved changes</p>
                              ) : null}
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {customDirty('new') ? (
                <button
                  type="button"
                  className="rp-unsaved mt-3 w-full rounded-xl border border-dashed border-accent/40 bg-accent-soft/40 px-3 py-2 text-left"
                  onClick={() => selectRole(NEW_KEY)}
                >
                  Unsaved new role
                </button>
              ) : null}
            </div>
          ) : null}

          {data && data.unlinkedLegacyRoles.length > 0 ? (
            <div className="mt-4 rounded-2xl border border-line bg-bg-elevated p-4 text-xs text-ink-muted shadow-[var(--card-shadow)]">
              <p className="font-medium text-ink">Other existing roles</p>
              <p className="mt-1">These are not part of the profiles above and are unchanged.</p>
              <ul className="mt-2 space-y-1">
                {data.unlinkedLegacyRoles.map((r) => (
                  <li key={r.id} className="flex justify-between gap-2">
                    <span>{r.name}</span>
                    <span>{userCountLabel(r.userCount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        <aside ref={detailsRef} aria-label="Role details" className="min-w-0 scroll-mt-4">
          <div className="rp-panel">
            {loading && !data ? (
              <div className="space-y-3" aria-busy="true">
                <div className="h-6 w-1/3 animate-pulse rounded bg-info-soft" />
                <div className="h-4 w-2/3 animate-pulse rounded bg-info-soft" />
                <div className="h-40 animate-pulse rounded bg-info-soft" />
              </div>
            ) : customDraftKey !== null && (creating || selectedCustom) ? (
              <CustomRoleEditor
                key={customDraftKey}
                mode={creating ? 'create' : 'edit'}
                role={selectedCustom}
                draft={customDrafts[customDraftKey] ?? baseDraft(selectedCustom)}
                policy={customPolicy}
                readOnlyReason={customReadOnlyReason}
                dirty={customDirty(customDraftKey)}
                saving={customSavingKey === customDraftKey}
                serverError={customSaveError?.key === customDraftKey ? customSaveError.message : null}
                conflict={customSaveError?.key === customDraftKey && customSaveError.conflict}
                onChange={(next) => setCustomDraft(customDraftKey, next)}
                onSave={() => void saveCustom(customDraftKey, selectedCustom)}
                onDiscard={() => {
                  setCustomSaveError(null);
                  setCustomDraft(customDraftKey, null);
                }}
                onDelete={() => (selectedCustom ? removeCustom(selectedCustom) : Promise.resolve())}
                onReloadLatest={() => void reloadCustomKeepingEdits()}
              />
            ) : selected && editPolicy ? (
              <>
                <div className="flex items-start gap-3.5">
                  <span className="rp-role-chip rp-role-chip-lg" aria-hidden>
                    {selected.name.trim().charAt(0).toUpperCase() || '?'}
                  </span>
                  <div className="flex min-w-0 flex-1 items-start justify-between gap-2">
                    <h3 className="font-serif text-2xl leading-tight text-ink">{selected.name}</h3>
                    <span className="rp-tag shrink-0 bg-accent-soft text-accent">
                      {selected.kind === 'template' ? 'Template' : 'System role'}
                    </span>
                  </div>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">{selected.description}</p>

                <dl className="mt-4 divide-y divide-line rounded-xl border border-line bg-bg px-4 text-sm">
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-ink-muted">Assigned users</dt>
                    <dd className="font-medium text-ink">
                      {selected.userCount === null ? (
                        <span className="font-normal text-ink-muted">Unavailable — not assignable yet</span>
                      ) : (
                        selected.userCount
                      )}
                    </dd>
                  </div>
                </dl>

                {selected.legacyRole ? (
                  <details className="mt-3 rounded-xl border border-line px-4 py-2.5">
                    <summary className="cursor-pointer text-sm font-medium text-ink-muted hover:text-ink">
                      Current access in the app ({selected.legacyRole.permissions.length} legacy
                      permissions)
                    </summary>
                    <p className="mt-2 text-xs text-ink-muted">
                      This is what the “{selected.legacyRole.name}” role can actually do today. It is
                      read-only here and is not changed by the settings below.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {selected.legacyRole.permissions.map((p) => (
                        <span
                          key={p}
                          className="rounded-md border border-line bg-bg px-2 py-0.5 font-mono text-[11px] text-ink-muted"
                        >
                          {p}
                        </span>
                      ))}
                    </div>
                  </details>
                ) : null}

                {saveError && saveError.key === selected.profileKey ? (
                  <div role="alert" className="mt-4 rounded-xl border border-[#e2c3ae] bg-warn-soft px-4 py-3 text-sm text-ink">
                    <p>
                      {saveError.conflict
                        ? 'These permissions were changed by someone else since you opened them. '
                        : 'Could not save. '}
                      {saveError.message}
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">Your edits are still here.</p>
                    {saveError.conflict ? (
                      <button
                        type="button"
                        className="btn btn-secondary mt-2 h-8! text-xs!"
                        onClick={() => void refreshKeepingEdits()}
                      >
                        Load latest and keep my edits
                      </button>
                    ) : null}
                  </div>
                ) : null}

                <PermissionEditor
                  key={selected.profileKey}
                  roleName={selected.name}
                  selected={drafts[selected.profileKey] ?? savedGrants(selected)}
                  policy={editPolicy}
                  readOnlyReason={
                    registryMismatch ? 'Editing is turned off until the dashboard is updated.' : selected.readOnlyReason
                  }
                  dirty={isDirty(selected)}
                  saving={savingKey === selected.profileKey}
                  savedVersion={selected.config?.version ?? null}
                  canUseSuggested={
                    !editPolicy.readOnly &&
                    selected.config === null &&
                    drafts[selected.profileKey] === undefined &&
                    suggestedPermissionsFor(selected.profileKey).length > 0
                  }
                  onUseSuggested={() =>
                    setDraft(selected.profileKey, suggestedPermissionsFor(selected.profileKey))
                  }
                  onChange={(next) => setDraft(selected.profileKey, next)}
                  onClearAll={() => setDraft(selected.profileKey, [])}
                  onDiscard={() => {
                    setSaveError(null);
                    setDraft(selected.profileKey, null);
                  }}
                  onSave={() => void save(selected)}
                />
              </>
            ) : (
              <div className="py-10 text-center">
                <span className="rp-role-chip mx-auto mb-3" aria-hidden>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 3l8 4v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V7l8-4z" />
                  </svg>
                </span>
                <p className="text-sm font-medium text-ink">No role selected</p>
                <p className="mt-1 text-sm text-ink-muted">
                  {filtered.length === 0
                    ? 'No roles match your search.'
                    : 'Select a role from the list to see its details.'}
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
