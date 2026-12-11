'use client';

import { useState } from 'react';
import type { ContactGroup } from '@pulsefeedback/shared';
import { groupNameError } from '@/lib/contacts-api';
import { errorMessage } from './modal';

/**
 * Group list that doubles as the group filter. Create/rename happen inline;
 * delete is delegated to the page so it can show a confirmation dialog.
 */
export function GroupsPanel({
  groups,
  activeGroupId,
  canWrite,
  onSelect,
  onCreate,
  onRename,
  onDelete,
}: {
  groups: ContactGroup[];
  activeGroupId: string;
  canWrite: boolean;
  onSelect: (groupId: string) => void;
  onCreate: (name: string) => Promise<void>;
  onRename: (groupId: string, name: string) => Promise<void>;
  onDelete: (group: ContactGroup) => void;
}) {
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>, fallback: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (e) {
      setError(errorMessage(e, fallback));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const invalid = groupNameError(name, groups);
    if (invalid) {
      setError(invalid);
      return;
    }
    if (await run(() => onCreate(name), 'Failed to create group')) setNewName('');
  }

  function startRename(g: ContactGroup) {
    setError(null);
    setEditingId(g.id);
    setEditName(g.name);
  }

  async function saveRename(e: React.FormEvent) {
    e.preventDefault();
    const group = groups.find((g) => g.id === editingId);
    const name = editName.trim();
    if (!group || !name) return;
    if (name === group.name) {
      setEditingId(null);
      return;
    }
    const invalid = groupNameError(name, groups, group.id);
    if (invalid) {
      setError(invalid);
      return;
    }
    if (await run(() => onRename(group.id, name), 'Failed to rename group')) setEditingId(null);
  }

  const rowClass = (active: boolean) =>
    `flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm ${
      active ? 'bg-accent-soft font-medium text-ink' : 'text-ink hover:bg-info-soft'
    }`;

  return (
    <aside className="rounded-2xl border border-line bg-bg-elevated p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="font-serif text-xl text-ink">Groups</h2>
        <span className="text-xs text-ink-muted">{groups.length}</span>
      </div>

      <ul className="mt-3 space-y-1">
        <li>
          <button type="button" className={rowClass(activeGroupId === '')} onClick={() => onSelect('')}>
            All contacts
          </button>
        </li>
        {groups.map((g) =>
          editingId === g.id ? (
            <li key={g.id}>
              <form onSubmit={saveRename} className="flex gap-1">
                <input
                  className="min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-1.5 text-sm text-ink"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setEditingId(null);
                  }}
                  maxLength={120}
                  aria-label={`Rename ${g.name}`}
                  autoFocus
                  disabled={busy}
                />
                <button type="submit" className="btn btn-primary !h-8 !px-3" disabled={busy}>
                  Save
                </button>
                <button
                  type="button"
                  className="btn btn-secondary !h-8 !px-3"
                  onClick={() => setEditingId(null)}
                  disabled={busy}
                >
                  Cancel
                </button>
              </form>
            </li>
          ) : (
            <li key={g.id} className="group relative">
              <button type="button" className={rowClass(activeGroupId === g.id)} onClick={() => onSelect(g.id)}>
                <span className="truncate">{g.name}</span>
                <span className="shrink-0 rounded-full bg-bg px-2 py-0.5 text-xs text-ink-muted">
                  {g.memberCount}
                </span>
              </button>
              {canWrite ? (
                <div className="absolute right-12 top-1/2 hidden -translate-y-1/2 gap-1 group-focus-within:flex group-hover:flex">
                  <button
                    type="button"
                    className="rounded-lg border border-line bg-bg-elevated px-2 py-0.5 text-xs text-ink-muted hover:text-ink"
                    onClick={() => startRename(g)}
                    disabled={busy}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-line bg-bg-elevated px-2 py-0.5 text-xs text-red-700 hover:bg-warn-soft"
                    onClick={() => onDelete(g)}
                    disabled={busy}
                  >
                    Delete
                  </button>
                </div>
              ) : null}
            </li>
          ),
        )}
      </ul>

      {groups.length === 0 ? (
        <p className="mt-2 px-3 text-xs text-ink-muted">No groups yet.</p>
      ) : null}

      {error ? (
        <p className="mt-3 rounded-xl border border-line bg-warn-soft px-3 py-2 text-xs">{error}</p>
      ) : null}

      {canWrite ? (
        <form onSubmit={create} className="mt-4 flex gap-2 border-t border-line pt-4">
          <input
            className="min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-2 text-sm text-ink"
            placeholder="New group name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            maxLength={120}
            disabled={busy}
          />
          <button type="submit" className="btn btn-secondary" disabled={busy || !newName.trim()}>
            Create
          </button>
        </form>
      ) : null}
    </aside>
  );
}
