import { describe, expect, it } from 'vitest';
import { progressCountLabel, progressHealth, toProgressView, toSessionProgressView } from './campaign-progress';

describe('toProgressView', () => {
  it('passes the backend aggregate through unchanged', () => {
    const v = toProgressView({ totalInvited: 300, totalCompleted: 150, percentage: 50, hasDataIssue: false });
    expect(v).toEqual({ invited: 300, completed: 150, percentage: 50, hasDataIssue: false });
    expect(progressCountLabel(v!)).toBe('150 completed / 300 invited');
  });

  it('missing optional progress yields null, not a fake 0%', () => {
    expect(toProgressView(undefined)).toBeNull();
    expect(toProgressView(null)).toBeNull();
    expect(toSessionProgressView(undefined)).toBeNull();
  });

  it('zero progress and zero invited render safely', () => {
    const zero = toProgressView({ totalInvited: 40, totalCompleted: 0, percentage: 0, hasDataIssue: false })!;
    expect(zero.percentage).toBe(0);
    expect(progressCountLabel(zero)).toBe('0 completed / 40 invited');
    const none = toProgressView({ totalInvited: 0, totalCompleted: 0, percentage: 0, hasDataIssue: false })!;
    expect(progressCountLabel(none)).toBe('No participants invited yet');
  });

  it('sanitises malformed numbers and clamps the bar to 100', () => {
    const v = toProgressView({
      totalInvited: Number.NaN,
      totalCompleted: -3,
      percentage: 140,
      hasDataIssue: true,
    })!;
    expect(v).toEqual({ invited: 0, completed: 0, percentage: 100, hasDataIssue: true });
  });

  it('maps per-session progress', () => {
    const v = toSessionProgressView({ sessionId: 's', invited: 150, completed: 45, percentage: 30, hasDataIssue: false });
    expect(v).toMatchObject({ invited: 150, completed: 45, percentage: 30 });
  });
});

describe('progressHealth', () => {
  const v = (invited: number, percentage: number) => ({ invited, completed: 0, percentage, hasDataIssue: false });
  it('uses the session thresholds', () => {
    expect(progressHealth(v(0, 0))).toBe('no_schedule');
    expect(progressHealth(v(10, 39))).toBe('behind');
    expect(progressHealth(v(10, 40))).toBe('on_track');
    expect(progressHealth(v(10, 100))).toBe('done');
  });
});
