import type { FeedbackSession, SessionTemplate, SessionType } from '@pulsefeedback/shared';
import { apiFetch } from './api';

type Fetcher = <T>(path: string, init?: RequestInit) => Promise<T>;

/**
 * A session as the API returns it. `sessionTemplateId` is the template last applied in
 * Describe Session (cleared when the type changes); the shared type here predates it.
 */
export type SessionWithTemplate = FeedbackSession & { sessionTemplateId?: string | null };

export const SESSION_TYPE_LABELS: Record<SessionType, string> = {
  one_on_one: '1:1',
  survey: 'Survey',
};

/** Only published templates can start a session; older ones without a status count as published. */
export function isUsableTemplate(t: Pick<SessionTemplate, 'status'>): boolean {
  return (t.status ?? 'published') === 'published';
}

/** Templates that may be used for a session of `type` (the API enforces the same rule). */
export function compatibleTemplates(
  templates: SessionTemplate[],
  type: SessionType,
): SessionTemplate[] {
  return templates.filter((t) => t.sessionType === type && isUsableTemplate(t));
}

/** e.g. "4 questions · ~15 min" for a survey, "2 topics · ~20 min" for a 1:1. */
export function templateSummary(
  t: Pick<SessionTemplate, 'sessionType' | 'topics' | 'estimatedDurationMinutes'>,
): string {
  const n = t.topics.length;
  const noun = t.sessionType === 'survey' ? 'question' : 'topic';
  const parts = [`${n} ${noun}${n === 1 ? '' : 's'}`];
  if (t.estimatedDurationMinutes) parts.push(`~${t.estimatedDurationMinutes} min`);
  return parts.join(' · ');
}

/** Published templates the signed-in user can see for one session type (org-scoped by the API). */
export async function fetchTemplatesFor(
  type: SessionType,
  fetcher: Fetcher = apiFetch,
): Promise<SessionTemplate[]> {
  const qs = new URLSearchParams({ sessionType: type, status: 'published' });
  const data = await fetcher<{ items: SessionTemplate[] }>(`/api/session-templates?${qs}`);
  return compatibleTemplates(data.items, type);
}

/**
 * Fills a draft from a template on the server: title, goal, tone and every topic (survey
 * questions keep their response type and options). Rejected for another type's template.
 */
export function applySessionTemplate(
  sessionId: string,
  templateId: string,
  fetcher: Fetcher = apiFetch,
): Promise<SessionWithTemplate> {
  return fetcher<SessionWithTemplate>(`/api/sessions/${sessionId}/apply-template`, {
    method: 'POST',
    body: JSON.stringify({ templateId }),
  });
}

/** Templates page "Use in new session": a draft of the template's type, filled from it. */
export async function startSessionFromTemplate(
  template: Pick<SessionTemplate, 'id' | 'name' | 'sessionType'>,
  fetcher: Fetcher = apiFetch,
): Promise<SessionWithTemplate> {
  const draft = await fetcher<FeedbackSession>('/api/sessions/draft', {
    method: 'POST',
    body: JSON.stringify({
      entryMode: 'blank',
      type: template.sessionType,
      title: template.name,
      wizardStep: 'describe',
    }),
  });
  return applySessionTemplate(draft.id, template.id, fetcher);
}

/** The Describe Session prompt text for a chosen template. */
export function templatePrompt(
  t: Pick<SessionTemplate, 'goalPrompt' | 'description' | 'topics' | 'tone'>,
): string {
  const topicLines = t.topics.map((topic, i) => `${i + 1}. ${topic.title}`).join('\n');
  return [
    t.goalPrompt?.trim() || t.description,
    topicLines ? `Suggested topics:\n${topicLines}` : null,
    `Tone: ${t.tone ?? 'supportive'}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** The shortest duration option that covers every template topic (else the longest). */
export function durationIdForTopicCount<Id extends string>(
  options: readonly { id: Id; topicCount: number }[],
  count: number,
): Id {
  return (options.find((o) => o.topicCount >= count) ?? options[options.length - 1]).id;
}
