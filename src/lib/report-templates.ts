import type { FeedbackSession, ReportTemplate, SessionType } from '@pulsefeedback/shared';
import { ApiError, apiFetch } from './api';

type Fetcher = <T>(path: string, init?: RequestInit) => Promise<T>;
type Kind = ReportTemplate['kind'];

/** The order S5 shows report types in. */
export const REPORT_KINDS: readonly Kind[] = ['summary', 'themes', 'scores', 'custom'];

export const REPORT_KIND_LABELS: Record<Kind, string> = {
  summary: 'Summary',
  themes: 'Themes',
  scores: 'Scores',
  custom: 'Custom',
};

/** Templates usable for `type`, as Summary, Themes, Scores, Custom (then by name). */
export function reportTemplateOptions(
  templates: ReportTemplate[],
  type: SessionType,
): ReportTemplate[] {
  const rank = (k: Kind) => {
    const i = REPORT_KINDS.indexOf(k);
    return i < 0 ? REPORT_KINDS.length : i;
  };
  return templates
    .filter((t) => t.sessionTypes.includes(type))
    .sort((a, b) => rank(a.kind) - rank(b.kind) || a.name.localeCompare(b.name));
}

/**
 * The selection to show when S5 opens: the saved template if it is still offered, else
 * nothing. Never picks one on the user's behalf, so a skipped step stays skipped.
 */
export function initialReportSelection(
  savedId: string | null | undefined,
  options: ReportTemplate[],
): string {
  return savedId && options.some((t) => t.id === savedId) ? savedId : '';
}

/** GET /api/report-templates for the session type (system templates plus the org's own). */
export async function fetchReportTemplates(
  type: SessionType,
  fetcher: Fetcher = apiFetch,
): Promise<ReportTemplate[]> {
  const data = await fetcher<{ items: ReportTemplate[] }>(
    `/api/report-templates?sessionType=${encodeURIComponent(type)}`,
  );
  return reportTemplateOptions(data.items, type);
}

/** Saves (or, with null, clears) the session's report template. */
export function saveReportTemplate(
  sessionId: string,
  reportTemplateId: string | null,
  fetcher: Fetcher = apiFetch,
): Promise<FeedbackSession> {
  return fetcher<FeedbackSession>(`/api/sessions/${sessionId}`, {
    method: 'PATCH',
    body: JSON.stringify({ reportTemplateId }),
  });
}

/** A clear message for a failed load or save. */
export function reportTemplateErrorMessage(err: unknown, action: 'load' | 'save'): string {
  const fallback =
    action === 'load' ? 'Could not load report templates.' : 'Could not save the report template.';
  if (err instanceof ApiError && err.status === 403) {
    return action === 'load'
      ? 'You do not have permission to view report templates.'
      : 'You do not have permission to change this session.';
  }
  if (err instanceof Error && err.message) return `${fallback} ${err.message}`;
  return fallback;
}
