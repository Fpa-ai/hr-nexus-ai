'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import Link from 'next/link';
import { useHasPermission } from '@/lib/use-permissions';

/**
 * Permission-gated session actions. They render nothing (not a disabled control) when the
 * viewer lacks the permission, so read-only roles such as Analyst don't see dead buttons.
 * The API still enforces `sessions:write` / `sessions:launch` regardless.
 */

/** Link into the session wizard to edit a session. Hidden without `sessions:write`. */
export function EditSessionLink({
  canEdit,
  href,
  className,
  children,
}: {
  canEdit: boolean;
  href: string;
  className?: string;
  children: ReactNode;
}) {
  if (!canEdit) return null;
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

/** Launch button. Hidden without `sessions:launch`. */
export function LaunchSessionButton({
  canLaunch,
  children,
  ...props
}: { canLaunch: boolean; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  if (!canLaunch) return null;
  return (
    <button type="button" {...props}>
      {children}
    </button>
  );
}

/** Convenience hook: what the signed-in user may do with sessions. */
export function useSessionActionPermissions() {
  return {
    canEdit: useHasPermission('sessions:write'),
    canLaunch: useHasPermission('sessions:launch'),
  };
}
