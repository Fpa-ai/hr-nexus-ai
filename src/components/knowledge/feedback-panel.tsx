'use client';

import { useEffect, useState } from 'react';
import type { KnowledgeFeedback, KnowledgeFeedbackStatus } from '@pulsefeedback/shared';
import { useHasPermission } from '@/lib/use-permissions';
import { apiFetch } from '@/lib/api';
import { listFeedback, resolveFeedback } from '@/lib/kb-api';
import { errorMessage, formatDateTime } from './kb-ui';

const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'reviewing', label: 'Reviewing' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
];

const NEXT_STATUSES: KnowledgeFeedbackStatus[] = ['open', 'reviewing', 'resolved', 'dismissed'];

export function FeedbackPanel() {
  const canManage = useHasPermission('kb:feedback_manage');
  const [items, setItems] = useState<KnowledgeFeedback[] | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    setError(null);
    try {
      setItems(await listFeedback({ status: status || undefined }));
    } catch (e) {
      setError(errorMessage(e, 'Failed to load feedback'));
    }
  }

  useEffect(() => {
    apiFetch<{ id: string }>('/api/auth/me')
      .then((me) => setUserId(me.id))
      .catch(() => setUserId(null));
  }, []);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  async function setStatusFor(item: KnowledgeFeedback, next: KnowledgeFeedbackStatus) {
    setBusyId(item.id);
    setError(null);
    setNotice(null);
    try {
      await resolveFeedback(item.id, { status: next });
      setNotice('Updated.');
      await load();
    } catch (e) {
      setError(errorMessage(e, 'Failed to update feedback'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-serif text-3xl tracking-tight text-ink">Answer feedback</h1>
        <p className="mt-1 text-sm text-ink-muted">
          {canManage
            ? 'All feedback for this organization, including the shared fallback queue (no owner configured).'
            : 'Feedback routed to you as the configured owner of the cited source.'}
        </p>
      </div>

      <div className="flex gap-2">
        {STATUS_OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            className={`rounded-xl px-3 py-1.5 text-sm ${
              status === o.value ? 'bg-accent-soft text-accent' : 'border border-line text-ink-muted'
            }`}
            onClick={() => setStatus(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>

      {error ? <p className="rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">{error}</p> : null}
      {notice ? <p className="rounded-xl border border-line bg-accent-soft px-4 py-2 text-sm">{notice}</p> : null}

      {items === null ? (
        <p className="text-sm text-ink-muted">Loading…</p>
      ) : items.length === 0 ? (
        <p className="rounded-2xl border border-line bg-bg-elevated p-6 text-sm text-ink-muted">
          No feedback {status ? `with status "${status}"` : 'yet'}.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {items.map((f) => {
            const canResolve = canManage || (userId && f.ownerUserId === userId);
            return (
              <div key={f.id} className="rounded-2xl border border-line bg-bg-elevated p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {f.rating ? (
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs ${
                          f.rating === 'helpful' ? 'bg-accent-soft text-accent' : 'bg-warn-soft text-ink'
                        }`}
                      >
                        {f.rating === 'helpful' ? 'Helpful' : 'Not helpful'}
                      </span>
                    ) : null}
                    {f.issueType ? (
                      <span className="rounded-full bg-info-soft px-2 py-0.5 text-xs text-ink-muted capitalize">
                        {f.issueType}
                      </span>
                    ) : null}
                    {f.surface ? (
                      <span className="rounded-full bg-info-soft px-2 py-0.5 text-xs text-ink-muted">
                        {f.surface.replace('_', ' ')}
                      </span>
                    ) : null}
                    {!f.routed ? (
                      <span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs text-ink">
                        Fallback queue — no owner configured
                      </span>
                    ) : null}
                  </div>
                  <span className="text-xs text-ink-muted">{formatDateTime(f.createdAt)}</span>
                </div>

                {f.explanation ? <p className="mt-2 text-sm text-ink">{f.explanation}</p> : null}

                {f.citationSourceId ? (
                  <p className="mt-2 text-xs text-ink-muted">
                    Cites source {f.citationSourceId}
                    {f.citationSourceVersion ? ` (v${f.citationSourceVersion})` : ''}
                  </p>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs uppercase tracking-wide text-ink-muted">Status: {f.status}</span>
                  {canResolve ? (
                    <div className="flex gap-1">
                      {NEXT_STATUSES.filter((s) => s !== f.status).map((s) => (
                        <button
                          key={s}
                          type="button"
                          disabled={busyId === f.id}
                          className="rounded-lg border border-line px-2 py-1 text-xs text-ink-muted hover:bg-info-soft hover:text-ink"
                          onClick={() => void setStatusFor(f, s)}
                        >
                          Mark {s}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                {f.resolutionNote ? (
                  <p className="mt-2 rounded-lg bg-info-soft/60 px-3 py-2 text-xs text-ink-muted">
                    {f.resolutionNote}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
