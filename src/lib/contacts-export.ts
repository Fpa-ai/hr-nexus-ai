import { ApiError, authFetch, messageFrom } from './api';
import { CONTACTS_SEARCH_MAX_LENGTH, type ContactsListQuery } from './contacts-api';

type Fetch = (path: string, init?: RequestInit) => Promise<Response>;

/**
 * GET /api/contacts/export with the list's current search and group. No page or limit:
 * the backend returns every matching contact in the signed-in user's organisation.
 */
export function contactsExportPath(query: Pick<ContactsListQuery, 'search' | 'groupId'>): string {
  const qs = new URLSearchParams();
  const search = query.search.trim().slice(0, CONTACTS_SEARCH_MAX_LENGTH);
  if (search) qs.set('search', search);
  if (query.groupId) qs.set('groupId', query.groupId);
  const params = qs.toString();
  return `/api/contacts/export${params ? `?${params}` : ''}`;
}

/** Whether the export is narrowed by a search or group, so the UI can say so. */
export function exportIsFiltered(query: Pick<ContactsListQuery, 'search' | 'groupId'>): boolean {
  return Boolean(query.search.trim() || query.groupId);
}

/** "contacts-2026-11-14.csv", using the user's own calendar day. */
export function exportFileName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `contacts-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.csv`;
}

/** Downloads the CSV as a Blob; a failed response becomes an ApiError with the API's message. */
export async function fetchContactsCsv(
  query: Pick<ContactsListQuery, 'search' | 'groupId'>,
  fetcher: Fetch = authFetch,
): Promise<Blob> {
  const res = await fetcher(contactsExportPath(query));
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new ApiError(messageFrom(text, res.status), res.status);
  }
  return res.blob();
}

/** A clear message for an export that failed. */
export function exportErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 403) return 'You do not have permission to export contacts.';
    if (err.message) return `Export failed: ${err.message}`;
  }
  if (err instanceof Error && err.message) return `Export failed: ${err.message}`;
  return 'Export failed. Please try again.';
}
