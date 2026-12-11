import type { CampaignDetail, FeedbackSession, SessionStatus } from '@pulsefeedback/shared';

/** Shared test fixtures for the campaign report view-model and PDF tests. */
export const NOW = '2026-06-15T12:00:00.000Z';
export const day = 86_400_000;
export const iso = (offsetDays: number) => new Date(Date.parse(NOW) + offsetDays * day).toISOString();

export function session(over: Partial<FeedbackSession> & { id: string }): FeedbackSession {
  return {
    orgId: 'org',
    title: `Session ${over.id}`,
    type: 'survey',
    status: 'draft',
    startAt: iso(-5),
    endAt: iso(5),
    createdBy: 'u',
    createdByName: 'U',
    campaignId: 'c1',
    progress: { invited: 0, completed: 0, percent: 0, health: 'no_schedule' },
    favorite: false,
    participantCount: 0,
    topics: [],
    goalPrompt: null,
    wizardStep: 'schedule',
    entryMode: 'blank',
    tone: null,
    reportTemplateId: null,
    participantIds: [],
    assignedUserIds: [],
    participantTitle: null,
    participantDescription: null,
    welcomeMessage: null,
    anonymous: false,
    invitation: { subject: '', header: '', body: '' },
    engagementMetrics: [],
    knowledgeCollectionIds: [],
    createdAt: iso(-10),
    updatedAt: iso(-1),
    ...over,
  } as FeedbackSession;
}

export function detail(sessions: FeedbackSession[], over: Partial<CampaignDetail> = {}): CampaignDetail {
  const counts = { draft: 0, scheduled: 0, ongoing: 0, completed: 0, archived: 0 } as Record<SessionStatus, number>;
  for (const s of sessions) counts[s.status] += 1;
  const done = counts.completed;
  return {
    id: 'c1',
    orgId: 'org',
    title: 'Campaign',
    type: 'independent',
    objective: 'Understand engagement',
    background: null,
    targetAudience: null,
    intendedDecision: null,
    status: 'ongoing',
    startAt: iso(-10),
    endAt: iso(10),
    createdBy: 'u',
    createdByName: 'Asha',
    cadence: null,
    recurringMode: null,
    masterPrompt: null,
    linkedSequence: [],
    sessionTemplateId: null,
    sessionsCompleted: done,
    sessionsTotal: sessions.length,
    percent: 0,
    health: 'on_track',
    createdAt: iso(-12),
    updatedAt: iso(-1),
    sessions,
    sessionProgress: sessions.map((s) => ({
      sessionId: s.id,
      invited: s.progress.invited,
      completed: s.progress.completed,
      percentage: s.progress.invited ? Math.round((s.progress.completed / s.progress.invited) * 100) : 0,
      hasDataIssue: s.progress.completed > s.progress.invited,
    })),
    progress: { totalInvited: 0, totalCompleted: 0, percentage: 0, hasDataIssue: false },
    summary: {
      generatedAt: NOW,
      totalSessions: sessions.length,
      statusCounts: counts,
      typeCounts: {
        one_on_one: sessions.filter((s) => s.type === 'one_on_one').length,
        survey: sessions.filter((s) => s.type === 'survey').length,
      },
      completionPercent: sessions.length ? Math.round((done / sessions.length) * 100) : 0,
      overdueSessionIds: [],
      attention: [],
    },
    ...over,
  } as CampaignDetail;
}

export const prog = (invited: number, completed: number) => ({ invited, completed, percent: 0, health: 'on_track' as const });
