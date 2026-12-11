import type {
  SessionTemplate,
  SessionTemplateStatus,
  SessionTemplateVisibility,
  SurveyResponseType,
} from '@pulsefeedback/shared';

export const STATUS_LABELS: Record<SessionTemplateStatus, string> = {
  draft: 'Draft',
  published: 'Published',
  archived: 'Archived',
};

export const VISIBILITY_LABELS: Record<SessionTemplateVisibility, string> = {
  system: 'System',
  organization: 'Organization',
  private: 'Private',
};

export const RESPONSE_TYPE_LABELS: Record<SurveyResponseType, string> = {
  scale: 'Scale',
  multiple_choice: 'Multiple choice',
  text: 'Free text',
  yes_no: 'Yes / No',
};

const STATUS_STYLES: Record<SessionTemplateStatus, string> = {
  published: 'bg-accent-soft text-ink',
  draft: 'bg-info-soft text-ink-muted',
  archived: 'bg-warn-soft text-ink-muted',
};

/** Older API responses may omit metadata; mirror the backend's defaults. */
export function templateStatus(t: SessionTemplate): SessionTemplateStatus {
  return t.status ?? 'published';
}

export function templateVisibility(t: SessionTemplate): SessionTemplateVisibility {
  return t.visibility ?? (t.orgId ? 'organization' : 'system');
}

export function isReadOnly(t: SessionTemplate): boolean {
  return t.readOnly ?? !t.orgId;
}

export function formatDuration(minutes?: number): string | null {
  if (!minutes) return null;
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ''}`;
}

export function formatDate(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? null
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(d);
}

const BADGE = 'rounded-md px-2 py-0.5 text-[11px] font-medium';

export function TypeBadge({ template }: { template: SessionTemplate }) {
  return (
    <span className={`${BADGE} bg-info-soft uppercase text-ink-muted`}>
      {template.sessionType === 'survey' ? 'Survey' : '1:1'}
    </span>
  );
}

export function StatusBadge({ status }: { status: SessionTemplateStatus }) {
  return <span className={`${BADGE} ${STATUS_STYLES[status]}`}>{STATUS_LABELS[status]}</span>;
}

export function VisibilityBadge({ template }: { template: SessionTemplate }) {
  const visibility = templateVisibility(template);
  return (
    <span className={`${BADGE} border border-line text-ink-muted`}>
      {VISIBILITY_LABELS[visibility]}
      {visibility === 'system' ? ' · read-only' : ''}
    </span>
  );
}

export function TagList({ tags }: { tags?: string[] }) {
  if (!tags?.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <li key={tag} className="rounded-full bg-info-soft px-2 py-0.5 text-[11px] text-ink-muted">
          #{tag}
        </li>
      ))}
    </ul>
  );
}
