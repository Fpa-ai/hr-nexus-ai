import { describe, expect, it, vi } from 'vitest';
import type { SessionReport } from '@pulsefeedback/shared';
import { ApiError } from './api';
import {
  fetchSessionReport,
  generateSessionReport,
  reportActionFor,
  reportErrorMessage,
} from './session-reports';

const REPORT = { id: 'r1', sessionId: 's1', version: 1 } as SessionReport;

describe('reportActionFor — who sees the action, and on which sessions', () => {
  const survey = { type: 'survey', status: 'completed' } as const;
  const admin = { canWriteSessions: true, canReadReports: true };
  const analyst = { canWriteSessions: false, canReadReports: true };
  const none = { canWriteSessions: false, canReadReports: false };

  it('offers Generate report on a completed survey to someone who can write sessions and read reports', () => {
    expect(reportActionFor(survey, admin)).toBe('generate');
  });

  it('offers only viewing to a reports-only reader (analyst), and nothing without reports:read', () => {
    expect(reportActionFor(survey, analyst)).toBe('view');
    expect(reportActionFor(survey, none)).toBeNull();
    expect(reportActionFor(survey, { canWriteSessions: true, canReadReports: false })).toBeNull();
  });

  it.each(['draft', 'scheduled', 'ongoing', 'archived'] as const)(
    'offers nothing on a %s survey',
    (status) => expect(reportActionFor({ type: 'survey', status }, admin)).toBeNull(),
  );

  it('offers nothing on a 1:1, even when completed', () => {
    expect(reportActionFor({ type: 'one_on_one', status: 'completed' }, admin)).toBeNull();
  });
});

describe('API calls', () => {
  it('generateSessionReport POSTs to the session with an empty body by default', async () => {
    const fetcher = vi.fn().mockResolvedValue(REPORT);
    const out = await generateSessionReport('s1', undefined, fetcher as never);
    expect(out).toBe(REPORT);
    expect(fetcher).toHaveBeenCalledWith('/api/sessions/s1/generate-report', {
      method: 'POST',
      body: '{}',
    });
  });

  it('sends reportTemplateId only when overriding', async () => {
    const fetcher = vi.fn().mockResolvedValue(REPORT);
    await generateSessionReport('s1', 'tpl9', fetcher as never);
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ reportTemplateId: 'tpl9' });
  });

  it('fetchSessionReport returns the stored report, or null on 404 (nothing generated yet)', async () => {
    const stored = vi.fn().mockResolvedValue(REPORT);
    expect(await fetchSessionReport('s1', stored as never)).toBe(REPORT);
    expect(stored).toHaveBeenCalledWith('/api/sessions/s1/report');

    const missing = vi.fn().mockRejectedValue(new ApiError('No report', 404));
    expect(await fetchSessionReport('s1', missing as never)).toBeNull();
  });

  it('fetchSessionReport surfaces other failures', async () => {
    const boom = vi.fn().mockRejectedValue(new ApiError('Server error', 500));
    await expect(fetchSessionReport('s1', boom as never)).rejects.toThrow('Server error');
  });
});

describe('reportErrorMessage', () => {
  it('shows the API message for rejections like "no submitted responses"', () => {
    expect(
      reportErrorMessage(new ApiError('This survey has no submitted responses to report on', 400), 'generate'),
    ).toBe('This survey has no submitted responses to report on');
  });

  it('explains a 403 and falls back for unknown errors', () => {
    expect(reportErrorMessage(new ApiError('Forbidden', 403), 'generate')).toMatch(/permission to generate/);
    expect(reportErrorMessage(new ApiError('Forbidden', 403), 'load')).toMatch(/permission to view/);
    expect(reportErrorMessage('weird', 'generate')).toBe('Could not generate the report.');
  });
});
