import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FeedbackSession, ReportTemplate, SessionType } from '@pulsefeedback/shared';
import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import {
  REPORT_KIND_LABELS,
  fetchReportTemplates,
  initialReportSelection,
  reportTemplateErrorMessage,
  reportTemplateOptions,
  saveReportTemplate,
} from './report-templates';

const OBJECT_ID = /^[0-9a-f]{24}$/;
const id = (n: number) => n.toString(16).padStart(24, '0');

const report = (o: Partial<ReportTemplate> & Pick<ReportTemplate, 'id' | 'kind' | 'name'>) => ({
  orgId: null,
  description: '',
  sessionTypes: ['one_on_one', 'survey'] as SessionType[],
  ...o,
});

const custom = report({ id: id(4), kind: 'custom', name: 'Custom report' });
const scores = report({ id: id(3), kind: 'scores', name: 'Scorecard', sessionTypes: ['survey'] });
const themes = report({ id: id(2), kind: 'themes', name: 'Theme deep-dive' });
const summary = report({ id: id(1), kind: 'summary', name: 'Executive summary' });
const orgB = report({ id: id(9), kind: 'custom', name: 'Org B custom', orgId: 'org-b' });
// Deliberately out of order, as the API sorts by name.
const catalog = [custom, summary, orgB, scores, themes];

/**
 * A fake API following the backend: report templates are the system ones plus the
 * signed-in org's; PATCH /sessions/:id validates reportTemplateId (a Mongo id that this
 * org can use for the session's type, or null to skip) and GET returns what was saved.
 */
function fakeApi(type: SessionType = 'survey', signedInOrg = 'org-a') {
  const session = { id: 's1', type, reportTemplateId: null as string | null };
  const visible = catalog.filter((t) => t.orgId === null || t.orgId === signedInOrg);
  const calls: { path: string; method: string; body?: unknown }[] = [];
  const fetcher = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ path, method: init?.method ?? 'GET', body });
    const url = new URL(path, 'http://api.test');
    if (url.pathname === '/api/report-templates') {
      const t = url.searchParams.get('sessionType') as SessionType;
      return { items: visible.filter((r) => r.sessionTypes.includes(t)) } as T;
    }
    if (url.pathname === '/api/sessions/s1' && init?.method === 'PATCH') {
      const value = body.reportTemplateId;
      if (value !== null) {
        if (typeof value !== 'string' || !OBJECT_ID.test(value)) {
          throw new ApiError('reportTemplateId must be a mongodb id', 400);
        }
        const t = visible.find((r) => r.id === value);
        if (!t) throw new ApiError('Report template not found', 400);
        if (!t.sessionTypes.includes(session.type)) {
          throw new ApiError(`"${t.name}" reports are not available for 1:1 sessions`, 400);
        }
      }
      session.reportTemplateId = value;
      return { ...session } as T;
    }
    if (url.pathname === '/api/sessions/s1') return { ...session } as T;
    throw new ApiError('Not found', 404);
  };
  return { fetcher, session, calls };
}

describe('reportTemplateOptions', () => {
  it('orders the options Summary, Themes, Scores, Custom for surveys', () => {
    expect(reportTemplateOptions(catalog, 'survey').map((t) => REPORT_KIND_LABELS[t.kind])).toEqual(
      ['Summary', 'Themes', 'Scores', 'Custom', 'Custom'],
    );
  });

  it('leaves out survey-only Scores for 1:1 sessions', () => {
    expect(reportTemplateOptions(catalog, 'one_on_one').map((t) => t.kind)).toEqual([
      'summary',
      'themes',
      'custom',
      'custom',
    ]);
  });
});

describe('initialReportSelection', () => {
  const options = reportTemplateOptions(catalog, 'survey');

  it('restores the saved template', () => {
    expect(initialReportSelection(themes.id, options)).toBe(themes.id);
  });

  it('selects nothing for a skipped step instead of picking the first option', () => {
    expect(initialReportSelection(null, options)).toBe('');
    expect(initialReportSelection(undefined, options)).toBe('');
  });

  it('selects nothing when the saved template is no longer offered', () => {
    expect(initialReportSelection(scores.id, reportTemplateOptions(catalog, 'one_on_one'))).toBe(
      '',
    );
  });
});

describe('fetchReportTemplates', () => {
  it('loads the options for the session type, ordered for display', async () => {
    const api = fakeApi('survey');
    const options = await fetchReportTemplates('survey', api.fetcher);
    expect(api.calls[0].path).toBe('/api/report-templates?sessionType=survey');
    expect(options.map((t) => t.id)).toEqual([summary.id, themes.id, scores.id, custom.id]);
    expect(options.map((t) => t.id)).not.toContain(orgB.id);
  });
});

describe('saving the S5 selection', () => {
  it('saves the actual template id on the session, and it is restored on reopen', async () => {
    const api = fakeApi('survey');
    await saveReportTemplate('s1', summary.id, api.fetcher);
    expect(api.calls.at(-1)).toEqual({
      path: '/api/sessions/s1',
      method: 'PATCH',
      body: { reportTemplateId: summary.id },
    });
    const reopened = await api.fetcher<FeedbackSession>('/api/sessions/s1');
    const options = await fetchReportTemplates('survey', api.fetcher);
    expect(initialReportSelection(reopened.reportTemplateId, options)).toBe(summary.id);
  });

  it('updates the selection', async () => {
    const api = fakeApi('survey');
    await saveReportTemplate('s1', summary.id, api.fetcher);
    const saved = await saveReportTemplate('s1', custom.id, api.fetcher);
    expect(saved.reportTemplateId).toBe(custom.id);
  });

  it('skipping saves null', async () => {
    const api = fakeApi('survey');
    await saveReportTemplate('s1', themes.id, api.fetcher);
    const skipped = await saveReportTemplate('s1', null, api.fetcher);
    expect(skipped.reportTemplateId).toBeNull();
    expect(api.calls.at(-1)?.body).toEqual({ reportTemplateId: null });
  });

  it.each([
    ['a value that is not an id', 'summary'],
    ['an unknown template', id(77)],
    ["another organisation's template", orgB.id],
  ])('rejects %s and keeps the saved selection', async (_label, value) => {
    const api = fakeApi('survey');
    await saveReportTemplate('s1', summary.id, api.fetcher);
    await expect(saveReportTemplate('s1', value, api.fetcher)).rejects.toMatchObject({
      status: 400,
    });
    expect(api.session.reportTemplateId).toBe(summary.id);
  });

  it('rejects Scores for a 1:1 session', async () => {
    const api = fakeApi('one_on_one');
    await expect(saveReportTemplate('s1', scores.id, api.fetcher)).rejects.toThrow(
      '"Scorecard" reports are not available for 1:1 sessions',
    );
  });
});

describe('reportTemplateErrorMessage', () => {
  it('explains failed loads and saves', () => {
    expect(reportTemplateErrorMessage(new ApiError('Report template not found', 400), 'save')).toBe(
      'Could not save the report template. Report template not found',
    );
    expect(reportTemplateErrorMessage(new ApiError('Forbidden', 403), 'load')).toBe(
      'You do not have permission to view report templates.',
    );
    expect(reportTemplateErrorMessage(null, 'load')).toBe('Could not load report templates.');
  });
});

describe('S5 wiring', () => {
  const page = readFileSync(
    join(__dirname, '../app/(app)/sessions/create/[id]/[step]/page.tsx'),
    'utf8',
  );
  const step = page.slice(
    page.indexOf('function ReportsStep('),
    page.indexOf('function ScheduleStep('),
  );

  it('restores the saved selection and never auto-picks the first template', () => {
    expect(step).toContain('setSelected(initialReportSelection(savedId, options))');
    expect(step).not.toContain('data.items[0]');
  });

  it('saves on selection, and Skip clears the template', () => {
    expect(step).toContain('await onSelect(id)');
    expect(page).toContain('setSession(await saveReportTemplate(sessionId, reportTemplateId))');
    expect(page).toContain('onSkip={() => continueNext({ reportTemplateId: null })}');
    expect(page).toContain('onContinue={(reportTemplateId) => continueNext({ reportTemplateId })}');
  });

  it('shows loading, retry, saving and readable report type labels', () => {
    expect(step).toContain('Loading report templates…');
    expect(step).toContain('Try again');
    expect(step).toContain('Saving selection…');
    expect(step).toContain('REPORT_KIND_LABELS[t.kind]');
    // A failed save puts the previous selection back.
    expect(step).toContain('setSelected(previous)');
  });
});
