import { describe, expect, it } from 'vitest';
import { buildLaunchPayload, validateLaunchWindow } from './campaign-schedule';

const NOW = new Date('2026-11-15T12:00:00').getTime(); // local time, like the inputs
const ok = { startDate: '2026-11-16', startTime: '09:00', endDate: '2026-11-30', endTime: '09:00' };

describe('validateLaunchWindow', () => {
  it('accepts a future start (backend will mark it scheduled)', () => {
    expect(validateLaunchWindow(ok, NOW).valid).toBe(true);
  });

  it('accepts a start in the past as long as the end is still ahead (backend → ongoing)', () => {
    const r = validateLaunchWindow({ ...ok, startDate: '2026-11-14', startTime: '09:00' }, NOW);
    expect(r.valid).toBe(true);
    expect(r.errors).toEqual({ start: null, end: null });
  });

  it('rejects an end that is not after the start', () => {
    const same = validateLaunchWindow({ ...ok, endDate: '2026-11-16', endTime: '09:00' }, NOW);
    expect(same.valid).toBe(false);
    expect(same.errors.end).toBe('End must be after the start.');
    const before = validateLaunchWindow({ ...ok, endDate: '2026-11-16', endTime: '08:00' }, NOW);
    expect(before.errors.end).toBe('End must be after the start.');
  });

  it('rejects an end that has already passed', () => {
    const r = validateLaunchWindow(
      { startDate: '2026-11-10', startTime: '09:00', endDate: '2026-11-12', endTime: '09:00' },
      NOW,
    );
    expect(r.errors.end).toBe('End must be in the future.');
  });

  it('reports missing parts instead of sending a malformed date', () => {
    const r = validateLaunchWindow({ ...ok, startTime: '', endDate: '' }, NOW);
    expect(r.errors.start).toBe('Select a start date and time.');
    expect(r.errors.end).toBe('Select an end date and time.');
    expect(r.valid).toBe(false);
  });
});

describe('buildLaunchPayload', () => {
  it('sends zoned ISO-8601 (UTC) strings that round-trip to the picked local instants', () => {
    const r = validateLaunchWindow(ok, NOW);
    const body = buildLaunchPayload(r);
    expect(body.startAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(new Date(body.startAt).getTime()).toBe(new Date('2026-11-16T09:00').getTime());
    expect(new Date(body.endAt).getTime()).toBe(new Date('2026-11-30T09:00').getTime());
  });

  it('refuses to build a payload from an invalid window', () => {
    expect(() => buildLaunchPayload(validateLaunchWindow({ ...ok, endDate: '' }, NOW))).toThrow();
  });
});

import { describeSchedule } from './campaign-schedule';

describe('describeSchedule', () => {
  const now = new Date('2026-11-15T12:00:00Z').getTime();
  const at = (h: number) => new Date(now + h * 3600_000).toISOString();

  it('scheduled → distance to start', () => {
    expect(describeSchedule('scheduled', at(72), at(200), now)).toMatchObject({ text: 'Starts in 3 days', tone: 'upcoming' });
    expect(describeSchedule('scheduled', at(5), at(200), now)?.text).toBe('Starts in 5 hours');
    expect(describeSchedule('scheduled', at(-1), at(200), now)?.text).toBe('Starting now');
  });
  it('ongoing → time left plus elapsed share', () => {
    const c = describeSchedule('ongoing', at(-24), at(24), now);
    expect(c).toMatchObject({ text: 'Ends in 1 day', tone: 'live', elapsedPercent: 50 });
  });
  it('completed → time since end', () => {
    expect(describeSchedule('completed', at(-100), at(-48), now)).toMatchObject({ text: 'Ended 2 days ago', tone: 'ended' });
  });
  it('draft is labelled as planned; archived and missing dates give nothing', () => {
    expect(describeSchedule('draft', at(1), at(5), now)?.tone).toBe('muted');
    expect(describeSchedule('archived', at(1), at(5), now)).toBeNull();
    expect(describeSchedule('scheduled', null, at(5), now)).toBeNull();
  });
});

import { windowLength } from './campaign-schedule';

describe('windowLength', () => {
  it('formats the span between start and end', () => {
    expect(windowLength('2026-11-16T09:00:00Z', '2026-11-30T09:00:00Z')).toBe('14 days');
    expect(windowLength('2026-11-16T09:00:00Z', '2026-11-16T15:00:00Z')).toBe('6 hours');
    expect(windowLength('2026-11-16T09:00:00Z', '2026-11-16T09:00:00Z')).toBeNull();
    expect(windowLength(null, '2026-11-16T09:00:00Z')).toBeNull();
  });
});
