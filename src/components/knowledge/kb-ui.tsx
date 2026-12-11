import type { KnowledgeSourceStatus } from '@pulsefeedback/shared';

export { errorMessage } from '@/components/contacts/modal';

const STATUS_STYLES: Record<KnowledgeSourceStatus, string> = {
  processing: 'bg-info-soft text-ink',
  pending_review: 'bg-info-soft text-ink',
  published: 'bg-accent-soft text-accent',
  superseded: 'bg-warn-soft text-ink',
  archived: 'bg-warn-soft text-ink',
  failed: 'bg-red-100 text-red-800',
  deleted: 'bg-red-100 text-red-800',
};

const STATUS_LABELS: Record<KnowledgeSourceStatus, string> = {
  processing: 'Processing',
  pending_review: 'Pending review',
  published: 'Published',
  superseded: 'Superseded',
  archived: 'Archived',
  failed: 'Failed',
  deleted: 'Deleted',
};

export function StatusBadge({ status }: { status: KnowledgeSourceStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

export function Pill({ children, tone = 'default' }: { children: React.ReactNode; tone?: 'default' | 'warn' }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs ${
        tone === 'warn' ? 'bg-warn-soft text-ink' : 'bg-info-soft text-ink-muted'
      }`}
    >
      {children}
    </span>
  );
}

export function formatDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return '—';
  }
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}
