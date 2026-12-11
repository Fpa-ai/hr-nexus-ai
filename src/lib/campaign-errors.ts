import { ApiError } from '@/lib/api';

export type CampaignAction = 'create' | 'launch' | 'load';

const FALLBACK: Record<CampaignAction, string> = {
  create: "We couldn't create the program. Please try again.",
  launch: "We couldn't launch the program. Please try again.",
  load: 'Something went wrong on our end. Please try again in a moment.',
};

/**
 * Turns anything thrown by a campaign request into one safe, readable sentence for a toast.
 * Server messages for client errors (400/404/409/422) are shown as written — they are
 * user-facing validation text such as "End date/time must be in the future". Server errors and
 * unknown exceptions never leak internals.
 */
export function describeCampaignError(err: unknown, action: CampaignAction): string {
  if (err instanceof ApiError) {
    if (err.status === 0) {
      // The request may or may not have reached the server, so do not invite a blind retry.
      if (action === 'create') {
        return "We couldn't confirm the program was created. Check the board before trying again.";
      }
      if (action === 'launch') {
        return "We couldn't confirm the launch. Refresh the program to check its status.";
      }
      return 'Could not reach the server. Check your connection and try again.';
    }
    if (err.status === 403) {
      return action === 'load'
        ? "You don't have permission to view programs."
        : "You don't have permission to do that. Ask an administrator for access.";
    }
    if (err.status >= 500) return FALLBACK[action];
    const message = err.message.trim();
    if (message) return message;
    return FALLBACK[action];
  }
  // AuthRequiredError and other Errors carry deliberate, user-facing text.
  if (err instanceof Error && err.name === 'AuthRequiredError' && err.message.trim()) {
    return err.message;
  }
  return FALLBACK[action];
}
