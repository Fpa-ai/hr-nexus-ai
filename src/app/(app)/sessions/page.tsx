'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type {
  FeedbackSession,
  HealthStatus,
  SessionBoardFilter,
  SessionListResponse,
  SessionType,
} from '@pulsefeedback/shared';
import { AssistantMark } from '@/components/assistant-mark';
import { getAccessToken, renewAccessToken } from '@/lib/api';
import { useHasPermission } from '@/lib/use-permissions';
import { SessionReportPanel } from '@/components/sessions/session-report';
import { reportActionFor } from '@/lib/session-reports';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

const FILTERS: { id: SessionBoardFilter; label: string }[] = [
  { id: 'ongoing', label: 'Ongoing' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'drafts', label: 'Drafts' },
  { id: 'completed', label: 'Completed' },
  { id: 'archived', label: 'Archived' },
];

const COLUMNS: { type: SessionType; title: string }[] = [
  { type: 'one_on_one', title: '1:1 Discussions' },
  { type: 'survey', title: 'Surveys' },
];

function formatWhen(iso: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return `Today ${time}`;
  return `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} ${time}`;
}

function timeLeft(endAt: string | null) {
  if (!endAt) return 'No schedule';
  const ms = new Date(endAt).getTime() - Date.now();
  if (ms <= 0) return 'Ended';
  const days = Math.floor(ms / (24 * 60 * 60 * 1000));
  const hours = Math.floor((ms % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  if (days > 0) return `${days} days ${hours} hr left`;
  const mins = Math.floor((ms % (60 * 60 * 1000)) / (60 * 1000));
  return `${hours} hr ${mins} min left`;
}

function healthLabel(h: HealthStatus) {
  if (h === 'on_track') return 'On track';
  if (h === 'no_schedule') return 'No schedule';
  return h.replace(/_/g, ' ');
}

function healthTone(h: HealthStatus) {
  if (h === 'on_track' || h === 'done') return 'text-accent bg-accent-soft';
  if (h === 'behind') return 'text-amber-900 bg-warn-soft';
  return 'text-ink-muted bg-info-soft';
}

function SessionCard({ session }: { session: FeedbackSession }) {
  const canWriteSessions = useHasPermission('sessions:write');
  const canReadReports = useHasPermission('reports:read');
  const reportAction = reportActionFor(session, { canWriteSessions, canReadReports });
  const [reportOpen, setReportOpen] = useState(false);
  const overdue =
    session.endAt &&
    new Date(session.endAt).getTime() < Date.now() &&
    session.status === 'ongoing';

  return (
    <article className="rounded-xl border border-line bg-bg-elevated p-4 shadow-[var(--card-shadow)] transition hover:shadow-md">
      {/* Start / end row */}
      <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span
            className={`h-2 w-2 rounded-full ${
              session.status === 'ongoing' ? 'bg-emerald-500' : 'bg-ink-muted/40'
            }`}
          />
          {formatWhen(session.startAt)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          {formatWhen(session.endAt)}
          {overdue || session.progress.health === 'behind' ? (
            <span className="text-amber-600" title="Needs attention">
              ▲
            </span>
          ) : null}
        </span>
      </div>

      {/* Title */}
      <div className="mt-2.5 flex items-start gap-2">
        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-info-soft text-[10px] font-semibold uppercase text-ink-muted">
          {session.type === 'survey' ? 'S' : '1:1'}
        </span>
        <h3 className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-ink">
          {session.title}
        </h3>
      </div>

      {/* Invited / Completed */}
      <div className="mt-3 flex items-center gap-4 text-xs text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
          Invited <strong className="font-semibold text-ink">{session.progress.invited}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-ink-muted/50" />
          Completed{' '}
          <strong className="font-semibold text-ink">{session.progress.completed}</strong>
        </span>
      </div>

      {/* Response rate */}
      <div className="mt-3">
        <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
          <span className="text-ink-muted">Response rate</span>
          <span
            className={`rounded-md px-2 py-0.5 text-[11px] font-medium capitalize ${healthTone(session.progress.health)}`}
          >
            {healthLabel(session.progress.health)} {session.progress.percent}%
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-info-soft">
          <div
            className={`h-full rounded-full transition-[width] duration-500 ${
              session.progress.health === 'behind' ? 'bg-amber-500' : 'bg-accent'
            }`}
            style={{ width: `${Math.min(session.progress.percent, 100)}%` }}
          />
        </div>
      </div>

      <p className="mt-3 text-[11px] text-ink-muted">
        Created by: <span className="text-ink">{session.createdByName || '—'}</span>
      </p>

      {reportAction ? (
        <button
          type="button"
          onClick={() => setReportOpen(true)}
          className="mt-3 w-full rounded-lg border border-line bg-bg px-3 py-1.5 text-xs font-medium text-ink hover:border-accent/40"
        >
          {reportAction === 'generate' ? 'Generate report' : 'View report'}
        </button>
      ) : null}
      {reportAction && reportOpen ? (
        <SessionReportPanel
          sessionId={session.id}
          sessionTitle={session.title}
          action={reportAction}
          onClose={() => setReportOpen(false)}
        />
      ) : null}

      {/* Footer */}
      <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5">
        <span className="text-[11px] text-ink-muted">{timeLeft(session.endAt)}</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={`inline-flex h-7 w-7 items-center justify-center rounded-md text-sm ${
              session.favorite ? 'text-accent' : 'text-ink-muted hover:bg-info-soft'
            }`}
            title="Favorite"
            aria-label="Favorite"
          >
            ♥
          </button>
          <button
            type="button"
            className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[11px] text-ink-muted hover:bg-info-soft"
            title="Participants"
          >
            👤 {session.participantCount}
          </button>
          <button
            type="button"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted hover:bg-info-soft"
            title="Share"
            aria-label="Share"
          >
            ↗
          </button>
          <button
            type="button"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted hover:bg-info-soft"
            title="More"
            aria-label="More"
          >
            ⋯
          </button>
        </div>
      </div>
    </article>
  );
}

function SessionColumn({
  title,
  type,
  filter,
  onFilterChange,
  sessions,
  loading,
  search,
  onSearchChange,
  canRead,
}: {
  title: string;
  type: SessionType;
  filter: SessionBoardFilter;
  onFilterChange: (f: SessionBoardFilter) => void;
  sessions: FeedbackSession[];
  loading: boolean;
  search: string;
  onSearchChange: (q: string) => void;
  canRead: boolean;
}) {
  const [showSearch, setShowSearch] = useState(false);

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col rounded-2xl border border-line bg-bg-elevated/80">
      {/* Column header */}
      <div className="flex items-start justify-between gap-2 border-b border-line px-4 pb-3 pt-4">
        <div>
          <h2 className="font-serif text-xl text-ink">{title}</h2>
          <p className="mt-0.5 text-[11px] text-ink-muted">Sorted by: End Time</p>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-info-soft"
            title="Sort"
            aria-label="Sort"
          >
            ↕
          </button>
          <button
            type="button"
            onClick={() => setShowSearch((v) => !v)}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-info-soft ${
              showSearch ? 'bg-info-soft text-ink' : 'text-ink-muted'
            }`}
            title="Search"
            aria-label="Search"
          >
            ⌕
          </button>
          <button
            type="button"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-info-soft"
            title="Column menu"
            aria-label="Column menu"
          >
            ☰
          </button>
        </div>
      </div>

      {showSearch ? (
        <div className="border-b border-line px-4 py-2">
          <input
            className="w-full rounded-lg border border-line bg-bg px-3 py-1.5 text-sm text-ink outline-none focus:border-accent"
            placeholder={`Search ${title.toLowerCase()}…`}
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>
      ) : null}

      {/* Filter chips */}
      <div className="flex flex-wrap gap-1.5 border-b border-line px-4 py-3">
        {FILTERS.map((f) => (
          <button
            key={`${type}-${f.id}`}
            type="button"
            onClick={() => onFilterChange(f.id)}
            className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
              filter === f.id
                ? 'bg-accent text-white'
                : 'bg-info-soft text-ink-muted hover:text-ink'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Cards */}
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
        {loading ? <p className="text-sm text-ink-muted">Loading…</p> : null}
        {!loading && sessions.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-line px-4 py-16 text-center text-sm text-ink-muted">
            {canRead ? (
              'No sessions found.'
            ) : (
              <span>
                <span className="block font-medium text-ink">No access to sessions</span>
                <span className="mt-1 block text-xs">Ask an administrator for the sessions:read permission.</span>
              </span>
            )}
          </div>
        ) : null}
        {sessions.map((s) => (
          <SessionCard key={s.id} session={s} />
        ))}
      </div>
    </section>
  );
}

export default function SessionsPage() {
  const [tab, setTab] = useState<'sessions' | 'campaigns'>('sessions');
  const [filters, setFilters] = useState<Record<SessionType, SessionBoardFilter>>({
    one_on_one: 'ongoing',
    survey: 'ongoing',
  });
  const [search, setSearch] = useState<Record<SessionType, string>>({
    one_on_one: '',
    survey: '',
  });
  const [columns, setColumns] = useState<SessionListResponse['columns']>({
    one_on_one: [],
    survey: [],
  });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const ensureToken = getAccessToken;
  // UX only — the API enforces sessions:read / sessions:write on every request regardless.
  const canRead = useHasPermission('sessions:read');

  const loadColumn = useCallback(
    async (
      type: SessionType,
      filter: SessionBoardFilter,
      accessToken: string,
      q: string,
    ) => {
      const qs = new URLSearchParams({ type, filter, sortBy: 'endAt' });
      if (q.trim()) qs.set('search', q.trim());
      const res = await fetch(`${API}/api/sessions?${qs}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.status === 401) {
        const err = new Error('unauthorized') as Error & { code?: string };
        err.code = 'unauthorized';
        throw err;
      }
      if (!res.ok) {
        throw new Error(`Failed to load ${type} sessions (${res.status})`);
      }
      const data = (await res.json()) as SessionListResponse;
      return data.items;
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    async function run() {
      if (!canRead) {
        // No sessions:read: don't call the API; the empty board and notice below explain why.
        setColumns({ one_on_one: [], survey: [] });
        setError(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        let accessToken = await ensureToken();
        if (cancelled) return;

        const fetchBoth = (token: string) =>
          Promise.all([
            loadColumn('one_on_one', filters.one_on_one, token, search.one_on_one),
            loadColumn('survey', filters.survey, token, search.survey),
          ]);

        let one: FeedbackSession[];
        let survey: FeedbackSession[];
        try {
          [one, survey] = await fetchBoth(accessToken);
        } catch (e) {
          const unauthorized =
            e instanceof Error && (e as Error & { code?: string }).code === 'unauthorized';
          if (!unauthorized) throw e;
          accessToken = await renewAccessToken();
          if (cancelled) return;
          [one, survey] = await fetchBoth(accessToken);
        }

        if (cancelled) return;
        setColumns({ one_on_one: one, survey });
        setError(null);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Failed to load');
          setColumns({ one_on_one: [], survey: [] });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [canRead, ensureToken, filters, loadColumn, search]);

  const setFilter = useCallback((type: SessionType, filter: SessionBoardFilter) => {
    setFilters((prev) => ({ ...prev, [type]: filter }));
  }, []);

  const totals = useMemo(
    () => columns.one_on_one.length + columns.survey.length,
    [columns],
  );

  const canCreate = useHasPermission('sessions:write');

  return (
    <div className="flex h-[calc(100vh-3.5rem)] min-h-[640px] flex-col">
      {/* Board top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div className="flex flex-wrap items-end gap-6">
          <button
            type="button"
            onClick={() => setTab('sessions')}
            className={`text-left ${tab === 'sessions' ? '' : 'opacity-50'}`}
          >
            <h1 className="font-serif text-3xl tracking-tight text-ink">Sessions</h1>
            <p className="mt-0.5 text-xs text-ink-muted">1:1 Discussions · Surveys</p>
          </button>
          <Link
            href="/programs"
            className={`text-left ${tab === 'campaigns' ? '' : 'opacity-50 hover:opacity-80'}`}
          >
            <p className="font-serif text-2xl text-ink">Programs</p>
            <p className="mt-0.5 text-xs text-ink-muted">Recurring · Linked · Independent</p>
          </Link>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn btn-secondary gap-2"
            title="AI Assistant"
            onClick={() => window.dispatchEvent(new Event('hr-nexus-open-assistant'))}
          >
            <AssistantMark size={15} />
            AI Assistant
          </button>
          {canCreate ? (
            <Link href="/sessions/create" className="btn btn-primary">
              + Create Session
            </Link>
          ) : (
            <span
              className="rounded-full border border-line bg-info-soft px-3 py-1 text-xs font-medium text-ink-muted"
              title={canRead ? 'You can view sessions but not change them.' : 'You have no access to sessions.'}
            >
              {canRead ? 'View only' : 'No access'}
            </span>
          )}
        </div>
      </div>

      {!canRead ? (
        <p role="status" className="mt-4 rounded-xl border border-line bg-info-soft px-4 py-3 text-sm text-ink">
          You don&apos;t have permission to view sessions. Contact your administrator to request access.
        </p>
      ) : error ? (
        <p role="alert" className="mt-4 rounded-xl border border-line bg-warn-soft px-4 py-3 text-sm text-ink">
          {error}
        </p>
      ) : null}

      {canRead ? (
        <p className="mt-3 text-[11px] text-ink-muted">
          {loading ? 'Loading board…' : `${totals} sessions in view`}
        </p>
      ) : null}

      {/* Two-column board (Focus Groups intentionally omitted) */}
      <div className="mt-3 flex min-h-0 flex-1 gap-4">
        {COLUMNS.map((col) => (
          <SessionColumn
            key={col.type}
            title={col.title}
            type={col.type}
            filter={filters[col.type]}
            onFilterChange={(f) => setFilter(col.type, f)}
            sessions={columns[col.type]}
            loading={loading}
            search={search[col.type]}
            onSearchChange={(q) => setSearch((prev) => ({ ...prev, [col.type]: q }))}
            canRead={canRead}
          />
        ))}
      </div>
    </div>
  );
}
