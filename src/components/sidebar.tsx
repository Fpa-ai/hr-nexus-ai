'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Initials } from '@/components/settings/ui';
import { signOut, type CurrentUser } from '@/lib/api';
import { displayOwner } from '@/lib/roles-api';
import { useCurrentUser } from '@/lib/use-permissions';

const NAV: { href: string; label: string; icon: React.ReactNode }[] = [
  {
    href: '/',
    label: 'Today',
    icon: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9z" />,
  },
  {
    href: '/sessions',
    label: 'Sessions',
    icon: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />,
  },
  {
    href: '/programs',
    label: 'Programs',
    icon: (
      <>
        <path d="M3 10v4h3l8 4V6l-8 4H3z" />
        <path d="M18 9a4 4 0 0 1 0 6" />
      </>
    ),
  },
  {
    href: '/contacts',
    label: 'Contacts',
    icon: (
      <>
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </>
    ),
  },
  {
    href: '/templates',
    label: 'Templates',
    icon: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M3 9h18M9 9v12" />
      </>
    ),
  },
  {
    href: '/knowledge',
    label: 'Knowledge Base',
    icon: (
      <>
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </>
    ),
  },
  {
    href: '/settings',
    label: 'Settings',
    icon: (
      <>
        <path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h10M18 18h2" />
        <circle cx="16" cy="6" r="2" />
        <circle cx="8" cy="12" r="2" />
        <circle cx="16" cy="18" r="2" />
      </>
    ),
  },
];

export function Sidebar() {
  const pathname = usePathname();
  const user = useCurrentUser();

  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col self-start bg-navy px-3 py-5 text-white shadow-[12px_0_40px_-24px_rgba(15,23,42,0.55)]">
      <div className="px-2 pb-6">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden
            className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#2f6bff,#22d3ee)] shadow-[0_8px_18px_-10px_rgba(47,107,255,0.9)]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M4 19V9M10 19V5M16 19v-7M22 19V11" stroke="white" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </span>
          <div>
            <p className="font-serif text-lg font-bold tracking-tight text-white">HR Nexus AI</p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/45">
              Listen · Learn · Act
            </p>
          </div>
        </div>
      </div>

      <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="rounded-full bg-white/5 p-1.5 backdrop-blur-sm">
          <div className="flex flex-col gap-1">
            {NAV.map((item) => {
              const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-2.5 rounded-full px-3 py-2.5 text-sm font-semibold transition ${
                    active
                      ? 'bg-white text-navy shadow-[0_8px_20px_-12px_rgba(255,255,255,0.55)]'
                      : 'text-white/70 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition ${
                      active
                        ? 'bg-[linear-gradient(135deg,#2f6bff,#22d3ee)] text-white'
                        : 'bg-white/8 text-white/70'
                    }`}
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      {item.icon}
                    </svg>
                  </span>
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>
      </nav>

      <div className="mt-auto shrink-0 pt-4" data-testid="account">
        <AccountCard user={user} />
      </div>
    </aside>
  );
}

/** Signed-in identity card pinned to the bottom of the sidebar, with one-click sign out / sign in. */
function AccountCard({ user }: { user: CurrentUser | null }) {
  if (!user) {
    return (
      <div className="rounded-3xl border border-white/10 bg-white/8 p-3 backdrop-blur-md">
        <div className="flex items-center gap-2.5" aria-busy="true">
          <span className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-white/15" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <span className="block h-3 w-24 animate-pulse rounded bg-white/15" />
            <span className="block h-2.5 w-32 animate-pulse rounded bg-white/10" />
          </div>
        </div>
        <Link
          href="/login"
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[linear-gradient(135deg,#2f6bff,#22d3ee)] px-3 py-2 text-xs font-semibold text-white transition hover:brightness-110"
        >
          <AccountIcon>
            <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
            <path d="M10 17l5-5-5-5M15 12H3" />
          </AccountIcon>
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="rounded-3xl border border-white/10 bg-white/8 p-3 backdrop-blur-md">
      <p className="px-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/45">
        Signed in as
      </p>
      <div className="mt-2 flex items-center gap-2.5">
        <span className="relative shrink-0">
          <Initials name={user.name} className="h-10 w-10 rounded-full text-sm" />
          <span
            aria-hidden
            className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-navy bg-success"
          />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white" title={user.name}>
            {user.name}
          </p>
          <p className="truncate text-[11px] text-white/50" title={user.email}>
            {user.email}
          </p>
        </div>
      </div>
      <p className="mt-2.5">
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-cyan">
          {displayOwner(user.roleName ?? 'No role')}
        </span>
      </p>
      <button
        type="button"
        onClick={() => signOut()}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-white/12 bg-white/5 px-3 py-2 text-xs font-semibold text-white/85 transition hover:border-red-300/40 hover:bg-red-500/15 hover:text-red-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <AccountIcon>
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <path d="M16 17l5-5-5-5M21 12H9" />
        </AccountIcon>
        Sign out
      </button>
    </div>
  );
}

function AccountIcon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}
