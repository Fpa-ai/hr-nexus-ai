'use client';

import { useRef, useState } from 'react';
import type { CampaignDetail } from '@pulsefeedback/shared';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/toast';
import { describeCampaignError } from '@/lib/campaign-errors';
import { buildLaunchPayload, validateLaunchWindow } from '@/lib/campaign-schedule';

const pad = (n: number) => String(n).padStart(2, '0');
const fmtDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtTimeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const INPUT =
  'mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm text-ink transition-colors hover:border-ink-muted/40 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent-soft';

/**
 * "Schedule & launch" modal. Launch semantics are unchanged: the browser only collects and
 * sanity-checks the window, POST /api/campaigns/:id/launch validates it, and the backend clock
 * decides whether the campaign becomes scheduled or ongoing. Mount it only while it is open.
 */
export function LaunchDialog({
  campaign,
  onClose,
  onLaunched,
}: {
  campaign: Pick<CampaignDetail, 'id' | 'title'>;
  onClose: () => void;
  onLaunched: (launched: CampaignDetail) => void | Promise<void>;
}) {
  const [initial] = useState(() => {
    const start = new Date(Date.now() + 60 * 60 * 1000);
    start.setMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 14 * 24 * 60 * 60 * 1000);
    return { start, end };
  });
  const [startDate, setStartDate] = useState(fmtDateInput(initial.start));
  const [startTime, setStartTime] = useState(fmtTimeInput(initial.start));
  const [endDate, setEndDate] = useState(fmtDateInput(initial.end));
  const [endTime, setEndTime] = useState(fmtTimeInput(initial.end));
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const launchingRef = useRef(false);
  const toast = useToast();

  // Client-side sanity check only; the backend re-validates and its clock decides the status.
  const launchWindow = validateLaunchWindow({ startDate, startTime, endDate, endTime });

  async function onLaunch() {
    if (launchingRef.current) return;
    setTouched(true);
    if (!launchWindow.valid) return;
    launchingRef.current = true;
    setBusy(true);
    setError(null);
    let launched: CampaignDetail;
    try {
      launched = await apiFetch<CampaignDetail>(`/api/campaigns/${campaign.id}/launch`, {
        method: 'POST',
        body: JSON.stringify(buildLaunchPayload(launchWindow)),
      });
    } catch (err) {
      // Nothing was launched: no success message, dialog stays open with the dates intact to retry.
      const message = describeCampaignError(err, 'launch');
      setError(message);
      toast.error(message);
      launchingRef.current = false;
      setBusy(false);
      return;
    }
    // The launch itself succeeded. A problem refreshing the screen afterwards must not be
    // reported as a failed launch.
    toast.success(
      launched.status === 'ongoing'
        ? `“${launched.title}” is live.`
        : `“${launched.title}” is scheduled.`,
    );
    try {
      await onLaunched(launched);
    } catch {
      // the caller owns reporting its own refresh problems
    } finally {
      launchingRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-line bg-bg-elevated p-6 shadow-xl sm:p-8">
        <h2 className="font-serif text-2xl text-ink">Schedule &amp; launch</h2>
        <p className="mt-1 text-sm text-ink-muted">Pick when “{campaign.title}” starts and ends.</p>

        {(
          [
            ['Start', startDate, setStartDate, startTime, setStartTime, launchWindow.errors.start],
            ['End', endDate, setEndDate, endTime, setEndTime, launchWindow.errors.end],
          ] as const
        ).map(([label, date, setDate, time, setTime, err]) => (
          <div key={label} className="mt-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-ink-muted">Date</label>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={INPUT} />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-muted">Time</label>
                <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={INPUT} />
              </div>
            </div>
            {touched && err ? <p className="mt-1.5 text-xs text-red-600">{err}</p> : null}
          </div>
        ))}

        {error ? (
          <p role="alert" className="mt-4 text-xs text-red-600">
            {error}
          </p>
        ) : null}

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onLaunch}
            disabled={busy || (touched && !launchWindow.valid)}
          >
            {busy ? 'Launching…' : 'Launch'}
          </button>
        </div>
      </div>
    </div>
  );
}
