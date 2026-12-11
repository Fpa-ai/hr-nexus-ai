import type { Contact, ContactGroup } from '@pulsefeedback/shared';
import { ApiError, apiFetch } from './api';

/** Matches the backend's limit on group names. */
export const GROUP_NAME_MAX_LENGTH = 120;

/**
 * Checks a new or renamed group name the same way the backend does (required, at most
 * 120 characters, unique in the org ignoring case), so the problem shows before saving.
 * `editingId` is the group being renamed, which may keep its own name.
 */
export function groupNameError(
  name: string,
  groups: Pick<ContactGroup, 'id' | 'name'>[],
  editingId?: string,
): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Enter a group name.';
  if (trimmed.length > GROUP_NAME_MAX_LENGTH) {
    return `Group names can be at most ${GROUP_NAME_MAX_LENGTH} characters.`;
  }
  const clash = groups.find(
    (g) => g.id !== editingId && g.name.toLowerCase() === trimmed.toLowerCase(),
  );
  return clash ? `A group named “${clash.name}” already exists.` : null;
}

export const DUPLICATE_EMAIL_MESSAGE =
  'A contact with this email already exists in your organisation.';

/**
 * Where to show a failed add/edit: a 409 means the email is already used in the org,
 * so it belongs on the Email field; anything else is shown above the form.
 */
export function contactSaveError(
  err: unknown,
  fallback: string,
): { field: 'email' | null; message: string } {
  if (err instanceof ApiError && err.status === 409) {
    return { field: 'email', message: DUPLICATE_EMAIL_MESSAGE };
  }
  return { field: null, message: err instanceof Error && err.message ? err.message : fallback };
}

/** Matches the backend's cap on ids per GET /api/contacts?ids=… request. */
export const CONTACT_IDS_PER_REQUEST = 100;

/** Rows per page on the Contacts page (the backend allows up to 100). */
export const CONTACTS_PAGE_SIZE = 20;

/** The backend rejects longer search terms with a 400. */
export const CONTACTS_SEARCH_MAX_LENGTH = 100;

type Fetcher = <T>(path: string) => Promise<T>;

/** One page of GET /api/contacts. */
export interface ContactsPage {
  items: Contact[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ContactsListQuery {
  page: number;
  search: string;
  groupId: string;
}

export type ContactsListAction =
  | { type: 'search'; value: string }
  | { type: 'group'; groupId: string }
  | { type: 'page'; page: number };

export const INITIAL_CONTACTS_QUERY: ContactsListQuery = { page: 1, search: '', groupId: '' };

/** A new search or group filter always starts again from page 1. */
export function contactsListReducer(
  state: ContactsListQuery,
  action: ContactsListAction,
): ContactsListQuery {
  switch (action.type) {
    case 'search': {
      const search = action.value.trim();
      return search === state.search ? state : { ...state, search, page: 1 };
    }
    case 'group':
      return action.groupId === state.groupId ? state : { ...state, groupId: action.groupId, page: 1 };
    case 'page': {
      const page = Math.max(1, Math.floor(action.page));
      return page === state.page ? state : { ...state, page };
    }
  }
}

/**
 * Query string for GET /api/contacts. There is deliberately no orgId: the backend takes
 * the organisation from the signed-in user, so no page or search can reach another org.
 */
export function contactsListPath(query: ContactsListQuery, limit = CONTACTS_PAGE_SIZE): string {
  const qs = new URLSearchParams({ page: String(query.page), limit: String(limit) });
  const search = query.search.trim().slice(0, CONTACTS_SEARCH_MAX_LENGTH);
  if (search) qs.set('search', search);
  if (query.groupId) qs.set('groupId', query.groupId);
  return `/api/contacts?${qs}`;
}

export function fetchContactsPage(
  query: ContactsListQuery,
  fetcher: Fetcher = apiFetch,
): Promise<ContactsPage> {
  return fetcher<ContactsPage>(contactsListPath(query));
}

/**
 * The page to move to when the requested one no longer exists (e.g. deleting the last
 * contact on the final page), or null when the current page is fine.
 */
export function pageToRecover(result: ContactsPage): number | null {
  if (result.items.length > 0 || result.page <= 1) return null;
  if (result.page <= result.totalPages) return null;
  return Math.max(1, result.totalPages);
}

/**
 * Page buttons to show: always the first and last page and the pages next to the
 * current one, with 'gap' where pages are skipped. e.g. 1 … 4 5 6 … 20.
 */
export function pageNumbers(current: number, totalPages: number): Array<number | 'gap'> {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const pages = new Set([1, totalPages, current - 1, current, current + 1]);
  if (current <= 3) [2, 3, 4].forEach((p) => pages.add(p));
  if (current >= totalPages - 2) [totalPages - 3, totalPages - 2, totalPages - 1].forEach((p) => pages.add(p));
  const sorted = [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);
  const out: Array<number | 'gap'> = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push('gap');
    out.push(p);
  });
  return out;
}

/** "Showing 21–40 of 57 contacts" for the page the backend actually returned. */
export function rangeLabel(result: Pick<ContactsPage, 'page' | 'limit' | 'total' | 'items'>): string {
  if (result.total === 0 || result.items.length === 0) return `0 of ${result.total} contacts`;
  const start = (result.page - 1) * result.limit + 1;
  const end = start + result.items.length - 1;
  return `Showing ${start}–${end} of ${result.total} contact${result.total === 1 ? '' : 's'}`;
}

/**
 * Loads specific contacts by id, e.g. a session's selected participants, which may
 * not be on the current page of GET /api/contacts. The backend scopes the lookup to
 * the signed-in user's org, so ids from another org are simply not returned.
 */
export async function fetchContactsByIds(
  ids: Iterable<string>,
  fetcher: Fetcher = apiFetch,
): Promise<Contact[]> {
  const unique = [...new Set(ids)];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += CONTACT_IDS_PER_REQUEST) {
    chunks.push(unique.slice(i, i + CONTACT_IDS_PER_REQUEST));
  }
  const pages = await Promise.all(
    chunks.map((chunk) =>
      fetcher<{ items: Contact[] }>(
        `/api/contacts?${new URLSearchParams({ ids: chunk.join(',') })}`,
      ),
    ),
  );
  return pages.flatMap((p) => p.items);
}

/** Selected ids whose contact details are not loaded yet and have not been asked for. */
export function idsToResolve(
  selected: Iterable<string>,
  known: ReadonlyMap<string, Contact>,
  requested: ReadonlySet<string>,
): string[] {
  return [...selected].filter((id) => !known.has(id) && !requested.has(id));
}

/** Returns `known` with `contacts` added (a new Map, so React sees the change). */
export function withContacts(
  known: ReadonlyMap<string, Contact>,
  contacts: Contact[],
): Map<string, Contact> {
  const next = new Map(known);
  for (const c of contacts) next.set(c.id, c);
  return next;
}

/** The selected contacts whose details are known, sorted by name like the directory. */
export function selectedContacts(
  selected: Iterable<string>,
  known: ReadonlyMap<string, Contact>,
): Contact[] {
  return [...selected]
    .map((id) => known.get(id))
    .filter((c): c is Contact => c !== undefined)
    .sort((a, b) => a.name.localeCompare(b.name));
}
