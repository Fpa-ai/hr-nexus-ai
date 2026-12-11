'use client';

import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/contacts/confirm-dialog';
import {
  ALL_PERMISSION_KEYS,
  PERMISSION_GROUPS,
  UNREGISTERED_RESOURCES,
  groupState,
  groupablePermissions,
  isLocked,
  setGroup,
  togglePermission,
  type EditPolicy,
  type PermissionGroup,
} from '@/lib/permission-registry';

function GroupCheckbox({
  checked,
  indeterminate,
  disabled,
  label,
  title,
  onChange,
}: {
  checked: boolean;
  indeterminate: boolean;
  disabled: boolean;
  label: string;
  title?: string;
  onChange: (next: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      className="rp-check"
      checked={checked}
      disabled={disabled}
      title={title}
      aria-label={label}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}

function GroupSection({
  group,
  selected,
  policy,
  onChange,
  enforcedKeys,
}: {
  group: PermissionGroup;
  selected: string[];
  policy: EditPolicy;
  onChange: (next: string[]) => void;
  enforcedKeys?: ReadonlySet<string>;
}) {
  const state = groupState(group, selected, policy);
  const groupable = groupablePermissions(group, policy);
  const chosen = group.permissions.filter((p) => selected.includes(p.key)).length;
  const hasProtected = group.permissions.some((p) => p.sensitivity === 'protected');

  return (
    <section className="rp-group">
      <header className="rp-group-head">
        <label className="flex items-center gap-2.5 text-sm font-medium text-ink">
          <GroupCheckbox
            checked={state === 'all'}
            indeterminate={state === 'some'}
            disabled={groupable.length === 0}
            label={`Select all ${group.label} permissions`}
            title={
              groupable.length === 0
                ? 'Protected permissions must be chosen individually'
                : 'Select all (protected permissions are not included)'
            }
            onChange={(checked) => onChange(setGroup(group, selected, checked, policy))}
          />
          {group.label}
        </label>
        <span className="rounded-full bg-bg-elevated px-2 py-0.5 text-xs font-medium tabular-nums text-ink-muted">
          {chosen} / {group.permissions.length}
        </span>
      </header>
      {group.permissions.length > 0 ? (
        <div className="rp-bar" aria-hidden>
          <span style={{ width: `${(chosen / group.permissions.length) * 100}%` }} />
        </div>
      ) : null}

      {group.permissions.length === 0 ? (
        <p className="px-3.5 py-3 text-sm text-ink-muted">No permissions defined for this area.</p>
      ) : (
        <ul className="divide-y divide-line">
          {group.permissions.map((p) => {
            const locked = isLocked(p, policy);
            const checked = selected.includes(p.key);
            return (
              <li key={p.key}>
                <label
                  className={`rp-row ${locked ? 'rp-row-locked' : 'cursor-pointer'}`}
                >
                  <input
                    type="checkbox"
                    className="rp-check mt-0.5"
                    checked={checked}
                    disabled={locked}
                    onChange={() => onChange(togglePermission(selected, p.key))}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-sm font-medium text-ink">{p.name}</span>
                      <code className="rounded bg-info-soft px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                        {p.key}
                      </code>
                      {enforcedKeys?.has(p.key) ? (
                        <span className="rp-tag bg-accent-soft text-accent">
                          takes effect
                        </span>
                      ) : enforcedKeys && checked ? (
                        <span
                          className="rp-tag border border-line text-ink-muted"
                          title="Saved with the role, but the API does not use it to grant access yet."
                        >
                          stored only
                        </span>
                      ) : null}
                      {p.sensitivity !== 'standard' ? (
                        <span
                          className={`rp-tag ${
                            p.sensitivity === 'protected'
                              ? 'bg-warn-soft text-ink'
                              : 'bg-info-soft text-ink-muted'
                          }`}
                        >
                          {p.sensitivity}
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-xs text-ink-muted">{p.description}</span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {hasProtected ? (
        <p className="border-t border-line px-3.5 py-2 text-[11px] text-ink-muted">
          Protected permissions are never added by “select all”.
        </p>
      ) : null}
    </section>
  );
}

export function PermissionEditor({
  roleName,
  selected,
  policy,
  readOnlyReason,
  dirty,
  saving,
  savedVersion,
  canUseSuggested,
  onUseSuggested,
  onChange,
  onSave,
  onDiscard,
  onClearAll,
  saveLabel = 'Save changes',
  unsavedLabel,
  enforcedKeys,
  note,
}: {
  roleName: string;
  selected: string[];
  policy: EditPolicy;
  readOnlyReason?: string | null;
  dirty: boolean;
  saving: boolean;
  /** Saved config version, or null when this profile has never been saved. */
  savedVersion: number | null;
  canUseSuggested: boolean;
  onUseSuggested: () => void;
  onChange: (next: string[]) => void;
  onSave: () => void;
  onDiscard: () => void;
  onClearAll: () => void;
  /** Overrides the save button text (e.g. “Create role”). */
  saveLabel?: string;
  /** Overrides the “not saved yet” status line (e.g. for a role that does not exist yet). */
  unsavedLabel?: string;
  /** Permissions that already change what the role can do (marked “takes effect”). */
  enforcedKeys?: ReadonlySet<string>;
  /** Replaces the default “stored configuration only” notice. */
  note?: React.ReactNode;
}) {
  const [confirm, setConfirm] = useState<'clear' | 'discard' | null>(null);
  const total = ALL_PERMISSION_KEYS.length;
  // Everything is frozen while a save is in flight (also prevents edits racing the response).
  const effectivePolicy: EditPolicy = { ...policy, readOnly: policy.readOnly || saving };

  const status = saving
    ? 'Saving…'
    : dirty
      ? 'Unsaved changes'
      : savedVersion !== null
        ? `Saved · version ${savedVersion}`
        : (unsavedLabel ?? 'Not configured yet');

  return (
    <div className="mt-6 border-t border-line pt-4">
      <div className="rp-toolbar flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-serif text-lg text-ink">Permissions</h4>
          <p className="text-xs text-ink-muted" aria-live="polite">
            {selected.length} of {total} selected ·{' '}
            <span className={dirty ? 'font-medium text-ink' : undefined}>{status}</span>
          </p>
        </div>
        {!policy.readOnly ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-primary h-9! disabled:opacity-50"
              disabled={!dirty || saving}
              onClick={onSave}
            >
              {saving ? 'Saving…' : saveLabel}
            </button>
            <button
              type="button"
              className="btn btn-secondary h-9! disabled:opacity-50"
              disabled={!dirty || saving}
              onClick={() => setConfirm('discard')}
            >
              Discard
            </button>
            <button
              type="button"
              className="btn btn-secondary h-9! disabled:opacity-50"
              disabled={saving || selected.length === 0}
              onClick={() => setConfirm('clear')}
            >
              Clear all
            </button>
          </div>
        ) : null}
      </div>

      <p className="mt-3 rounded-xl bg-info-soft px-3 py-2 text-xs text-ink-muted">
        {note ?? (
          <>
            Saved permissions are stored configuration. They do not yet change what this role can do
            in the app — enforcement is added in a later stage.
          </>
        )}
      </p>
      {policy.lockedKeys && policy.lockedKeys.size > 0 && !policy.readOnly ? (
        <p className="mt-2 rounded-xl bg-info-soft px-3 py-2 text-xs text-ink-muted">
          Greyed-out permissions are beyond your own role, so you can’t grant or remove them.
        </p>
      ) : null}
      {readOnlyReason ? (
        <p className="mt-2 rounded-xl bg-info-soft px-3 py-2 text-xs text-ink-muted">{readOnlyReason}</p>
      ) : null}
      {canUseSuggested ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line px-3 py-2">
          <p className="text-xs text-ink-muted">
            Nothing is saved for {roleName} yet. You can start from a suggested selection and review
            it before saving.
          </p>
          <button type="button" className="btn btn-secondary h-8! text-xs!" onClick={onUseSuggested}>
            Use suggested selection
          </button>
        </div>
      ) : null}

      <div className="mt-4 grid gap-3.5">
        {PERMISSION_GROUPS.map((group) => (
          <GroupSection
            key={group.resource}
            group={group}
            selected={selected}
            policy={effectivePolicy}
            onChange={onChange}
            enforcedKeys={enforcedKeys}
          />
        ))}
      </div>

      <p className="mt-3 text-[11px] text-ink-muted">
        Not yet defined: {UNREGISTERED_RESOURCES.join(', ')}.
      </p>

      {confirm === 'clear' ? (
        <ConfirmDialog
          title="Clear all permissions?"
          message={
            <>
              This unchecks all {selected.length} selected permissions for <b>{roleName}</b>. Nothing
              is saved until you press Save changes.
            </>
          }
          confirmLabel="Clear all"
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            onClearAll();
            setConfirm(null);
          }}
        />
      ) : null}
      {confirm === 'discard' ? (
        <ConfirmDialog
          title="Discard unsaved changes?"
          message={
            <>
              Your edits to <b>{roleName}</b> will be lost and the last saved permissions restored.
            </>
          }
          confirmLabel="Discard"
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            onDiscard();
            setConfirm(null);
          }}
        />
      ) : null}
    </div>
  );
}
