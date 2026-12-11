'use client';

import { useEffect, useState } from 'react';
import type {
  KbSurface,
  KnowledgeAuditEvent,
  KnowledgeChunk,
  KnowledgeCollection,
  KnowledgeSource,
  OrgUser,
  Role,
} from '@pulsefeedback/shared';
import { KNOWLEDGE_COLLECTIONS, KNOWLEDGE_COLLECTION_LABELS } from '@pulsefeedback/shared';
import { useHasPermission } from '@/lib/use-permissions';
import { apiFetch } from '@/lib/api';
import {
  archiveSource,
  deleteSource,
  getAuditLog,
  listChunks,
  publishSource,
  reindexEmbeddings,
  reprocessSource,
  supersedeSource,
  updateSource,
  listSources,
} from '@/lib/kb-api';
import { ConfirmDialog } from '@/components/contacts/confirm-dialog';
import { errorMessage, formatDateTime, StatusBadge } from './kb-ui';

const SURFACES: { id: KbSurface; label: string }[] = [
  { id: 'assistant', label: 'Dashboard assistant' },
  { id: 'describe', label: 'Describe coach' },
  { id: 'topics', label: 'Topic suggestions' },
  { id: 'employee_discussion', label: 'Employee 1:1 discussion' },
];

type Tab = 'details' | 'chunks' | 'audit';

export function SourceDetailModal({
  source,
  onClose,
  onChanged,
}: {
  source: KnowledgeSource;
  onClose: () => void;
  onChanged: () => void;
}) {
  const canWrite = useHasPermission('kb:write');
  const canPublish = useHasPermission('kb:publish');
  const canArchive = useHasPermission('kb:archive');
  const canDelete = useHasPermission('kb:delete');

  const [tab, setTab] = useState<Tab>('details');
  const [current, setCurrent] = useState(source);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Editable metadata form state
  const [title, setTitle] = useState(source.title);
  const [description, setDescription] = useState(source.description ?? '');
  const [surfaces, setSurfaces] = useState<Set<KbSurface>>(new Set(source.surfaces));
  const [category, setCategory] = useState<KnowledgeCollection | ''>(source.category ?? '');
  const [ownerUserId, setOwnerUserId] = useState(source.ownerUserId ?? '');
  const [accessRoleIds, setAccessRoleIds] = useState<Set<string>>(new Set(source.accessRoleIds));
  const [effectiveAt, setEffectiveAt] = useState(source.effectiveAt?.slice(0, 10) ?? '');
  const [expiresAt, setExpiresAt] = useState(source.expiresAt?.slice(0, 10) ?? '');
  const [reviewDueAt, setReviewDueAt] = useState(source.reviewDueAt?.slice(0, 10) ?? '');

  const [users, setUsers] = useState<OrgUser[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [publishedSources, setPublishedSources] = useState<KnowledgeSource[]>([]);
  const [supersedeTargetId, setSupersedeTargetId] = useState('');

  const [chunks, setChunks] = useState<KnowledgeChunk[] | null>(null);
  const [audit, setAudit] = useState<KnowledgeAuditEvent[] | null>(null);

  useEffect(() => {
    // Best-effort — owner/access-role pickers are optional conveniences,
    // never required for a kb:write holder who lacks users:read/roles:read.
    apiFetch<{ items: OrgUser[] }>('/api/users')
      .then((r) => setUsers(r.items))
      .catch(() => setUsers([]));
    apiFetch<{ items: Role[] }>('/api/roles')
      .then((r) => setRoles(r.items))
      .catch(() => setRoles([]));
    listSources({ status: 'published' })
      .then((all) => setPublishedSources(all.filter((s) => s.id !== source.id)))
      .catch(() => setPublishedSources([]));
  }, [source.id]);

  useEffect(() => {
    if (tab === 'chunks' && chunks === null) {
      listChunks(current.id)
        .then(setChunks)
        .catch((e) => setError(errorMessage(e, 'Failed to load chunks')));
    }
    if (tab === 'audit' && audit === null) {
      getAuditLog(current.id)
        .then(setAudit)
        .catch((e) => setError(errorMessage(e, 'Failed to load audit log')));
    }
  }, [tab, chunks, audit, current.id]);

  function toggleSurface(s: KbSurface) {
    setSurfaces((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  }

  function toggleRole(id: string) {
    setAccessRoleIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function saveMetadata() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateSource(current.id, {
        title: title.trim() || undefined,
        description: description.trim() || null,
        surfaces: [...surfaces],
        ownerUserId: ownerUserId || null,
        category: category || null,
        accessRoleIds: [...accessRoleIds],
        effectiveAt: effectiveAt ? new Date(effectiveAt).toISOString() : null,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        reviewDueAt: reviewDueAt ? new Date(reviewDueAt).toISOString() : null,
      });
      setCurrent(updated);
      setNotice('Saved.');
      onChanged();
    } catch (e) {
      setError(errorMessage(e, 'Failed to save changes'));
    } finally {
      setBusy(false);
    }
  }

  async function runAction(label: string, action: () => Promise<KnowledgeSource>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await action();
      setCurrent(updated);
      setNotice(label);
      onChanged();
    } catch (e) {
      setError(errorMessage(e, `Failed: ${label}`));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30 p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-line bg-bg-elevated shadow-lg"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-4">
          <div>
            <h2 className="font-serif text-2xl text-ink">{current.title}</h2>
            <div className="mt-1 flex items-center gap-2">
              <StatusBadge status={current.status} />
              <span className="text-xs text-ink-muted">v{current.version}</span>
              <span className="text-xs text-ink-muted">
                · malware scan: {current.malwareScanStatus.replace('_', ' ')}
              </span>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-lg leading-none text-ink-muted hover:bg-info-soft"
          >
            ×
          </button>
        </div>

        <div className="flex gap-1 border-b border-line px-6 pt-3">
          {(['details', 'chunks', 'audit'] as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-t-lg px-3 py-2 text-sm capitalize ${
                tab === t ? 'border-b-2 border-accent font-medium text-accent' : 'text-ink-muted'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {error ? (
            <p className="mb-3 rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">{error}</p>
          ) : null}
          {notice ? (
            <p className="mb-3 rounded-xl border border-line bg-accent-soft px-4 py-2 text-sm">{notice}</p>
          ) : null}

          {current.processingError ? (
            <p className="mb-3 rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">
              Processing error: {current.processingError}
            </p>
          ) : null}

          {tab === 'details' ? (
            <div className="flex flex-col gap-4">
              <label className="text-sm">
                <span className="text-ink-muted">Title</span>
                <input
                  className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  disabled={!canWrite}
                  maxLength={200}
                />
              </label>
              <label className="text-sm">
                <span className="text-ink-muted">Description</span>
                <textarea
                  className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={!canWrite}
                  maxLength={2000}
                />
              </label>

              <div>
                <span className="text-sm text-ink-muted">AI surfaces</span>
                <div className="mt-1 flex flex-wrap gap-3">
                  {SURFACES.map((s) => (
                    <label key={s.id} className="flex items-center gap-1.5 text-sm">
                      <input
                        type="checkbox"
                        checked={surfaces.has(s.id)}
                        disabled={!canWrite}
                        onChange={() => toggleSurface(s.id)}
                      />
                      {s.label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">
                  <span className="text-ink-muted">Collection</span>
                  <select
                    className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm"
                    value={category}
                    disabled={!canWrite}
                    onChange={(e) => setCategory(e.target.value as KnowledgeCollection)}
                  >
                    <option value="">None</option>
                    {KNOWLEDGE_COLLECTIONS.map((k) => (
                      <option key={k} value={k}>
                        {KNOWLEDGE_COLLECTION_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  <span className="text-ink-muted">Owner</span>
                  <select
                    className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm"
                    value={ownerUserId}
                    disabled={!canWrite}
                    onChange={(e) => setOwnerUserId(e.target.value)}
                  >
                    <option value="">None</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {roles.length > 0 ? (
                <div>
                  <span className="text-sm text-ink-muted">
                    Restrict to roles (empty = every role with ai:use can use it)
                  </span>
                  <div className="mt-1 flex flex-wrap gap-3">
                    {roles.map((r) => (
                      <label key={r.id} className="flex items-center gap-1.5 text-sm">
                        <input
                          type="checkbox"
                          checked={accessRoleIds.has(r.id)}
                          disabled={!canWrite}
                          onChange={() => toggleRole(r.id)}
                        />
                        {r.name}
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm">
                  <span className="text-ink-muted">Effective from</span>
                  <input
                    type="date"
                    className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm"
                    value={effectiveAt}
                    disabled={!canWrite}
                    onChange={(e) => setEffectiveAt(e.target.value)}
                  />
                </label>
                <label className="text-sm">
                  <span className="text-ink-muted">Expires</span>
                  <input
                    type="date"
                    className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm"
                    value={expiresAt}
                    disabled={!canWrite}
                    onChange={(e) => setExpiresAt(e.target.value)}
                  />
                </label>
                <label className="text-sm">
                  <span className="text-ink-muted">Review due</span>
                  <input
                    type="date"
                    className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm"
                    value={reviewDueAt}
                    disabled={!canWrite}
                    onChange={(e) => setReviewDueAt(e.target.value)}
                  />
                </label>
              </div>

              {canWrite ? (
                <div>
                  <button type="button" className="btn btn-primary" onClick={saveMetadata} disabled={busy}>
                    {busy ? 'Saving…' : 'Save changes'}
                  </button>
                </div>
              ) : null}

              <div className="mt-2 flex flex-wrap gap-2 border-t border-line pt-4">
                {canPublish && current.status === 'pending_review' ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => void runAction('Published.', () => publishSource(current.id))}
                  >
                    Publish
                  </button>
                ) : null}
                {canArchive && current.status !== 'archived' && current.status !== 'deleted' ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busy}
                    onClick={() => void runAction('Archived.', () => archiveSource(current.id))}
                  >
                    Archive
                  </button>
                ) : null}
                {canWrite && current.status === 'failed' ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busy}
                    onClick={() => void runAction('Reprocessing finished.', () => reprocessSource(current.id))}
                  >
                    Retry processing
                  </button>
                ) : null}
                {canWrite && current.status !== 'deleted' ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busy}
                    onClick={() =>
                      void runAction('Embeddings reindexed.', () => reindexEmbeddings(current.id))
                    }
                  >
                    Reindex embeddings
                  </button>
                ) : null}
                {canDelete &&
                ['archived', 'superseded', 'failed', 'deleted'].includes(current.status) ? (
                  <button
                    type="button"
                    className="btn bg-red-700 text-white hover:bg-red-800"
                    disabled={busy || current.status === 'deleted'}
                    onClick={() => setConfirmDelete(true)}
                  >
                    {current.status === 'deleted' ? 'Deleted' : 'Delete permanently'}
                  </button>
                ) : null}
              </div>

              {canPublish && current.status === 'published' && publishedSources.length > 0 ? (
                <div className="rounded-xl border border-line bg-bg px-4 py-3">
                  <p className="text-sm font-medium text-ink">Supersede with a newer source</p>
                  <div className="mt-2 flex gap-2">
                    <select
                      className="flex-1 rounded-xl border border-line bg-bg-elevated px-3 py-2 text-sm"
                      value={supersedeTargetId}
                      onChange={(e) => setSupersedeTargetId(e.target.value)}
                    >
                      <option value="">Choose replacement…</option>
                      {publishedSources.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busy || !supersedeTargetId}
                      onClick={() =>
                        void runAction('Superseded.', () =>
                          supersedeSource(current.id, { supersededBySourceId: supersedeTargetId }),
                        )
                      }
                    >
                      Supersede
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : tab === 'chunks' ? (
            <div className="flex flex-col gap-3">
              {chunks === null ? (
                <p className="text-sm text-ink-muted">Loading chunks…</p>
              ) : chunks.length === 0 ? (
                <p className="text-sm text-ink-muted">No chunks for the current version.</p>
              ) : (
                chunks.map((c) => (
                  <div key={c.id} className="rounded-xl border border-line bg-bg p-3">
                    <p className="text-xs text-ink-muted">
                      #{c.chunkIndex} {c.section ? `· ${c.section}` : ''} {c.page ? `· p.${c.page}` : ''} ·{' '}
                      {c.charCount} chars
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-ink">{c.text}</p>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {audit === null ? (
                <p className="text-sm text-ink-muted">Loading audit log…</p>
              ) : audit.length === 0 ? (
                <p className="text-sm text-ink-muted">No audit events yet.</p>
              ) : (
                audit.map((e) => (
                  <div key={e.id} className="flex items-start justify-between gap-3 border-b border-line py-2 text-sm">
                    <div>
                      <p className="font-medium text-ink">{e.action.replace(/_/g, ' ')}</p>
                      <p className="text-xs text-ink-muted">{e.outcome}</p>
                    </div>
                    <span className="shrink-0 text-xs text-ink-muted">{formatDateTime(e.createdAt)}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {confirmDelete ? (
        <ConfirmDialog
          title="Delete source permanently"
          message={
            <>
              Delete <strong className="text-ink">{current.title}</strong>? This removes its indexed
              content and underlying file. This cannot be undone.
            </>
          }
          confirmLabel="Delete permanently"
          onConfirm={async () => {
            const updated = await deleteSource(current.id);
            setCurrent(updated);
            setConfirmDelete(false);
            setNotice('Deleted.');
            onChanged();
          }}
          onClose={() => setConfirmDelete(false)}
        />
      ) : null}
    </div>
  );
}
