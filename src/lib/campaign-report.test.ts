import { describe, expect, it } from 'vitest';
import { buildProgressBuckets, buildReportModel } from './campaign-report';
import { detail, iso, prog, session } from './campaign-report.fixtures';

describe('buildReportModel — empty and edge cases', () => {
  it('handles a campaign with zero sessions', () => {
    const m = buildReportModel(detail([]));
    expect(m.sessions).toEqual([]);
    expect(m.timeline).toBeNull();
    expect(m.insights).toHaveLength(1);
    expect(m.insights[0].title).toBe('No sessions yet');
    expect(m.executiveSummary.join(' ')).toContain('no child sessions');
  });

  it('survives missing optional fields and dates', () => {
    const m = buildReportModel(
      detail([session({ id: 'a', startAt: null, endAt: null })], {
        objective: null,
        startAt: null,
        endAt: null,
        progress: undefined,
        sessionProgress: undefined,
      }),
    );
    expect(m.participation).toBeNull();
    expect(m.timeline).toBeNull();
    expect(m.executiveSummary[0]).toContain('no objective');
    expect(m.sessions[0].percentage).toBe(0);
  });

  it('derives a summary from the sessions when an older API payload has none', () => {
    const d = detail([session({ id: 'a', status: 'completed' }), session({ id: 'b' })]);
    delete d.summary;
    const m = buildReportModel(d);
    expect(m.summary.statusCounts.completed).toBe(1);
    expect(m.summary.completionPercent).toBe(50);
  });
});

describe('buildReportModel — sessions and progress', () => {
  it('uses real per-session counters for progress and builds the Sessions workflow link', () => {
    const m = buildReportModel(
      detail([session({ id: 'a', status: 'ongoing', progress: prog(10, 4), wizardStep: 'participants' })]),
    );
    expect(m.sessions[0]).toMatchObject({
      invited: 10,
      completed: 4,
      percentage: 40,
      href: '/sessions/create/a/participants',
      typeLabel: 'Survey',
      statusLabel: 'Ongoing',
    });
  });

  it('flags overdue sessions from the server summary only', () => {
    const d = detail([session({ id: 'a', status: 'ongoing' }), session({ id: 'b', status: 'ongoing' })]);
    d.summary!.overdueSessionIds = ['a'];
    d.summary!.attention = [{ sessionId: 'a', reason: 'overdue' }];
    const m = buildReportModel(d);
    expect(m.sessions.find((s) => s.id === 'a')?.overdue).toBe(true);
    expect(m.sessions.find((s) => s.id === 'b')?.overdue).toBe(false);
    expect(m.attentionSessions.map((a) => a.session.id)).toEqual(['a']);
    expect(m.insights.some((i) => i.title.includes('past the end date'))).toBe(true);
  });

  it('status buckets stay mutually exclusive in the insight text', () => {
    const m = buildReportModel(
      detail([
        session({ id: 'a', status: 'completed' }),
        session({ id: 'b', status: 'ongoing' }),
        session({ id: 'c', status: 'scheduled' }),
        session({ id: 'd', status: 'draft' }),
      ]),
    );
    expect(m.summary.totalSessions).toBe(4);
    expect(m.executiveSummary.join(' ')).toContain('1 of 4 sessions completed (25%)');
    expect(m.executiveSummary.join(' ')).toContain('3 are still pending');
  });

  it('reports all-complete campaigns as good news with no issues', () => {
    const m = buildReportModel(
      detail([session({ id: 'a', status: 'completed' }), session({ id: 'b', status: 'completed' })]),
    );
    expect(m.insights[0]).toMatchObject({ tone: 'good', title: '100% of sessions completed' });
    expect(m.insights.some((i) => i.tone === 'warn')).toBe(false);
    expect(m.executiveSummary.join(' ')).toContain('No execution issues');
  });

  it('never claims overdue or findings for a draft campaign', () => {
    const m = buildReportModel(detail([session({ id: 'a' })], { status: 'draft' }));
    expect(m.insights.some((i) => i.title === 'Campaign not launched')).toBe(true);
    expect(m.feedbackNote).toMatch(/not part of this report/i);
  });

  it('only reports a response rate when someone was invited', () => {
    // No rollup returned by the API => no participation claim at all.
    const none = buildReportModel(detail([session({ id: 'a' })], { progress: undefined }));
    expect(none.insights.some((i) => i.title === 'No participants invited yet')).toBe(false);
    const d = detail([session({ id: 'a', progress: prog(0, 0) })]);
    d.progress = { totalInvited: 0, totalCompleted: 0, percentage: 0, hasDataIssue: false };
    expect(buildReportModel(d).insights.some((i) => i.title === 'No participants invited yet')).toBe(true);
    d.progress = { totalInvited: 8, totalCompleted: 6, percentage: 75, hasDataIssue: false };
    expect(buildReportModel(d).insights.some((i) => i.title === '75% participant response rate')).toBe(true);
  });
});

describe('buildProgressBuckets', () => {
  it('splits sessions into mutually exclusive response buckets', () => {
    const m = buildReportModel(
      detail([
        session({ id: 'a', progress: prog(0, 0) }),
        session({ id: 'b', progress: prog(10, 2) }),
        session({ id: 'c', progress: prog(10, 7) }),
        session({ id: 'd', progress: prog(10, 10) }),
        session({ id: 'e', progress: prog(4, 2) }),
      ]),
    );
    const b = Object.fromEntries(buildProgressBuckets(m.sessions).map((x) => [x.key, x.count]));
    expect(b).toEqual({ none: 1, low: 1, mid: 2, full: 1 });
    expect(Object.values(b).reduce((x, y) => x + y, 0)).toBe(5);
  });
});

describe('buildReportModel — linked campaigns', () => {
  const steps = [
    { id: 's2', title: 'Deep dive', order: 2, sessionId: 'b' },
    { id: 's1', title: 'Kick-off', order: 1, sessionId: 'a', aiDraftedAt: iso(-3) },
    { id: 's3', title: 'Wrap-up', order: 3, sessionId: 'c' },
  ];

  it('orders steps by linkedSequence order and marks completed / current / upcoming', () => {
    const m = buildReportModel(
      detail(
        [
          session({ id: 'c', status: 'scheduled', title: 'Wrap' }),
          session({ id: 'a', status: 'completed', title: 'Kick', topics: [{ id: 't1', title: 'Warm-up', order: 1 }] }),
          session({ id: 'b', status: 'ongoing', title: 'Deep' }),
        ],
        { type: 'linked', masterPrompt: 'Understand burnout drivers.', linkedSequence: steps },
      ),
    );
    expect(m.steps.map((s) => [s.number, s.title, s.state])).toEqual([
      [1, 'Kick-off', 'completed'],
      [2, 'Deep dive', 'current'],
      [3, 'Wrap-up', 'upcoming'],
    ]);
    expect(m.currentStepNumber).toBe(2);
    expect(m.sessions.map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(m.sessions[0]).toMatchObject({ stepNumber: 1, stepTitle: 'Kick-off' });
    expect(m.masterPrompt).toBe('Understand burnout drivers.');
    expect(m.step1).toMatchObject({ title: 'Kick-off', sessionTitle: 'Kick', topics: ['Warm-up'], draftedAt: iso(-3) });
    expect(m.insights.some((i) => i.title === '1 of 3 steps complete')).toBe(true);
  });

  it('marks every step completed when all sessions are done', () => {
    const m = buildReportModel(
      detail(
        [
          session({ id: 'a', status: 'completed' }),
          session({ id: 'b', status: 'completed' }),
          session({ id: 'c', status: 'completed' }),
        ],
        { type: 'linked', masterPrompt: 'x', linkedSequence: steps },
      ),
    );
    expect(m.steps.every((s) => s.state === 'completed')).toBe(true);
    expect(m.currentStepNumber).toBeNull();
  });

  it('keeps the saved master prompt verbatim and never fabricates a missing one', () => {
    const long = 'Line one.\n\n' + 'Very long brief. '.repeat(500);
    const withPrompt = buildReportModel(detail([session({ id: 'a' })], { type: 'linked', masterPrompt: long }));
    expect(withPrompt.masterPrompt).toBe(long);
    const without = buildReportModel(detail([session({ id: 'a' })], { type: 'linked', masterPrompt: '   ' }));
    expect(without.masterPrompt).toBeNull();
  });

  it('matches legacy steps with no sessionId by title, and leaves unmatched steps unlinked', () => {
    const m = buildReportModel(
      detail([session({ id: 'a', title: 'Campaign — Kick-off', status: 'completed' })], {
        type: 'linked',
        masterPrompt: 'x',
        linkedSequence: [
          { id: 's1', title: 'Kick-off', order: 1 },
          { id: 's2', title: 'Follow-up', order: 2 },
        ],
      }),
    );
    expect(m.steps[0].session?.id).toBe('a');
    expect(m.steps[1].session).toBeNull();
    expect(m.steps[1].state).toBe('current');
  });

  it('does not expose a master prompt or steps for independent and recurring campaigns', () => {
    for (const type of ['independent', 'recurring'] as const) {
      const m = buildReportModel(
        detail([session({ id: 'a' })], { type, masterPrompt: 'stale', linkedSequence: steps }),
      );
      expect(m.masterPrompt).toBeNull();
      expect(m.steps).toEqual([]);
      expect(m.step1).toBeNull();
    }
  });
});

describe('buildReportModel — timeline', () => {
  it('places session bars inside the overall window and marks now', () => {
    const m = buildReportModel(
      detail([session({ id: 'a', startAt: iso(-10), endAt: iso(0) }), session({ id: 'b', startAt: iso(0), endAt: iso(10) })]),
    );
    expect(m.timeline).not.toBeNull();
    const [a, b] = m.timeline!.bars;
    expect(a.left).toBeCloseTo(0);
    expect(a.width).toBeCloseTo(50);
    expect(b.left).toBeCloseTo(50);
    expect(m.timeline!.nowPercent).toBeCloseTo(50);
  });
});
