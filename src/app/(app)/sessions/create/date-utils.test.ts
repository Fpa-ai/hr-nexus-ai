import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toIso, toLocalInput } from './date-utils';

describe('toIso', () => {
  it('converts a valid datetime-local value to an ISO string', () => {
    const iso = toIso('2026-03-02T09:30');
    expect(iso).toBe(new Date(2026, 2, 2, 9, 30).toISOString());
  });

  it('accepts a full ISO string', () => {
    expect(toIso('2026-03-02T04:00:00.000Z')).toBe('2026-03-02T04:00:00.000Z');
  });

  it.each([null, undefined, '', 'not-a-date', '2026-13-45T99:99'])(
    'returns null (does not throw) for %p',
    (v) => {
      expect(() => toIso(v as string | null | undefined)).not.toThrow();
      expect(toIso(v as string | null | undefined)).toBeNull();
    },
  );
});

describe('toLocalInput', () => {
  it('formats local components as YYYY-MM-DDTHH:mm', () => {
    expect(toLocalInput(new Date(2026, 0, 5, 7, 4))).toBe('2026-01-05T07:04');
  });

  it('handles midnight and the last minute of the year', () => {
    expect(toLocalInput(new Date(2026, 5, 1, 0, 0))).toBe('2026-06-01T00:00');
    expect(toLocalInput(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31T23:59');
  });

  it('returns an empty string for an invalid Date', () => {
    expect(toLocalInput(new Date('nope'))).toBe('');
  });

  it('round-trips through toIso without a zone shift (minute precision)', () => {
    const d = new Date(2026, 3, 10, 13, 45, 30, 500);
    const expected = new Date(2026, 3, 10, 13, 45).toISOString();
    expect(toIso(toLocalInput(d))).toBe(expected);
  });
});

describe('timezone boundaries', () => {
  const original = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = 'Asia/Kolkata'; // UTC+05:30, the case that produced past-dated launches
  });
  afterAll(() => {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });

  it('shows local (IST) time, not UTC, for an instant', () => {
    // 20:00Z is 01:30 the next day in IST; toISOString().slice(0,16) would give 20:00.
    expect(toLocalInput(new Date('2026-03-01T20:00:00Z'))).toBe('2026-03-02T01:30');
  });

  it('a "now" default round-trips to the same instant, so it is never in the past', () => {
    const now = new Date('2026-03-01T20:00:45Z');
    const iso = toIso(toLocalInput(now))!;
    expect(new Date(iso).getTime()).toBeGreaterThan(now.getTime() - 60_000);
    expect(new Date(iso).getTime()).toBeLessThanOrEqual(now.getTime());
  });

  it('interprets a datetime-local value as IST', () => {
    expect(toIso('2026-03-02T01:30')).toBe('2026-03-01T20:00:00.000Z');
  });
});
