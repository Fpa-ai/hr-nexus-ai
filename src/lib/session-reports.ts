import type { FeedbackSession, SessionReport } from '@pulsefeedback/shared';
import { ApiError, apiFetch } from './api';

type Fetcher = <T>(path: string, init?: RequestInit) => Promise<T>;

/** What the session card offers for a session: nothing, generate (can write), or just view. */
export type ReportAction = 'generate' | 'view' | null;

/**
 * Reports exist for COMPLETED SURVEYS only. Generating needs `sessions:write` and `reports:read`
 * (the API enforces the same); someone with only `reports:read` can open an existing report.
 */
export function reportActionFor(
  session: Pick<FeedbackSession, 'type' | 'status'>,
  perms: { canWriteSessions: boolean; canReadReports: boolean },
): ReportAction {
  if (session.type !== 'survey' || session.status !== 'completed') return null;
  if (!perms.canReadReports) return null;
  return perms.canWriteSessions ? 'generate' : 'view';
}

/** The stored report, or null when none has been generated yet (the API answers 404). */
export async function fetchSessionReport(
  sessionId: string,
  fetcher: Fetcher = apiFetch,
): Promise<SessionReport | null> {
  try {
    return await fetcher<SessionReport>(`/api/sessions/${sessionId}/report`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

/** Generates (or regenerates) the report. `reportTemplateId` is only sent when overriding. */
export function generateSessionReport(
  sessionId: string,
  reportTemplateId?: string | null,
  fetcher: Fetcher = apiFetch,
): Promise<SessionReport> {
  return fetcher<SessionReport>(`/api/sessions/${sessionId}/generate-report`, {
    method: 'POST',
    body: JSON.stringify(reportTemplateId ? { reportTemplateId } : {}),
  });
}

/** A clear, inline-friendly message for a failed load or generation. */
export function reportErrorMessage(err: unknown, action: 'load' | 'generate'): string {
  const fallback = action === 'load' ? 'Could not load the report.' : 'Could not generate the report.';
  if (err instanceof ApiError && err.status === 403) {
    return action === 'load'
      ? 'You do not have permission to view this report.'
      : 'You do not have permission to generate reports.';
  }
  // The API's 400s are written for people ("The survey must be completed…", "no submitted responses").
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}
