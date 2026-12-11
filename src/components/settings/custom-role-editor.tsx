'use client';

import { useState } from 'react';
import {
  EXACT_GRANT_TO_LEGACY,
  CUSTOM_ROLE_DESCRIPTION_MAX,
  CUSTOM_ROLE_NAME_MAX,
  CUSTOM_ROLE_NAME_MIN,
  CUSTOM_ROLE_NAME_PATTERN,
  normalizeRoleName,
  type CustomRoleItem,
} from '@pulsefeedback/shared';
import { ConfirmDialog } from '@/components/contacts/confirm-dialog';
import { type EditPolicy } from '@/lib/permission-registry';
import { AccessSummaryCard } from './access-summary-card';
import { PermissionEditor } from './permission-editor';

const ENFORCED_KEYS: ReadonlySet<string> = new Set(Object.keys(EXACT_GRANT_TO_LEGACY));

export interface CustomRoleDraft {
  name: string;
  description: string;
  grants: string[];
}

export interface FieldErrors {
  name?: string;
  description?: string;
  grants?: string;
}

/** Mirrors the server rules for fast feedback only. The API validates everything again. */
export function validateDraft(d: CustomRoleDraft): FieldErrors {
  const errors: FieldErrors = {};
  const name = normalizeRoleName(d.name);
  if (name.length < CUSTOM_ROLE_NAME_MIN) {
    errors.name = `Enter a name of at least ${CUSTOM_ROLE_NAME_MIN} characters.`;
  } else if (name.length > CUSTOM_ROLE_NAME_MAX) {
    errors.name = `Keep the name to ${CUSTOM_ROLE_NAME_MAX} characters or fewer.`;
  } else if (!CUSTOM_ROLE_NAME_PATTERN.test(name)) {
    errors.name = "Use letters, numbers, spaces and - _ & . ' / ( ) only.";
  }
  const description = d.description.trim();
  if (description.length === 0) errors.description = 'Add a short description.';
  else if (description.length > CUSTOM_ROLE_DESCRIPTION_MAX) {
    errors.description = `Keep the description to ${CUSTOM_ROLE_DESCRIPTION_MAX} characters or fewer.`;
  }
  if (d.grants.length === 0) errors.grants = 'Select at least one permission.';
  return errors;
}

export function CustomRoleEditor({
  mode,
  role,
  draft,
  policy,
  readOnlyReason,
  dirty,
  saving,
  serverError,
  conflict,
  onChange,
  onSave,
  onDiscard,
  onDelete,
  onReloadLatest,
}: {
  mode: 'create' | 'edit';
  /** The persisted role (edit mode only). */
  role: CustomRoleItem | null;
  draft: CustomRoleDraft;
  policy: EditPolicy;
  readOnlyReason: string | null;
  dirty: boolean;
  saving: boolean;
  serverError: string | null;
  conflict: boolean;
  onChange: (next: CustomRoleDraft) => void;
  onSave: () => void;
  onDiscard: () => void;
  /** Resolves when deleted; rejects with the API error so the dialog can show it. */
  onDelete: () => Promise<void>;
  onReloadLatest: () => void;
}) {
  const [showErrors, setShowErrors] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const errors = validateDraft(draft);
  const locked = policy.readOnly || saving;
  const shown = showErrors ? errors : {};

  function trySave() {
    if (Object.keys(errors).length > 0) {
      setShowErrors(true);
      return;
    }
    onSave();
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-serif text-2xl text-ink">
          {mode === 'create' ? 'New custom role' : (role?.name ?? 'Custom role')}
        </h3>
        <span className="rp-tag shrink-0 bg-accent-soft text-accent">
          Custom role
        </span>
      </div>
      {mode === 'create' ? (
        <p className="mt-2 text-sm text-ink-muted">
          Name the role and choose exactly which permissions it includes. Nothing is created until
          you press Create role.
        </p>
      ) : null}

      <div className="mt-4 grid gap-4">
        <div>
          <label htmlFor="custom-role-name" className="text-sm font-medium text-ink">
            Role name
          </label>
          <input
            id="custom-role-name"
            type="text"
            className="rp-input mt-1.5"
            value={draft.name}
            maxLength={CUSTOM_ROLE_NAME_MAX * 2}
            disabled={locked}
            aria-invalid={shown.name ? true : undefined}
            aria-describedby={shown.name ? 'custom-role-name-error' : undefined}
            onChange={(e) => onChange({ ...draft, name: e.target.value })}
          />
          {shown.name ? (
            <p id="custom-role-name-error" role="alert" className="mt-1 text-xs text-ink">
              {shown.name}
            </p>
          ) : null}
        </div>
        <div>
          <label htmlFor="custom-role-description" className="text-sm font-medium text-ink">
            Description
          </label>
          <textarea
            id="custom-role-description"
            rows={2}
            className="rp-input mt-1.5 resize-y"
            value={draft.description}
            maxLength={CUSTOM_ROLE_DESCRIPTION_MAX * 2}
            disabled={locked}
            aria-invalid={shown.description ? true : undefined}
            aria-describedby={shown.description ? 'custom-role-description-error' : undefined}
            onChange={(e) => onChange({ ...draft, description: e.target.value })}
          />
          {shown.description ? (
            <p id="custom-role-description-error" role="alert" className="mt-1 text-xs text-ink">
              {shown.description}
            </p>
          ) : null}
        </div>
      </div>

      {role ? (
        <dl className="mt-4 divide-y divide-line border-t border-line text-sm">
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-ink-muted">Assigned users</dt>
            <dd className="font-medium text-ink">{role.userCount}</dd>
          </div>
        </dl>
      ) : null}

      {serverError ? (
        <div role="alert" className="mt-4 rounded-xl border border-line bg-warn-soft px-4 py-3 text-sm text-ink">
          <p>
            {conflict ? 'This role was changed by someone else since you opened it. ' : 'Could not save. '}
            {serverError}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Your edits are still here.</p>
          {conflict ? (
            <button type="button" className="btn btn-secondary mt-2 h-8! text-xs!" onClick={onReloadLatest}>
              Load latest and keep my edits
            </button>
          ) : null}
        </div>
      ) : null}

      <AccessSummaryCard grants={draft.grants} />

      <PermissionEditor
        roleName={draft.name.trim() || 'this role'}
        selected={draft.grants}
        policy={policy}
        readOnlyReason={readOnlyReason}
        dirty={dirty}
        saving={saving}
        savedVersion={role?.version ?? null}
        canUseSuggested={false}
        onUseSuggested={() => undefined}
        onChange={(grants) => onChange({ ...draft, grants })}
        onClearAll={() =>
          // Locked (non-delegable) grants cannot be removed by this user, so they survive Clear all.
          onChange({
            ...draft,
            grants: draft.grants.filter((g) => policy.lockedKeys?.has(g)),
          })
        }
        onDiscard={() => {
          setShowErrors(false);
          onDiscard();
        }}
        onSave={trySave}
        saveLabel={mode === 'create' ? 'Create role' : 'Save changes'}
        unsavedLabel="Not created yet"
        enforcedKeys={ENFORCED_KEYS}
        note={
          <>
            Only permissions marked <b>takes effect</b> change what this role can do in the app today.
            The rest are saved with the role but grant no access yet. Changes apply to users with this
            role immediately.
          </>
        }
      />
      {shown.grants ? (
        <p role="alert" className="mt-2 text-xs text-ink">
          {shown.grants}
        </p>
      ) : null}

      {mode === 'edit' && role ? (
        <div className="mt-6 border-t border-line pt-4">
          <h4 className="text-sm font-semibold text-ink">Delete role</h4>
          {role.deletable ? (
            <p className="mt-1 text-xs text-ink-muted">
              Deleting removes this role permanently. It has no assigned users.
            </p>
          ) : (
            <p className="mt-1 text-xs text-ink-muted">{role.deleteBlockedReason}</p>
          )}
          <button
            type="button"
            className="btn btn-secondary mt-2 h-9! disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!role.deletable || saving || dirty}
            title={dirty ? 'Save or discard your changes first' : (role.deleteBlockedReason ?? undefined)}
            onClick={() => setConfirmDelete(true)}
          >
            Delete role
          </button>
        </div>
      ) : null}

      {confirmDelete && role ? (
        <ConfirmDialog
          title="Delete this role?"
          message={
            <>
              <b>{role.name}</b> will be permanently deleted. This can’t be undone, and the server will
              refuse if anyone has been assigned this role in the meantime.
            </>
          }
          confirmLabel="Delete role"
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            await onDelete();
            setConfirmDelete(false);
          }}
        />
      ) : null}
    </div>
  );
}
