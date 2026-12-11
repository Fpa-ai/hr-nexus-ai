'use client';

import { useEffect, useState } from 'react';
import type { KnowledgeCollection, KnowledgeCollectionRecord } from '@pulsefeedback/shared';
import { KNOWLEDGE_COLLECTIONS, KNOWLEDGE_COLLECTION_LABELS } from '@pulsefeedback/shared';
import { useHasPermission } from '@/lib/use-permissions';
import { archiveCollection, createCollection, listCollections, updateCollection } from '@/lib/kb-api';
import { Modal } from '@/components/contacts/modal';
import { ConfirmDialog } from '@/components/contacts/confirm-dialog';
import { errorMessage } from './kb-ui';

export function CollectionsPanel() {
  const canManage = useHasPermission('kb:collections_manage');
  const [items, setItems] = useState<KnowledgeCollectionRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<KnowledgeCollectionRecord | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<KnowledgeCollectionRecord | null>(null);

  async function load() {
    setError(null);
    try {
      setItems(await listCollections());
    } catch (e) {
      setError(errorMessage(e, 'Failed to load collections'));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const existingKeys = new Set((items ?? []).map((c) => c.key));
  const availableKeys = KNOWLEDGE_COLLECTIONS.filter((k) => !existingKeys.has(k));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl tracking-tight text-ink">Collections</h1>
          <p className="mt-1 text-sm text-ink-muted">
            The 6 governed collections. Archiving a collection only blocks new assignments — it never
            touches sources already tagged with it.
          </p>
        </div>
        {canManage && availableKeys.length > 0 ? (
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            Add collection
          </button>
        ) : null}
      </div>

      {error ? <p className="rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">{error}</p> : null}
      {notice ? <p className="rounded-xl border border-line bg-accent-soft px-4 py-2 text-sm">{notice}</p> : null}

      {items === null ? (
        <p className="text-sm text-ink-muted">Loading collections…</p>
      ) : items.length === 0 ? (
        <p className="rounded-2xl border border-line bg-bg-elevated p-6 text-sm text-ink-muted">
          No collections created yet. Sources can still be tagged with a category informally until a
          collection record is created for it.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((c) => (
            <div key={c.id} className="rounded-2xl border border-line bg-bg-elevated p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-ink">{c.name}</p>
                  <p className="text-xs uppercase tracking-wide text-ink-muted">
                    {KNOWLEDGE_COLLECTION_LABELS[c.key]}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                    c.status === 'archived' ? 'bg-warn-soft text-ink' : 'bg-accent-soft text-accent'
                  }`}
                >
                  {c.status === 'archived' ? 'Archived' : 'Active'}
                </span>
              </div>
              {c.description ? <p className="mt-2 text-sm text-ink-muted">{c.description}</p> : null}
              <p className="mt-3 text-xs text-ink-muted">{c.sourceCount} source(s) tagged</p>
              {canManage ? (
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    className="rounded-lg px-2 py-1 text-xs text-ink-muted hover:bg-info-soft hover:text-ink"
                    onClick={() => setEditing(c)}
                  >
                    Edit
                  </button>
                  {c.status !== 'archived' ? (
                    <button
                      type="button"
                      className="rounded-lg px-2 py-1 text-xs text-red-700 hover:bg-warn-soft"
                      onClick={() => setArchiveTarget(c)}
                    >
                      Archive
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {creating ? (
        <CollectionFormModal
          availableKeys={availableKeys}
          onClose={() => setCreating(false)}
          onSubmit={async (dto) => {
            if (!dto.key) throw new Error('Choose a collection');
            const created = await createCollection({ key: dto.key, name: dto.name, description: dto.description });
            setCreating(false);
            setNotice(`Created collection "${created.name}".`);
            await load();
          }}
        />
      ) : null}

      {editing ? (
        <CollectionFormModal
          existing={editing}
          availableKeys={[]}
          onClose={() => setEditing(null)}
          onSubmit={async (dto) => {
            await updateCollection(editing.id, dto);
            setEditing(null);
            setNotice(`Updated "${dto.name ?? editing.name}".`);
            await load();
          }}
        />
      ) : null}

      {archiveTarget ? (
        <ConfirmDialog
          title="Archive collection"
          message={
            <>
              Archive <strong className="text-ink">{archiveTarget.name}</strong>? New sources can no
              longer be assigned to it, but its {archiveTarget.sourceCount} existing source(s) are
              untouched.
            </>
          }
          confirmLabel="Archive collection"
          onConfirm={async () => {
            await archiveCollection(archiveTarget.id);
            setArchiveTarget(null);
            setNotice(`Archived "${archiveTarget.name}".`);
            await load();
          }}
          onClose={() => setArchiveTarget(null)}
        />
      ) : null}
    </div>
  );
}

function CollectionFormModal({
  existing,
  availableKeys,
  onClose,
  onSubmit,
}: {
  existing?: KnowledgeCollectionRecord;
  availableKeys: KnowledgeCollection[];
  onClose: () => void;
  onSubmit: (dto: { key?: KnowledgeCollection; name?: string; description?: string | null }) => Promise<void>;
}) {
  const [key, setKey] = useState<KnowledgeCollection | ''>(existing?.key ?? availableKeys[0] ?? '');
  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (existing) {
        await onSubmit({ name: name.trim() || undefined, description: description.trim() || null });
      } else {
        if (!key) throw new Error('Choose a collection');
        await onSubmit({ key, name: name.trim() || undefined, description: description.trim() || undefined });
      }
    } catch (e) {
      setError(errorMessage(e, 'Failed to save collection'));
      setBusy(false);
    }
  }

  return (
    <Modal title={existing ? 'Edit collection' : 'Add collection'} onClose={onClose} locked={busy}>
      <div className="mt-4 flex flex-col gap-3">
        {!existing ? (
          <label className="text-sm">
            <span className="text-ink-muted">Collection</span>
            <select
              className="mt-1 w-full rounded-xl border border-line bg-bg-elevated px-3 py-2 text-sm"
              value={key}
              onChange={(e) => setKey(e.target.value as KnowledgeCollection)}
            >
              {availableKeys.map((k) => (
                <option key={k} value={k}>
                  {KNOWLEDGE_COLLECTION_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="text-sm">
          <span className="text-ink-muted">Display name</span>
          <input
            className="mt-1 w-full rounded-xl border border-line bg-bg-elevated px-3 py-2 text-sm"
            placeholder={key ? KNOWLEDGE_COLLECTION_LABELS[key as KnowledgeCollection] : ''}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={200}
          />
        </label>
        <label className="text-sm">
          <span className="text-ink-muted">Description (optional)</span>
          <textarea
            className="mt-1 w-full rounded-xl border border-line bg-bg-elevated px-3 py-2 text-sm"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={2000}
          />
        </label>
      </div>

      {error ? <p className="mt-3 rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">{error}</p> : null}

      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={submit} disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </Modal>
  );
}
