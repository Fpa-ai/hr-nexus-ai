export type ToastKind = 'success' | 'error' | 'info';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

/** Newest toasts win; older ones are dropped so a burst of failures can never cover the page. */
export const MAX_TOASTS = 4;

/** How long a toast stays before dismissing itself. Errors linger so they can be read. */
export const TOAST_DURATION_MS: Record<ToastKind, number> = {
  success: 4000,
  info: 5000,
  error: 8000,
};

/**
 * Adds a toast. Pushing the same kind + message while it is still visible does not stack a
 * duplicate: the existing toast is kept (the provider restarts its timer), so a double-click on a
 * failing action shows one message, not two.
 */
export function pushToast(
  list: ToastItem[],
  toast: Omit<ToastItem, 'id'>,
  id: number,
): { list: ToastItem[]; id: number } {
  const existing = list.find((t) => t.kind === toast.kind && t.message === toast.message);
  if (existing) return { list, id: existing.id };
  const next = [...list, { ...toast, id }];
  return { list: next.slice(-MAX_TOASTS), id };
}

export function removeToast(list: ToastItem[], id: number): ToastItem[] {
  return list.filter((t) => t.id !== id);
}
