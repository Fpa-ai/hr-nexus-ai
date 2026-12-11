'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  pushToast,
  removeToast,
  TOAST_DURATION_MS,
  type ToastItem,
  type ToastKind,
} from '@/lib/toast-state';

interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}

const TONE: Record<ToastKind, { box: string; icon: string; glyph: string }> = {
  success: { box: 'border-emerald-600/25 bg-emerald-50 text-emerald-900', icon: 'bg-emerald-600', glyph: '✓' },
  error: { box: 'border-red-600/25 bg-red-50 text-red-900', icon: 'bg-red-600', glyph: '!' },
  info: { box: 'border-line bg-bg-elevated text-ink', icon: 'bg-accent', glyph: 'i' },
};

/** App-wide toast host. Dependency-free; errors are announced assertively, the rest politely. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  // The ref is the source of truth so rapid pushes (a double-click) never read a stale list.
  const listRef = useRef<ToastItem[]>([]);

  const commit = useCallback((next: ToastItem[]) => {
    listRef.current = next;
    // Timers of toasts that were trimmed off the stack must not linger.
    timers.current.forEach((timer, id) => {
      if (!next.some((t) => t.id === id)) {
        clearTimeout(timer);
        timers.current.delete(id);
      }
    });
    setToasts(next);
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      const timer = timers.current.get(id);
      if (timer) clearTimeout(timer);
      timers.current.delete(id);
      commit(removeToast(listRef.current, id));
    },
    [commit],
  );

  const add = useCallback(
    (kind: ToastKind, message: string) => {
      const text = message.trim();
      if (!text) return;
      const result = pushToast(listRef.current, { kind, message: text }, nextId.current);
      if (result.id === nextId.current) nextId.current += 1;
      commit(result.list);
      // (Re)start the timer so an identical, still-visible toast stays for a full duration.
      const prior = timers.current.get(result.id);
      if (prior) clearTimeout(prior);
      timers.current.set(
        result.id,
        setTimeout(() => dismiss(result.id), TOAST_DURATION_MS[kind]),
      );
    },
    [commit, dismiss],
  );

  useEffect(() => {
    const live = timers.current;
    return () => {
      live.forEach((t) => clearTimeout(t));
      live.clear();
    };
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      success: (m) => add('success', m),
      error: (m) => add('error', m),
      info: (m) => add('info', m),
      dismiss,
    }),
    [add, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* Above modal dialogs (z-50) so a failed launch is visible while the dialog is open. */}
      <div
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-60 flex flex-col items-end gap-2 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-96"
      >
        {toasts.map((t) => {
          const tone = TONE[t.kind];
          return (
            <div
              key={t.id}
              role={t.kind === 'error' ? 'alert' : 'status'}
              className={`pointer-events-auto flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-[0_18px_40px_-18px_rgba(28,27,25,0.45)] ${tone.box}`}
            >
              <span
                aria-hidden="true"
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${tone.icon}`}
              >
                {tone.glyph}
              </span>
              <p className="min-w-0 flex-1 leading-snug">{t.message}</p>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(t.id)}
                className="-mr-1 shrink-0 rounded-md px-1.5 text-base leading-none opacity-60 transition-opacity hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
