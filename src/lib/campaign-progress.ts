import type { CampaignProgress, CampaignSessionProgress, HealthStatus } from '@pulsefeedback/shared';

export interface ProgressView {
  completed: number;
  invited: number;
  /** Bar width and label, 0-100. Comes from the backend; never recomputed here. */
  percentage: number;
  hasDataIssue: boolean;
}

function safeCount(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Display model for the backend rollup. Returns null when the (optional) progress is absent so
 * the UI can omit the block instead of showing a misleading 0%.
 */
export function toProgressView(
  p: Pick<CampaignProgress, 'totalInvited' | 'totalCompleted' | 'percentage' | 'hasDataIssue'> | null | undefined,
): ProgressView | null {
  if (!p) return null;
  return {
    completed: safeCount(p.totalCompleted),
    invited: safeCount(p.totalInvited),
    percentage: Math.min(100, safeCount(p.percentage)),
    hasDataIssue: Boolean(p.hasDataIssue),
  };
}

export function toSessionProgressView(p: CampaignSessionProgress | null | undefined): ProgressView | null {
  if (!p) return null;
  return toProgressView({
    totalInvited: p.invited,
    totalCompleted: p.completed,
    percentage: p.percentage,
    hasDataIssue: p.hasDataIssue,
  });
}

export function progressCountLabel(v: ProgressView): string {
  return v.invited === 0 ? 'No participants invited yet' : `${v.completed} completed / ${v.invited} invited`;
}

/** Same thresholds the backend uses for a session's health (done >= 100, behind < 40). */
export function progressHealth(v: ProgressView): HealthStatus {
  if (v.invited === 0) return 'no_schedule';
  if (v.percentage >= 100) return 'done';
  return v.percentage < 40 ? 'behind' : 'on_track';
}
