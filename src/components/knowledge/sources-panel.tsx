'use client';

import { useCallback, useEffect, useState } from 'react';
import type { KbSurface, KnowledgeSource } from '@pulsefeedback/shared';
import { useHasPermission } from '@/lib/use-permissions';
import { getSource, listSources } from '@/lib/kb-api';
import { UploadSourceModal } from './upload-source-modal';
import { SourceDetailModal } from './source-detail-modal';
import { errorMessage, formatDate, StatusBadge } from './kb-ui';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'pending_review', label: 'Pending review' },
  { value: 'published', label: 'Published' },
  { value: 'processing', label: 'Processing' },
  { value: 'failed', label: 'Failed' },
  { value: 'archived', label: 'Archived' },
  { value: 'superseded', label: 'Superseded' },
  { value: 'deleted', label: 'Deleted' },
];

const SURFACE_OPTIONS: { value: KbSurface | ''; label: string }[] = [
  { value: '', label: 'All surfaces' },
  { value: 'assistant', label: 'Dashboard assistant' },
  { value: 'describe', label: 'Describe coach' },
  { value: 'topics', label: 'Topic suggestions' },
  { value: 'employee_discussion', label: 'Employee 1:1 discussion' },
];

export function SourcesPanel() {
  const canWrite = useHasPermission('kb:write');

  const [items, setItems] = useState<KnowledgeSource[] | null>(null);
  const [status, setStatus] = useState('');
  const [surface, setSurface] = useState<KbSurface | ''>('');
  const [reviewOverdue, setReviewOverdue] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<KnowledgeSource | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await listSources({
        status: status || undefined,
        surface: surface || undefined,
        reviewOverdue,
      });
      setItems(data);
    } catch (e) {
      setError(errorMessage(e, 'Failed to load sources'));
    }
  }, [status, surface, reviewOverdue]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selectedId) {
      setSelected(null);
      return;
    }
    let cancelled = false;
    getSource(selectedId)
      .then((s) => {
        if (!cancelled) setSelected(s);
      })
      .catch((e) => {
        if (!cancelled) setError(errorMessage(e, 'Failed to load source'));
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const filtered = (items ?? []).filter(
    (s) => !search.trim() || s.title.toLowerCase().includes(search.trim().toLowerCase()),
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl tracking-tight text-ink">Sources</h1>
          <p className="mt-1 text-sm text-ink-muted">Uploaded documents and their lifecycle.</p>
        </div>
        {canWrite ? (
          <button type="button" className="btn btn-primary" onClick={() => setUploading(true)}>
            Upload document
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-3">
        <input
          className="min-w-[220px] flex-1 rounded-xl border border-line bg-bg-elevated px-3 py-2 text-sm"
          placeholder="Search title"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="rounded-xl border border-line bg-bg-elevated px-3 py-2 text-sm"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select
          className="rounded-xl border border-line bg-bg-elevated px-3 py-2 text-sm"
          value={surface}
          onChange={(e) => setSurface(e.target.value as KbSurface | '')}
        >
          {SURFACE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 rounded-xl border border-line bg-bg-elevated px-3 py-2 text-sm">
          <input
            type="checkbox"
            checked={reviewOverdue}
            onChange={(e) => setReviewOverdue(e.target.checked)}
          />
          Review overdue only
        </label>
      </div>

      {error ? <p className="rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">{error}</p> : null}
      {notice ? <p className="rounded-xl border border-line bg-accent-soft px-4 py-2 text-sm">{notice}</p> : null}

      <div className="overflow-x-auto rounded-2xl border border-line bg-bg-elevated">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line bg-info-soft/60 text-xs uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Title</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Surfaces</th>
              <th className="px-4 py-3 font-medium">Collection</th>
              <th className="px-4 py-3 font-medium">Updated</th>
              <th className="px-4 py-3 font-medium">Review due</th>
            </tr>
          </thead>
          <tbody>
            {items === null ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-ink-muted">
                  Loading…
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-ink-muted">
                  No sources match these filters.
                </td>
              </tr>
            ) : (
              filtered.map((s) => (
                <tr
                  key={s.id}
                  className="cursor-pointer border-b border-line last:border-0 hover:bg-info-soft/40"
                  onClick={() => setSelectedId(s.id)}
                >
                  <td className="px-4 py-3 font-medium text-ink">{s.title}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={s.status} />
                  </td>
                  <td className="px-4 py-3 text-ink-muted">{s.surfaces.join(', ') || '—'}</td>
                  <td className="px-4 py-3 text-ink-muted">{s.category ?? '—'}</td>
                  <td className="px-4 py-3 text-ink-muted">{formatDate(s.updatedAt)}</td>
                  <td className="px-4 py-3 text-ink-muted">{formatDate(s.reviewDueAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {uploading ? (
        <UploadSourceModal
          onClose={() => setUploading(false)}
          onUploaded={(sourceId, duplicate) => {
            setUploading(false);
            setNotice(duplicate ? 'This exact file was already uploaded — opening the existing source.' : 'Uploaded. Processing…');
            void load();
            setSelectedId(sourceId);
          }}
        />
      ) : null}

      {selected ? (
        <SourceDetailModal
          source={selected}
          onClose={() => setSelectedId(null)}
          onChanged={() => void load()}
        />
      ) : null}
    </div>
  );
}
