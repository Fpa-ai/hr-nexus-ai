'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type {
  CreateSessionTemplateInput,
  DuplicateSessionTemplateInput,
  SessionTemplate,
  SessionTemplateStatus,
  SessionType,
} from '@pulsefeedback/shared';
import { apiFetch } from '@/lib/api';
import { isUsableTemplate, startSessionFromTemplate } from '@/lib/session-templates';
import { useHasPermission } from '@/lib/use-permissions';
import { errorMessage } from '@/components/contacts/modal';
import {
  STATUS_LABELS,
  StatusBadge,
  TagList,
  TypeBadge,
  VisibilityBadge,
  formatDuration,
  isReadOnly,
  templateStatus,
} from '@/components/templates/template-badges';
import { TemplateDetailsModal } from '@/components/templates/template-details-modal';
import {
  TemplateFormModal,
  type TemplatePayload,
} from '@/components/templates/template-form-modal';
import { DuplicateTemplateModal } from '@/components/templates/duplicate-template-modal';

type StatusFilter = SessionTemplateStatus | 'all';

const SELECT = 'rounded-xl border border-line bg-bg-elevated px-3 py-2 text-sm';
const CORE_PACK = 'Core';

const sorted = (values: Iterable<string>) =>
  [...new Set(values)].filter(Boolean).sort((a, b) => a.localeCompare(b));

export default function TemplatesPage() {
  const router = useRouter();
  const canWrite = useHasPermission('templates:write');
  const canCreateSession = useHasPermission('sessions:write');

  const [items, setItems] = useState<SessionTemplate[]>([]);
  // Every visible template regardless of filters — feeds the filter options.
  const [catalog, setCatalog] = useState<SessionTemplate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [typeFilter, setTypeFilter] = useState<'all' | SessionType>('all');
  const [status, setStatus] = useState<StatusFilter>('published');
  const [category, setCategory] = useState('');
  const [pack, setPack] = useState('');
  const [tag, setTag] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const [detail, setDetail] = useState<SessionTemplate | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  // undefined = closed, null = creating, template = editing
  const [editing, setEditing] = useState<SessionTemplate | null | undefined>(undefined);
  const [duplicating, setDuplicating] = useState<SessionTemplate | null>(null);

  // Debounce typing so each keystroke doesn't hit the API.
  useEffect(() => {
    const id = setTimeout(() => setSearch(searchInput.trim()), 250);
    return () => clearTimeout(id);
  }, [searchInput]);

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({ status });
        if (typeFilter !== 'all') qs.set('sessionType', typeFilter);
        if (category) qs.set('category', category);
        if (pack) qs.set('pack', pack);
        if (tag) qs.set('tag', tag);
        if (search) qs.set('search', search);
        const data = await apiFetch<{ items: SessionTemplate[] }>(`/api/session-templates?${qs}`);
        setItems(data.items);
      } catch (e) {
        setError(errorMessage(e, 'Failed to load templates'));
      } finally {
        setLoading(false);
      }
    },
    [status, typeFilter, category, pack, tag, search],
  );

  const loadCatalog = useCallback(async () => {
    try {
      const data = await apiFetch<{ items: SessionTemplate[] }>(
        '/api/session-templates?status=all',
      );
      setCatalog(data.items);
    } catch {
      // Filter options are a convenience; the main list reports errors.
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const refresh = () => Promise.all([load({ silent: true }), loadCatalog()]);

  const categories = useMemo(() => sorted(catalog.map((t) => t.category ?? '')), [catalog]);
  const tags = useMemo(() => sorted(catalog.flatMap((t) => t.tags ?? [])), [catalog]);
  const packs = useMemo(() => {
    const all = sorted(catalog.map((t) => t.pack ?? ''));
    // Core is the first rollout wave, so list it first.
    return all.includes(CORE_PACK) ? [CORE_PACK, ...all.filter((p) => p !== CORE_PACK)] : all;
  }, [catalog]);
  const namesById = useMemo(() => new Map(catalog.map((t) => [t.id, t.name])), [catalog]);

  const hasFilters =
    status !== 'published' || typeFilter !== 'all' || category || pack || tag || searchInput;

  function clearFilters() {
    setStatus('published');
    setTypeFilter('all');
    setCategory('');
    setPack('');
    setTag('');
    setSearchInput('');
  }

  function openDetail(t: SessionTemplate) {
    setDetailError(null);
    setDetail(t);
  }

  async function onCreate(payload: TemplatePayload) {
    const created = await apiFetch<SessionTemplate>('/api/session-templates', {
      method: 'POST',
      body: JSON.stringify(payload as CreateSessionTemplateInput),
    });
    setEditing(undefined);
    setNotice(`Created “${created.name}”.`);
    await refresh();
    openDetail(created);
  }

  async function onUpdate(t: SessionTemplate, payload: TemplatePayload) {
    const updated = await apiFetch<SessionTemplate>(`/api/session-templates/${t.id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    setEditing(undefined);
    setNotice(`Saved “${updated.name}” (v${updated.version ?? 1}).`);
    await refresh();
    openDetail(updated);
  }

  async function onDuplicate(t: SessionTemplate, input: DuplicateSessionTemplateInput) {
    const copy = await apiFetch<SessionTemplate>(`/api/session-templates/${t.id}/duplicate`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setDuplicating(null);
    setDetail(null);
    setNotice(`Created “${copy.name}” from “${t.name}”. Customize it below.`);
    await refresh();
    // The point of duplicating is to customize — go straight to the editor.
    setEditing(copy);
  }

  /** Creates a draft of the template's type, filled from it, and opens Describe Session (S2). */
  async function onUse(t: SessionTemplate) {
    setDetailBusy(true);
    setDetailError(null);
    try {
      const session = await startSessionFromTemplate(t);
      router.push(`/sessions/create/${session.id}/describe`);
    } catch (e) {
      setDetailError(errorMessage(e, 'Could not start a session from this template'));
      setDetailBusy(false);
    }
  }

  async function onStatusChange(t: SessionTemplate, next: SessionTemplateStatus) {
    setDetailBusy(true);
    setDetailError(null);
    try {
      const updated = await apiFetch<SessionTemplate>(`/api/session-templates/${t.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      setDetail(updated);
      setNotice(`“${updated.name}” is now ${STATUS_LABELS[next].toLowerCase()}.`);
      await refresh();
    } catch (e) {
      setDetailError(errorMessage(e, 'Status change failed'));
    } finally {
      setDetailBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl tracking-tight text-ink">Templates</h1>
          <p className="mt-1 text-ink-muted">
            Reusable survey and 1:1 outlines. System templates are read-only — duplicate one to
            customize it.
          </p>
        </div>
        {canWrite ? (
          <button type="button" className="btn btn-primary" onClick={() => setEditing(null)}>
            + New template
          </button>
        ) : null}
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {(['all', 'survey', 'one_on_one'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setTypeFilter(f)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${
              typeFilter === f ? 'bg-accent text-white' : 'bg-info-soft text-ink-muted'
            }`}
          >
            {f === 'all' ? 'All' : f === 'survey' ? 'Surveys' : '1:1 outlines'}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <input
          className="min-w-[220px] flex-1 rounded-xl border border-line bg-bg-elevated px-3 py-2 text-sm"
          placeholder="Search name, description or tag"
          aria-label="Search templates"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <select
          className={SELECT}
          aria-label="Status"
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
        >
          <option value="published">Published</option>
          <option value="draft">Drafts</option>
          <option value="archived">Archived</option>
          <option value="all">All statuses</option>
        </select>
        <select
          className={SELECT}
          aria-label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          className={SELECT}
          aria-label="Rollout pack"
          value={pack}
          onChange={(e) => setPack(e.target.value)}
        >
          <option value="">All packs</option>
          {packs.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select
          className={SELECT}
          aria-label="Tag"
          value={tag}
          onChange={(e) => setTag(e.target.value)}
        >
          <option value="">All tags</option>
          {tags.map((t) => (
            <option key={t} value={t}>
              #{t}
            </option>
          ))}
        </select>
        {hasFilters ? (
          <button type="button" className="btn btn-secondary" onClick={clearFilters}>
            Clear filters
          </button>
        ) : null}
      </div>

      {error ? (
        <p className="mt-4 rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">{error}</p>
      ) : null}
      {notice ? (
        <p className="mt-4 rounded-xl border border-line bg-accent-soft px-4 py-2 text-sm">
          {notice}
        </p>
      ) : null}

      {!loading ? (
        <p className="mt-4 text-xs text-ink-muted">
          {items.length} template{items.length === 1 ? '' : 's'}
          {status === 'published' ? ' available in the session wizard and campaigns' : ''}
        </p>
      ) : null}

      <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {loading ? (
          <p className="text-sm text-ink-muted">Loading…</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-ink-muted">
            {hasFilters ? 'No templates match these filters.' : 'No templates yet.'}
          </p>
        ) : (
          items.map((t) => (
            <TemplateCard
              key={t.id}
              template={t}
              canWrite={canWrite}
              onOpen={() => openDetail(t)}
              onEdit={() => setEditing(t)}
              onDuplicate={() => setDuplicating(t)}
            />
          ))
        )}
      </div>

      {detail ? (
        <TemplateDetailsModal
          template={detail}
          sourceName={detail.sourceTemplateId ? namesById.get(detail.sourceTemplateId) : undefined}
          canWrite={canWrite}
          busy={detailBusy}
          error={detailError}
          onClose={() => setDetail(null)}
          onEdit={() => {
            setDetail(null);
            setEditing(detail);
          }}
          onDuplicate={() => {
            setDetail(null);
            setDuplicating(detail);
          }}
          onStatusChange={(next) => void onStatusChange(detail, next)}
          onUse={
            canCreateSession && isUsableTemplate(detail) ? () => void onUse(detail) : undefined
          }
        />
      ) : null}

      {editing !== undefined ? (
        <TemplateFormModal
          // Remount per template so the form starts from that template's values.
          key={editing?.id ?? 'new'}
          template={editing ?? undefined}
          categories={categories}
          onClose={() => setEditing(undefined)}
          onSave={(payload) => (editing ? onUpdate(editing, payload) : onCreate(payload))}
        />
      ) : null}

      {duplicating ? (
        <DuplicateTemplateModal
          template={duplicating}
          onClose={() => setDuplicating(null)}
          onDuplicate={(input) => onDuplicate(duplicating, input)}
        />
      ) : null}
    </div>
  );
}

function TemplateCard({
  template: t,
  canWrite,
  onOpen,
  onEdit,
  onDuplicate,
}: {
  template: SessionTemplate;
  canWrite: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
}) {
  const readOnly = isReadOnly(t);
  const meta = [t.category, formatDuration(t.estimatedDurationMinutes), t.audience].filter(
    Boolean,
  );
  const shown = t.topics.slice(0, 4);

  return (
    <article className="flex flex-col rounded-2xl border border-line bg-bg-elevated p-5 shadow-[var(--card-shadow)]">
      <div className="flex flex-wrap items-center gap-1.5">
        <TypeBadge template={t} />
        <StatusBadge status={templateStatus(t)} />
        <VisibilityBadge template={t} />
      </div>

      <button type="button" onClick={onOpen} className="mt-3 text-left">
        <h2 className="font-serif text-xl text-ink hover:underline">{t.name}</h2>
        <p className="mt-1 text-sm text-ink-muted">{t.description || '—'}</p>
      </button>

      {meta.length ? <p className="mt-2 text-xs text-ink-muted">{meta.join(' · ')}</p> : null}
      {t.tags?.length ? (
        <div className="mt-2">
          <TagList tags={t.tags} />
        </div>
      ) : null}

      <ol className="mt-4 space-y-1.5 border-t border-line pt-3 text-sm text-ink">
        {shown.map((topic, i) => (
          <li key={topic.id} className="flex gap-2">
            <span className="text-ink-muted">{i + 1}.</span>
            <span>{topic.title}</span>
          </li>
        ))}
        {t.topics.length > shown.length ? (
          <li className="text-xs text-ink-muted">+{t.topics.length - shown.length} more</li>
        ) : null}
      </ol>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
        <span className="text-[11px] text-ink-muted">
          {[t.pack, t.version ? `v${t.version}` : null].filter(Boolean).join(' · ')}
        </span>
        <div className="flex gap-2">
          <button type="button" className="btn btn-secondary" onClick={onOpen}>
            Details
          </button>
          {canWrite && readOnly ? (
            <button type="button" className="btn btn-secondary" onClick={onDuplicate}>
              Duplicate
            </button>
          ) : null}
          {canWrite && !readOnly ? (
            <button type="button" className="btn btn-secondary" onClick={onEdit}>
              Edit
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
