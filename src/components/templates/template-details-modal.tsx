'use client';

import type { SessionTemplate, SessionTemplateStatus } from '@pulsefeedback/shared';
import { Modal } from '../contacts/modal';
import {
  RESPONSE_TYPE_LABELS,
  StatusBadge,
  TagList,
  TypeBadge,
  VisibilityBadge,
  formatDate,
  formatDuration,
  isReadOnly,
  templateStatus,
} from './template-badges';

function Meta({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <div>
      <dt className="text-xs font-medium text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-sm text-ink">{value || '—'}</dd>
    </div>
  );
}

/** Status changes offered for an editable template, as [target status, button label]. */
function statusActions(status: SessionTemplateStatus): [SessionTemplateStatus, string][] {
  if (status === 'draft') return [['published', 'Publish'], ['archived', 'Archive']];
  if (status === 'published') return [['draft', 'Move to draft'], ['archived', 'Archive']];
  return [['draft', 'Restore as draft']];
}

export function TemplateDetailsModal({
  template,
  sourceName,
  canWrite,
  busy,
  error,
  onClose,
  onEdit,
  onDuplicate,
  onStatusChange,
  onUse,
}: {
  template: SessionTemplate;
  /** Name of the template this one was duplicated from, when known. */
  sourceName?: string;
  canWrite: boolean;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onStatusChange: (status: SessionTemplateStatus) => void;
  /** Starts a new session from this template; omitted when it cannot be used. */
  onUse?: () => void;
}) {
  const readOnly = isReadOnly(template);
  const status = templateStatus(template);

  return (
    <Modal title={template.name} description={template.description} onClose={onClose} size="lg">
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <TypeBadge template={template} />
        <StatusBadge status={status} />
        <VisibilityBadge template={template} />
        {template.pack ? (
          <span className="text-xs text-ink-muted">{template.pack}</span>
        ) : null}
      </div>

      {readOnly ? (
        <p className="mt-4 rounded-xl border border-line bg-info-soft px-4 py-2 text-sm text-ink-muted">
          This is a built-in system template and can’t be edited. Duplicate it to create an
          editable draft for your organization.
        </p>
      ) : null}

      <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Meta label="Category" value={template.category} />
        <Meta label="Audience" value={template.audience} />
        <Meta label="Estimated duration" value={formatDuration(template.estimatedDurationMinutes)} />
        <Meta label="Tone" value={template.tone} />
        <Meta label="Version" value={template.version ? `v${template.version}` : null} />
        <Meta label="Rollout pack" value={template.pack} />
        <Meta label="Created" value={formatDate(template.createdAt)} />
        <Meta label="Last updated" value={formatDate(template.updatedAt)} />
        {template.sourceTemplateId ? (
          <Meta label="Duplicated from" value={sourceName ?? 'Another template'} />
        ) : null}
      </dl>

      {template.tags?.length ? (
        <div className="mt-4">
          <TagList tags={template.tags} />
        </div>
      ) : null}

      {template.goalPrompt ? (
        <section className="mt-5">
          <h3 className="text-xs font-medium text-ink-muted">Goal</h3>
          <p className="mt-1 text-sm text-ink">{template.goalPrompt}</p>
        </section>
      ) : null}

      {template.rolloutSuggestion ? (
        <section className="mt-4">
          <h3 className="text-xs font-medium text-ink-muted">Rollout suggestion</h3>
          <p className="mt-1 text-sm text-ink">{template.rolloutSuggestion}</p>
        </section>
      ) : null}

      <section className="mt-5 border-t border-line pt-4">
        <h3 className="text-xs font-medium text-ink-muted">
          {template.sessionType === 'survey' ? 'Questions' : 'Topics'} ({template.topics.length})
        </h3>
        {template.topics.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">No topics yet.</p>
        ) : (
          <ol className="mt-2 space-y-3">
            {template.topics.map((topic, i) => (
              <li key={topic.id} className="text-sm">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-ink-muted">{i + 1}.</span>
                  <span className="text-ink">{topic.title}</span>
                  {topic.responseType ? (
                    <span className="rounded-md bg-info-soft px-1.5 py-0.5 text-[11px] text-ink-muted">
                      {RESPONSE_TYPE_LABELS[topic.responseType]}
                    </span>
                  ) : null}
                </div>
                {topic.options?.length ? (
                  <p className="mt-1 pl-5 text-xs text-ink-muted">{topic.options.join(' · ')}</p>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </section>

      {error ? (
        <p className="mt-4 rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">{error}</p>
      ) : null}

      <div className="mt-6 flex flex-wrap justify-end gap-2">
        {canWrite && !readOnly
          ? statusActions(status).map(([next, label]) => (
              <button
                key={next}
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={() => onStatusChange(next)}
              >
                {label}
              </button>
            ))
          : null}
        {canWrite ? (
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onDuplicate}>
            Duplicate
          </button>
        ) : null}
        {canWrite && !readOnly ? (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={onEdit}>
            Edit
          </button>
        ) : null}
        {onUse ? (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={onUse}>
            Use in new session
          </button>
        ) : null}
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
