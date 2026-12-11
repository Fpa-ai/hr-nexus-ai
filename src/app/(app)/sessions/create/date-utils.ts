/**
 * Date helpers for the session wizard's `datetime-local` inputs.
 *
 * A `datetime-local` value ("YYYY-MM-DDTHH:mm") carries no zone and is interpreted in the
 * viewer's local time. Building it from `toISOString()` yields UTC and shifts the value by the
 * zone offset, which pushed "scheduled" launches into the past for UTC+ users.
 */

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** Format a Date as local "YYYY-MM-DDTHH:mm" for a datetime-local input; '' for an invalid Date. */
export function toLocalInput(date: Date): string {
  if (Number.isNaN(date.getTime())) return '';
  return (
    `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/** Parse an input value to an ISO string. Returns null (never throws) for empty/invalid input. */
export function toIso(v: string | null | undefined): string | null {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}
