/**
 * Launch-window helpers for the "Schedule & launch" modal.
 *
 * The browser only collects and sanity-checks the window; the backend clock decides whether the
 * campaign becomes `scheduled` or `ongoing`, and the status shown always comes from the API.
 * Date and time inputs are read in the viewer's local zone and sent as zoned ISO-8601 (UTC "Z"),
 * which is what the API requires.
 */

export interface LaunchWindowInput {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
}

export interface LaunchWindowResult {
  startMs: number;
  endMs: number;
  errors: { start: string | null; end: string | null };
  valid: boolean;
}

function localMs(date: string, time: string): number {
  return date && time ? new Date(`${date}T${time}`).getTime() : NaN;
}

/** Validates the picked window. `nowMs` is injectable so the rules are testable. */
export function validateLaunchWindow(
  input: LaunchWindowInput,
  nowMs: number = Date.now(),
): LaunchWindowResult {
  const startMs = localMs(input.startDate, input.startTime);
  const endMs = localMs(input.endDate, input.endTime);
  const errors = {
    start: Number.isNaN(startMs) ? 'Select a start date and time.' : null,
    end: Number.isNaN(endMs)
      ? 'Select an end date and time.'
      : endMs <= nowMs
        ? 'End must be in the future.'
        : !Number.isNaN(startMs) && endMs <= startMs
          ? 'End must be after the start.'
          : null,
  };
  return { startMs, endMs, errors, valid: !errors.start && !errors.end };
}

/** Body for POST /api/campaigns/:id/launch. Throws if the window is not valid. */
export function buildLaunchPayload(result: LaunchWindowResult): { startAt: string; endAt: string } {
  if (!result.valid) throw new Error('Launch window is not valid');
  return {
    startAt: new Date(result.startMs).toISOString(),
    endAt: new Date(result.endMs).toISOString(),
  };
}

// ---- card schedule display -------------------------------------------------------------------

export type ScheduleTone = 'upcoming' | 'live' | 'ended' | 'muted';

export interface ScheduleCaption {
  text: string;
  tone: ScheduleTone;
  /** 0–100 share of the window elapsed; only for a running campaign. */
  elapsedPercent: number | null;
}

function span(ms: number): string {
  const mins = Math.max(1, Math.round(ms / 60000));
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'}`;
}

/**
 * Display-only caption for a campaign card, e.g. "Starts in 3 days". The status itself always
 * comes from the API; the viewer's clock is used only to phrase the distance to the dates.
 */
export function describeSchedule(
  status: string,
  startAt: string | null,
  endAt: string | null,
  nowMs: number = Date.now(),
): ScheduleCaption | null {
  const start = startAt ? new Date(startAt).getTime() : NaN;
  const end = endAt ? new Date(endAt).getTime() : NaN;
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  if (status === 'scheduled') {
    return {
      text: start > nowMs ? `Starts in ${span(start - nowMs)}` : 'Starting now',
      tone: 'upcoming',
      elapsedPercent: null,
    };
  }
  if (status === 'ongoing') {
    const pct = Math.min(100, Math.max(0, Math.round(((nowMs - start) / (end - start)) * 100)));
    return {
      text: end > nowMs ? `Ends in ${span(end - nowMs)}` : 'Ending now',
      tone: 'live',
      elapsedPercent: pct,
    };
  }
  if (status === 'completed') {
    return { text: `Ended ${span(Math.max(0, nowMs - end))} ago`, tone: 'ended', elapsedPercent: null };
  }
  if (status === 'draft') return { text: 'Planned · not launched', tone: 'muted', elapsedPercent: null };
  return null;
}

/** Length of the window for display, e.g. "14 days" or "6 hours". null if the dates are unusable. */
export function windowLength(startAt: string | null, endAt: string | null): string | null {
  const s = startAt ? new Date(startAt).getTime() : NaN;
  const e = endAt ? new Date(endAt).getTime() : NaN;
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return null;
  return span(e - s);
}
