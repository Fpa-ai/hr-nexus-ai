'use client';

/** Presentational building blocks shared by every settings panel. */

import { useEffect } from 'react';

/**
 * Tells the Settings page whether this panel holds unsaved edits, so it can warn
 * before the user switches section. Reports "clean" again when the panel unmounts.
 */
export function useReportDirty(dirty: boolean, onDirtyChange?: (dirty: boolean) => void) {
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
}

export type SettingsIconName =
  | 'company'
  | 'branding'
  | 'users'
  | 'roles'
  | 'subscription'
  | 'guardrails'
  | 'data'
  | 'support';

const ICON_PATHS: Record<SettingsIconName, React.ReactNode> = {
  company: <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" />,
  branding: <path d="M12 3s6 6.2 6 10.5a6 6 0 0 1-12 0C6 9.2 12 3 12 3z" />,
  users: (
    <>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  roles: <path d="M12 3l8 4v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V7l8-4z" />,
  subscription: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </>
  ),
  guardrails: (
    <>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  data: (
    <>
      <ellipse cx="12" cy="5" rx="8" ry="3" />
      <path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
    </>
  ),
  support: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17h.01" />
    </>
  ),
};

export function SettingsIcon({ name, size = 16 }: { name: SettingsIconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {ICON_PATHS[name]}
    </svg>
  );
}

export function PanelHeader({
  icon,
  title,
  description,
  badge,
  actions,
}: {
  icon: SettingsIconName;
  title: string;
  description: React.ReactNode;
  badge?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent text-white shadow-sm">
          <SettingsIcon name={icon} size={22} />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="break-words font-serif text-3xl tracking-tight text-ink">{title}</h2>
            {badge ? (
              <span className="rounded-full border border-line bg-white px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                {badge}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 max-w-2xl text-sm leading-relaxed text-ink-muted">{description}</p>
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/**
 * White surface for one group of settings.
 * `rows` lays children out as divided SettingRow/ToggleRow lines; `flush` removes
 * the padding for edge-to-edge content such as tables.
 */
export function SettingsCard({
  title,
  description,
  aside,
  footer,
  rows = false,
  flush = false,
  children,
}: {
  title?: string;
  description?: string;
  /** Shown on the right of the card heading. */
  aside?: React.ReactNode;
  footer?: React.ReactNode;
  rows?: boolean;
  flush?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
      {title ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h3 className="text-base font-semibold text-ink">{title}</h3>
            {description ? <p className="mt-0.5 text-sm text-ink-muted">{description}</p> : null}
          </div>
          {aside}
        </div>
      ) : null}
      <div className={rows ? 'divide-y divide-line' : flush ? '' : 'p-5 sm:p-6'}>{children}</div>
      {footer ? (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-bg px-5 py-3.5 sm:px-6">
          {footer}
        </div>
      ) : null}
    </section>
  );
}

export const inputClass =
  'w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-sm text-ink outline-none transition focus:border-accent focus:bg-white focus:ring-2 focus:ring-accent-soft';

/**
 * One setting: label (and hint) on the left, control or value on the right.
 * Use `as="div"` for read-only values so the row is not announced as a form label.
 */
export function SettingRow({
  label,
  hint,
  as: Tag = 'label',
  children,
}: {
  label: string;
  hint?: string;
  as?: 'label' | 'div';
  children: React.ReactNode;
}) {
  return (
    <Tag className="grid gap-2 px-5 py-4 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] sm:items-start sm:gap-6 sm:px-6">
      <div className="sm:pt-2">
        <div className="text-sm font-medium text-ink">{label}</div>
        {hint ? <div className="mt-0.5 text-xs text-ink-muted">{hint}</div> : null}
      </div>
      <div className="min-w-0 break-words text-sm text-ink sm:py-2">{children}</div>
    </Tag>
  );
}

export function Alert({
  tone,
  children,
}: {
  tone: 'error' | 'success';
  children: React.ReactNode;
}) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm text-ink ${
        tone === 'error' ? 'border-[#f0c2a8] bg-warn-soft' : 'border-[#b7cdff] bg-accent-soft'
      }`}
    >
      <svg
        className={`mt-0.5 shrink-0 ${tone === 'error' ? 'text-red-700' : 'text-accent'}`}
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {tone === 'error' ? (
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 8v5M12 16.5h.01" />
          </>
        ) : (
          <>
            <circle cx="12" cy="12" r="9" />
            <path d="M8.5 12.5l2.5 2.5 4.5-5" />
          </>
        )}
      </svg>
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

/** A checkbox presented as a switch, laid out as a settings row. */
export function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-6 px-5 py-4 sm:px-6">
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-xs text-ink-muted">{description}</span>
        ) : null}
      </span>
      <input
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        aria-hidden
        className="relative h-6 w-11 shrink-0 rounded-full bg-line transition after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:bg-accent peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2"
      />
    </label>
  );
}

/** Round badge with a person's or company's initials. */
export function Initials({ name, className = '' }: { name: string; className?: string }) {
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center bg-accent-soft font-semibold text-accent ${className}`}
    >
      {letters || '?'}
    </span>
  );
}

export function PanelSkeleton() {
  return (
    <div className="space-y-5" aria-hidden>
      <div className="flex items-center gap-4">
        <div className="h-12 w-12 animate-pulse rounded-2xl bg-info-soft" />
        <div className="space-y-2">
          <div className="h-6 w-48 animate-pulse rounded bg-info-soft" />
          <div className="h-4 w-72 max-w-full animate-pulse rounded bg-info-soft" />
        </div>
      </div>
      <div className="h-64 animate-pulse rounded-2xl border border-line bg-white" />
    </div>
  );
}
