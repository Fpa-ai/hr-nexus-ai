'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';

// Older browser data lists these zones under their previous names.
const RENAMED: Record<string, string> = {
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
};

type Zone = { id: string; offset: string; haystack: string };

function offsetFor(id: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: id,
      timeZoneName: 'shortOffset',
    }).formatToParts(new Date());
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
  } catch {
    return '';
  }
}

/** Every IANA timezone the browser knows, plus `current` so a saved value is never dropped. */
function buildZones(current: string): Zone[] {
  const supported =
    typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  const ids = new Set(['UTC', ...supported.map((id) => RENAMED[id] ?? id)]);
  if (current) ids.add(current);
  return [...ids].sort().map((id) => {
    const offset = offsetFor(id);
    return { id, offset, haystack: `${id} ${offset}`.toLowerCase().replace(/_/g, ' ') };
  });
}

/**
 * Searchable timezone dropdown. The value is always an IANA identifier picked from
 * the list (e.g. "Asia/Kolkata") — text typed into the box only filters the options.
 */
export function TimezoneSelect({
  id,
  value,
  onChange,
  invalid = false,
  describedBy,
}: {
  id?: string;
  value: string;
  onChange: (timezone: string) => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const zones = useMemo(() => buildZones(value), [value]);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/_/g, ' ');
    return q ? zones.filter((z) => z.haystack.includes(q)) : zones;
  }, [zones, query]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (rootRef.current?.contains(e.target as Node)) return;
      setOpen(false);
      setQuery('');
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, listId]);

  function close() {
    setOpen(false);
    setQuery('');
  }

  function openList() {
    setActive(Math.max(0, zones.findIndex((z) => z.id === value)));
    setOpen(true);
  }

  function choose(zone: Zone) {
    onChange(zone.id);
    close();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return openList();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => Math.min(Math.max(i + step, 0), matches.length - 1));
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      if (matches[active]) choose(matches[active]);
    } else if (e.key === 'Escape' && open) {
      // Close only the list; without this the surrounding modal would close too.
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      close();
    }
  }

  return (
    <div ref={rootRef} className="relative mt-1">
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && matches[active] ? `${listId}-${active}` : undefined}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        autoComplete="off"
        className={`w-full rounded-xl border bg-bg px-3 py-2 pr-9 text-sm text-ink outline-none focus:border-accent ${
          invalid ? 'border-red-700' : 'border-line'
        }`}
        placeholder={value || 'Search timezones…'}
        value={open ? query : value}
        onFocus={openList}
        onClick={() => (open ? undefined : openList())}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      <svg
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted"
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden
      >
        <path d="M6 9l6 6 6-6" />
      </svg>

      {open ? (
        <ul
          id={listId}
          role="listbox"
          // Opens upward: the field sits at the bottom of the contact form.
          className="absolute bottom-full z-10 mb-1 max-h-52 w-full overflow-auto rounded-xl border border-line bg-bg-elevated py-1 shadow-lg"
        >
          {matches.length === 0 ? (
            <li className="px-3 py-2 text-sm text-ink-muted">No matching timezone</li>
          ) : (
            matches.map((zone, i) => (
              <li
                key={zone.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={zone.id === value}
                className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-1.5 text-sm ${
                  i === active ? 'bg-accent-soft text-ink' : 'text-ink'
                } ${zone.id === value ? 'font-medium' : ''}`}
                // mousedown (not click) so the choice lands before the input loses focus
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(zone);
                }}
                onMouseEnter={() => setActive(i)}
              >
                <span>{zone.id}</span>
                <span className="shrink-0 text-xs text-ink-muted">{zone.offset}</span>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
