import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Contact } from '@pulsefeedback/shared';
import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import {
  CONTACT_IDS_PER_REQUEST,
  CONTACTS_PAGE_SIZE,
  DUPLICATE_EMAIL_MESSAGE,
  INITIAL_CONTACTS_QUERY,
  contactsListPath,
  contactSaveError,
  contactsListReducer,
  groupNameError,
  fetchContactsByIds,
  fetchContactsPage,
  idsToResolve,
  pageNumbers,
  pageToRecover,
  rangeLabel,
  selectedContacts,
  withContacts,
  type ContactsPage,
} from './contacts-api';

const contact = (id: string, name: string, orgId = 'org-a'): Contact =>
  ({ id, orgId, name, email: `${name.toLowerCase()}@x.test` }) as Contact;

type Fetcher = NonNullable<Parameters<typeof fetchContactsByIds>[1]>;

/** A fake GET /api/contacts?ids=… backed by `db`, scoped to `orgId` like findByIds. */
function fakeApi(db: Contact[], orgId = 'org-a') {
  const calls: string[] = [];
  const fetcher: Fetcher = async <T,>(path: string): Promise<T> => {
    calls.push(path);
    const ids = new URL(path, 'http://x').searchParams.get('ids')!.split(',');
    const items = db.filter((c) => c.orgId === orgId && ids.includes(c.id));
    return { items } as T;
  };
  return { fetcher, calls };
}

describe('fetchContactsByIds', () => {
  it('requests the ids through GET /api/contacts?ids=…', async () => {
    const { fetcher, calls } = fakeApi([contact('c1', 'Asha'), contact('c2', 'Ravi')]);
    const found = await fetchContactsByIds(['c1', 'c2'], fetcher);

    expect(calls).toEqual(['/api/contacts?ids=c1%2Cc2']);
    expect(found.map((c) => c.name)).toEqual(['Asha', 'Ravi']);
  });

  it('splits large selections into requests of at most 100 ids', async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `c${i}`);
    const { fetcher, calls } = fakeApi(ids.map((id) => contact(id, id)));
    const found = await fetchContactsByIds(ids, fetcher);

    expect(calls).toHaveLength(3);
    for (const path of calls) {
      const sent = new URL(path, 'http://x').searchParams.get('ids')!.split(',');
      expect(sent.length).toBeLessThanOrEqual(CONTACT_IDS_PER_REQUEST);
    }
    expect(found).toHaveLength(250);
  });

  it('de-duplicates ids and makes no request for an empty selection', async () => {
    const { fetcher, calls } = fakeApi([contact('c1', 'Asha')]);
    await fetchContactsByIds(['c1', 'c1'], fetcher);
    expect(calls).toEqual(['/api/contacts?ids=c1']);

    calls.length = 0;
    expect(await fetchContactsByIds([], fetcher)).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('never sends an orgId; contacts from another org are not returned', async () => {
    const { fetcher, calls } = fakeApi([
      contact('mine', 'Asha', 'org-a'),
      contact('theirs', 'Eve', 'org-b'),
    ]);
    const found = await fetchContactsByIds(['mine', 'theirs'], fetcher);

    expect(calls.every((p) => !p.includes('orgId'))).toBe(true);
    expect(found.map((c) => c.id)).toEqual(['mine']);
  });
});

describe('selected recipients beyond the first page', () => {
  // 60 contacts sorted by name; the directory's first page holds only the first 20.
  const all = Array.from({ length: 60 }, (_, i) =>
    contact(`c${i}`, `Person ${String(i).padStart(2, '0')}`),
  );
  const firstPage = all.slice(0, 20);

  it('resolves saved participants that are not on the loaded page', async () => {
    const saved = ['c3', 'c45', 'c59']; // c45 and c59 are on page 3
    let known = withContacts(new Map(), firstPage);
    const requested = new Set<string>();

    // Before the lookup only the on-page participant can be shown.
    expect(selectedContacts(saved, known).map((c) => c.id)).toEqual(['c3']);

    const missing = idsToResolve(saved, known, requested);
    expect(missing).toEqual(['c45', 'c59']);

    const { fetcher } = fakeApi(all);
    known = withContacts(known, await fetchContactsByIds(missing, fetcher));

    expect(selectedContacts(saved, known).map((c) => c.id)).toEqual(['c3', 'c45', 'c59']);
  });

  it('does not re-request ids that were already asked for', () => {
    const known = withContacts(new Map(), firstPage);
    expect(idsToResolve(['c3', 'c45', 'c50'], known, new Set(['c45']))).toEqual(['c50']);
  });

  it('keeps contacts seen on earlier pages or searches after the directory changes', () => {
    let known = withContacts(new Map(), firstPage);
    known = withContacts(known, all.slice(40, 60)); // e.g. after a search
    expect(selectedContacts(['c1', 'c55'], known).map((c) => c.id)).toEqual(['c1', 'c55']);
  });

  it('lists selected people sorted by name and skips ids with no details', () => {
    const known = withContacts(new Map(), [contact('b', 'Zara'), contact('a', 'Asha')]);
    expect(selectedContacts(['b', 'gone', 'a'], known).map((c) => c.name)).toEqual([
      'Asha',
      'Zara',
    ]);
  });
});

describe('session wizard participants step', () => {
  const page = readFileSync(
    join(__dirname, '../app/(app)/sessions/create/[id]/[step]/page.tsx'),
    'utf8',
  );

  it('no longer builds the selected list from the unfiltered first page of contacts', () => {
    expect(page).not.toMatch(/apiFetch<[^>]*>\(\s*'\/api\/contacts'\s*\)/);
    expect(page).toContain('fetchContactsByIds(missing)');
  });
});

// ---- Contacts page: search + pagination --------------------------------------------------------

/**
 * A fake GET /api/contacts that behaves like the backend: scoped to the signed-in org
 * (never to anything in the URL), case-insensitive name/email search, sorted by name, paged.
 */
function fakePagedApi(db: Contact[], signedInOrg = 'org-a') {
  const calls: URLSearchParams[] = [];
  const fetcher: Fetcher = async <T,>(path: string): Promise<T> => {
    const qs = new URL(path, 'http://x').searchParams;
    calls.push(qs);
    const page = Number(qs.get('page') ?? 1);
    const limit = Number(qs.get('limit') ?? 20);
    const q = (qs.get('search') ?? '').toLowerCase();
    const groupId = qs.get('groupId');
    const matching = db
      .filter((c) => c.orgId === signedInOrg)
      .filter((c) => !groupId || (c.groupIds ?? []).includes(groupId))
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
    const result: ContactsPage = {
      items: matching.slice((page - 1) * limit, page * limit),
      page,
      limit,
      total: matching.length,
      totalPages: Math.ceil(matching.length / limit),
    };
    return result as T;
  };
  return { fetcher, calls };
}

const named = (i: number, orgId = 'org-a') =>
  contact(`${orgId}-${i}`, `Person ${String(i).padStart(2, '0')}`, orgId);

describe('contactsListReducer', () => {
  it('starts on page 1 with no search or group', () => {
    expect(INITIAL_CONTACTS_QUERY).toEqual({ page: 1, search: '', groupId: '' });
  });

  it('changes page', () => {
    expect(contactsListReducer(INITIAL_CONTACTS_QUERY, { type: 'page', page: 3 }).page).toBe(3);
  });

  it('resets to page 1 when the search changes', () => {
    const onPage3 = { page: 3, search: 'asha', groupId: 'g1' };
    expect(contactsListReducer(onPage3, { type: 'search', value: 'ravi' })).toEqual({
      page: 1,
      search: 'ravi',
      groupId: 'g1',
    });
  });

  it('resets to page 1 when the search is cleared', () => {
    const onPage3 = { page: 3, search: 'asha', groupId: '' };
    expect(contactsListReducer(onPage3, { type: 'search', value: '' }).page).toBe(1);
  });

  it('keeps the page when the search only differs by surrounding spaces', () => {
    const onPage3 = { page: 3, search: 'asha', groupId: '' };
    expect(contactsListReducer(onPage3, { type: 'search', value: '  asha ' })).toBe(onPage3);
  });

  it('resets to page 1 when the group filter changes', () => {
    const onPage3 = { page: 3, search: '', groupId: '' };
    expect(contactsListReducer(onPage3, { type: 'group', groupId: 'g2' })).toEqual({
      page: 1,
      search: '',
      groupId: 'g2',
    });
  });

  it('never goes below page 1', () => {
    expect(contactsListReducer(INITIAL_CONTACTS_QUERY, { type: 'page', page: 0 }).page).toBe(1);
    expect(contactsListReducer(INITIAL_CONTACTS_QUERY, { type: 'page', page: -4 }).page).toBe(1);
  });
});

describe('contactsListPath', () => {
  it('always sends page and limit', () => {
    expect(contactsListPath(INITIAL_CONTACTS_QUERY)).toBe(
      `/api/contacts?page=1&limit=${CONTACTS_PAGE_SIZE}`,
    );
  });

  it('adds a trimmed search and the group', () => {
    const qs = new URL(
      contactsListPath({ page: 2, search: '  asha@x ', groupId: 'g1' }),
      'http://x',
    ).searchParams;
    expect(Object.fromEntries(qs)).toEqual({ page: '2', limit: '20', search: 'asha@x', groupId: 'g1' });
  });

  it('encodes special characters instead of passing them through raw', () => {
    expect(contactsListPath({ page: 1, search: 'a&b=c', groupId: '' })).toContain(
      'search=a%26b%3Dc',
    );
  });

  it('caps the search at the backend maximum of 100 characters', () => {
    const qs = new URL(
      contactsListPath({ page: 1, search: 'x'.repeat(150), groupId: '' }),
      'http://x',
    ).searchParams;
    expect(qs.get('search')).toHaveLength(100);
  });

  it('never sends an orgId', () => {
    expect(contactsListPath({ page: 4, search: 'asha', groupId: 'g1' })).not.toContain('orgId');
  });
});

describe('fetchContactsPage (search + pagination)', () => {
  const mine = Array.from({ length: 45 }, (_, i) => named(i));
  const theirs = Array.from({ length: 30 }, (_, i) => named(i, 'org-b'));
  const db = [...mine, ...theirs];

  it('loads the first page with the totals', async () => {
    const { fetcher } = fakePagedApi(db);
    const res = await fetchContactsPage(INITIAL_CONTACTS_QUERY, fetcher);
    expect(res).toMatchObject({ page: 1, limit: 20, total: 45, totalPages: 3 });
    expect(res.items).toHaveLength(20);
  });

  it('loads a later page', async () => {
    const { fetcher } = fakePagedApi(db);
    const res = await fetchContactsPage({ page: 3, search: '', groupId: '' }, fetcher);
    expect(res.items.map((c) => c.name)).toEqual(
      Array.from({ length: 5 }, (_, i) => `Person ${40 + i}`),
    );
  });

  it('searches by name, case-insensitively', async () => {
    const { fetcher } = fakePagedApi([contact('1', 'Asha Rao'), contact('2', 'Ravi Kumar')]);
    const res = await fetchContactsPage({ page: 1, search: 'ASHA', groupId: '' }, fetcher);
    expect(res.items.map((c) => c.name)).toEqual(['Asha Rao']);
  });

  it('searches by email', async () => {
    const { fetcher } = fakePagedApi([contact('1', 'Asha Rao'), contact('2', 'Ravi Kumar')]);
    const res = await fetchContactsPage({ page: 1, search: 'ravi kumar@', groupId: '' }, fetcher);
    expect(res.items.map((c) => c.email)).toEqual(['ravi kumar@x.test']);
  });

  it('pages through search results', async () => {
    const { fetcher } = fakePagedApi(db);
    const res = await fetchContactsPage({ page: 2, search: 'person 1', groupId: '' }, fetcher);
    // "Person 1" matches 10–19 only (10 results), so page 2 at 20/page is empty.
    expect(res).toMatchObject({ items: [], total: 10, totalPages: 1 });
  });

  it('never shows another org’s contacts on any page or search', async () => {
    const { fetcher, calls } = fakePagedApi(db);
    const seen: Contact[] = [];
    for (let page = 1; page <= 3; page++) {
      seen.push(...(await fetchContactsPage({ page, search: '', groupId: '' }, fetcher)).items);
    }
    seen.push(...(await fetchContactsPage({ page: 1, search: 'person', groupId: '' }, fetcher)).items);

    expect(seen.every((c) => c.orgId === 'org-a')).toBe(true);
    expect(new Set(seen.slice(0, 45).map((c) => c.id)).size).toBe(45); // no page overlap
    expect(calls.every((qs) => !qs.has('orgId'))).toBe(true);
  });
});

describe('pageToRecover', () => {
  const page = (p: Partial<ContactsPage>): ContactsPage => ({
    items: [],
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
    ...p,
  });

  it('moves back to the new last page when the current one disappeared', () => {
    expect(pageToRecover(page({ page: 3, total: 40, totalPages: 2 }))).toBe(2);
  });

  it('goes to page 1 when nothing is left', () => {
    expect(pageToRecover(page({ page: 2, total: 0, totalPages: 0 }))).toBe(1);
  });

  it('leaves a page with results, or page 1, alone', () => {
    expect(pageToRecover(page({ page: 2, items: [named(1)], total: 21, totalPages: 2 }))).toBeNull();
    expect(pageToRecover(page({ page: 1 }))).toBeNull();
  });
});

describe('pageNumbers', () => {
  it('lists every page when there are 7 or fewer', () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('shows first, last and neighbours with gaps in between', () => {
    expect(pageNumbers(10, 20)).toEqual([1, 'gap', 9, 10, 11, 'gap', 20]);
  });

  it('fills in the start and end so the current page is never isolated', () => {
    expect(pageNumbers(1, 20)).toEqual([1, 2, 3, 4, 'gap', 20]);
    expect(pageNumbers(20, 20)).toEqual([1, 'gap', 17, 18, 19, 20]);
  });
});

describe('rangeLabel', () => {
  it('describes the rows on the returned page', () => {
    const items = Array.from({ length: 5 }, (_, i) => named(i));
    expect(rangeLabel({ page: 3, limit: 20, total: 45, items })).toBe('Showing 41–45 of 45 contacts');
  });

  it('handles a single contact and no contacts', () => {
    expect(rangeLabel({ page: 1, limit: 20, total: 1, items: [named(1)] })).toBe(
      'Showing 1–1 of 1 contact',
    );
    expect(rangeLabel({ page: 1, limit: 20, total: 0, items: [] })).toBe('0 of 0 contacts');
  });
});

describe('contacts page', () => {
  const src = readFileSync(join(__dirname, '../app/(app)/contacts/page.tsx'), 'utf8');

  it('loads contacts through the paged helper, never with a hand-built or org-scoped URL', () => {
    expect(src).toContain('fetchContactsPage(query)');
    expect(src).not.toMatch(/\/api\/contacts\?\$\{/);
    expect(src).not.toContain('orgId');
  });
});

// ---- Add / edit errors ---------------------------------------------------------------------------

describe('contactSaveError', () => {
  it('puts a duplicate email (409) on the Email field', () => {
    const err = new ApiError('A contact with this email already exists', 409);
    expect(contactSaveError(err, 'Failed to add contact')).toEqual({
      field: 'email',
      message: DUPLICATE_EMAIL_MESSAGE,
    });
  });

  it('shows validation errors (400) above the form with the server message', () => {
    const err = new ApiError('name should not be empty; email must be an email', 400);
    expect(contactSaveError(err, 'Failed to add contact')).toEqual({
      field: null,
      message: 'name should not be empty; email must be an email',
    });
  });

  it('shows "Contact not found" (404, e.g. deleted or another org) above the form', () => {
    expect(contactSaveError(new ApiError('Contact not found', 404), 'x')).toEqual({
      field: null,
      message: 'Contact not found',
    });
  });

  it('falls back to a generic message when there is nothing better', () => {
    expect(contactSaveError('boom', 'Failed to update contact')).toEqual({
      field: null,
      message: 'Failed to update contact',
    });
    expect(contactSaveError(new Error(''), 'Failed to update contact').message).toBe(
      'Failed to update contact',
    );
  });
});

describe('contact form modal', () => {
  const src = readFileSync(join(__dirname, '../components/contacts/contact-form-modal.tsx'), 'utf8');

  it('routes save failures through contactSaveError and never sends an orgId', () => {
    expect(src).toContain('contactSaveError(err');
    expect(src).not.toContain('orgId');
  });
});

// ---- Groups ---------------------------------------------------------------------------------------

describe('groupNameError', () => {
  const groups = [
    { id: 'g1', name: 'Sales' },
    { id: 'g2', name: 'R&D' },
  ];

  it('accepts a new, unique name', () => {
    expect(groupNameError('Marketing', groups)).toBeNull();
  });

  it('requires a name', () => {
    expect(groupNameError('   ', groups)).toBe('Enter a group name.');
  });

  it('limits names to 120 characters', () => {
    expect(groupNameError('a'.repeat(120), groups)).toBeNull();
    expect(groupNameError('a'.repeat(121), groups)).toBe(
      'Group names can be at most 120 characters.',
    );
  });

  it('rejects a duplicate name in the org, ignoring case and surrounding spaces', () => {
    expect(groupNameError('  sales ', groups)).toBe('A group named “Sales” already exists.');
    expect(groupNameError('r&d', groups)).toBe('A group named “R&D” already exists.');
  });

  it('lets a group being renamed keep its own name or change only its case', () => {
    expect(groupNameError('SALES', groups, 'g1')).toBeNull();
    expect(groupNameError('R&D', groups, 'g1')).toBe('A group named “R&D” already exists.');
  });

  it('only compares against the groups it is given (the signed-in org’s list)', () => {
    expect(groupNameError('Sales', [])).toBeNull();
  });
});

describe('group members (for selecting a group as an audience)', () => {
  const inGroup = (i: number, orgId = 'org-a', groupIds = ['g1']) =>
    ({ ...named(i, orgId), groupIds }) as Contact;
  const db = [
    ...Array.from({ length: 25 }, (_, i) => inGroup(i)),
    ...Array.from({ length: 5 }, (_, i) => inGroup(50 + i, 'org-a', [])),
    ...Array.from({ length: 10 }, (_, i) => inGroup(i, 'org-b')),
  ];

  it('pages through every member of a group, and only that org’s members', async () => {
    const { fetcher, calls } = fakePagedApi(db);
    const first = await fetchContactsPage({ page: 1, search: '', groupId: 'g1' }, fetcher);
    const second = await fetchContactsPage({ page: 2, search: '', groupId: 'g1' }, fetcher);

    expect(first).toMatchObject({ total: 25, totalPages: 2 });
    const members = [...first.items, ...second.items];
    expect(members).toHaveLength(25);
    expect(members.every((c) => c.orgId === 'org-a' && c.groupIds.includes('g1'))).toBe(true);
    expect(calls.every((qs) => qs.get('groupId') === 'g1' && !qs.has('orgId'))).toBe(true);
  });
});

describe('groups panel', () => {
  const src = readFileSync(join(__dirname, '../components/contacts/groups-panel.tsx'), 'utf8');

  it('checks names before creating or renaming', () => {
    expect(src).toContain('groupNameError(name, groups)');
    expect(src).toContain('groupNameError(name, groups, group.id)');
  });
});
