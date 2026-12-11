'use client';

import { useEffect, useState } from 'react';
import type { KnowledgeSource, KnowledgeSourceStatus } from '@pulsefeedback/shared';
import { listSources } from '@/lib/kb-api';
import { errorMessage, formatDate, StatusBadge } from './kb-ui';

const STATUS_ORDER: KnowledgeSourceStatus[] = [
  'pending_review',
  'published',
  'processing',
  'failed',
  'archived',
  'superseded',
  'deleted',
];

export function OverviewPanel() {
  const [sources, setSources] = useState<KnowledgeSource[] | null>(null);
  const [overdue, setOverdue] = useState<KnowledgeSource[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setError(null);
      try {
        const [all, due] = await Promise.all([listSources(), listSources({ reviewOverdue: true })]);
        if (!cancelled) {
          setSources(all);
          setOverdue(due);
        }
      } catch (e) {
        if (!cancelled) setError(errorMessage(e, 'Failed to load knowledge base overview'));
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return <p className="rounded-xl border border-line bg-warn-soft px-4 py-3 text-sm">{error}</p>;
  }
  if (!sources) {
    return <p className="text-sm text-ink-muted">Loading overview…</p>;
  }

  const counts = new Map<KnowledgeSourceStatus, number>();
  for (const s of sources) counts.set(s.status, (counts.get(s.status) ?? 0) + 1);
  const failed = sources.filter((s) => s.status === 'failed');
  const notScanned = sources.filter((s) => s.malwareScanStatus === 'not_scanned' && s.status !== 'deleted');

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-serif text-3xl tracking-tight text-ink">Overview</h1>
        <p className="mt-1 text-sm text-ink-muted">{sources.length} total source(s) in this organization.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {STATUS_ORDER.map((status) => (
          <div key={status} className="rounded-2xl border border-line bg-bg-elevated p-4">
            <StatusBadge status={status} />
            <p className="mt-2 text-2xl font-semibold text-ink">{counts.get(status) ?? 0}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-line bg-bg-elevated p-5">
          <h2 className="text-sm font-semibold text-ink">Review overdue</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Sources past their informational review date — not enforced at retrieval, visibility only.
          </p>
          {overdue === null ? (
            <p className="mt-3 text-sm text-ink-muted">Loading…</p>
          ) : overdue.length === 0 ? (
            <p className="mt-3 text-sm text-ink-muted">Nothing overdue.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {overdue.slice(0, 8).map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate text-ink">{s.title}</span>
                  <span className="shrink-0 text-xs text-ink-muted">due {formatDate(s.reviewDueAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-line bg-bg-elevated p-5">
          <h2 className="text-sm font-semibold text-ink">Failed processing</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Extraction failed — retry from the Sources tab once the underlying issue is fixed.
          </p>
          {failed.length === 0 ? (
            <p className="mt-3 text-sm text-ink-muted">No failed sources.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {failed.slice(0, 8).map((s) => (
                <li key={s.id} className="text-sm">
                  <p className="truncate text-ink">{s.title}</p>
                  <p className="truncate text-xs text-ink-muted">{s.processingError ?? 'Unknown error'}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {notScanned.length > 0 ? (
        <p className="rounded-xl border border-line bg-info-soft px-4 py-3 text-xs text-ink-muted">
          {notScanned.length} source(s) have never been malware-scanned — no scanner is configured for this
          deployment. This is a visible caveat, not an error.
        </p>
      ) : null}
    </div>
  );
}
