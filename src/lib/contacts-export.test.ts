import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import { CONTACTS_PAGE_SIZE, CONTACTS_SEARCH_MAX_LENGTH } from './contacts-api';
import {
  contactsExportPath,
  exportErrorMessage,
  exportFileName,
  exportIsFiltered,
  fetchContactsCsv,
} from './contacts-export';

const HEADINGS = [
  'Name',
  'Email',
  'Department',
  'Designation',
  'Timezone',
  'City',
  'Country',
  'Gender',
];

type Row = {
  orgId: string;
  name: string;
  email: string;
  groupIds?: string[];
  department?: string | null;
  designation?: string | null;
  timezone?: string | null;
  city?: string | null;
  country?: string | null;
  gender?: string | null;
};

const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** Reads CSV text back into rows, honouring quoted cells with commas, quotes and line breaks. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        value += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else value += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(value);
      value = '';
    } else if (ch === '\n') {
      row.push(value);
      rows.push(row);
      row = [];
      value = '';
    } else value += ch;
  }
  return rows;
}

/**
 * A fake GET /api/contacts/export following the backend: the org comes from the session
 * (never the request), search matches name or email ignoring case, groupId filters,
 * and every matching contact is returned with no paging.
 */
function fakeExportApi(db: Row[], signedInOrg = 'org-a') {
  const paths: string[] = [];
  const fetcher = async (path: string): Promise<Response> => {
    paths.push(path);
    const url = new URL(path, 'http://api.test');
    if (url.pathname !== '/api/contacts/export') return new Response('', { status: 404 });
    for (const key of url.searchParams.keys()) {
      if (key !== 'search' && key !== 'groupId') {
        return new Response(JSON.stringify({ message: [`property ${key} should not exist`] }), {
          status: 400,
        });
      }
    }
    const search = (url.searchParams.get('search') ?? '').toLowerCase();
    const groupId = url.searchParams.get('groupId');
    const matches = db
      .filter((c) => c.orgId === signedInOrg)
      .filter((c) => !groupId || c.groupIds?.includes(groupId))
      .filter((c) => !search || c.name.toLowerCase().includes(search) || c.email.includes(search))
      .sort((a, b) => a.name.localeCompare(b.name));
    const lines = [HEADINGS.join(',')].concat(
      matches.map((c) =>
        [c.name, c.email, c.department, c.designation, c.timezone, c.city, c.country, c.gender]
          .map((v) => cell(v ?? ''))
          .join(','),
      ),
    );
    return new Response(lines.join('\n') + '\n', {
      headers: { 'Content-Type': 'text/csv; charset=utf-8' },
    });
  };
  return { fetcher, paths };
}

const people = (n: number, orgId: string, extra: Partial<Row> = {}): Row[] =>
  Array.from({ length: n }, (_, i) => ({
    orgId,
    name: `${orgId} person ${String(i + 1).padStart(2, '0')}`,
    email: `${orgId}.${i + 1}@x.io`,
    ...extra,
  }));

const downloaded = async (blob: Blob) => parseCsv(await blob.text());

describe('contactsExportPath', () => {
  it('asks for everything when nothing is filtered, with no page or limit', () => {
    expect(contactsExportPath({ search: '', groupId: '' })).toBe('/api/contacts/export');
  });

  it('passes the current search (trimmed and capped) and group', () => {
    const path = contactsExportPath({ search: '  asha  ', groupId: 'g1' });
    expect(path).toBe('/api/contacts/export?search=asha&groupId=g1');
    const long = contactsExportPath({ search: 'a'.repeat(150), groupId: '' });
    expect(new URL(long, 'http://x').searchParams.get('search')).toHaveLength(
      CONTACTS_SEARCH_MAX_LENGTH,
    );
  });

  it('never sends an orgId, page or limit', () => {
    const path = contactsExportPath({ search: 'a', groupId: 'g' });
    expect(path).not.toMatch(/orgId|page|limit/);
  });
});

describe('exportIsFiltered', () => {
  it('is true only with a search or group', () => {
    expect(exportIsFiltered({ search: ' ', groupId: '' })).toBe(false);
    expect(exportIsFiltered({ search: 'asha', groupId: '' })).toBe(true);
    expect(exportIsFiltered({ search: '', groupId: 'g1' })).toBe(true);
  });
});

describe('exportFileName', () => {
  it('names the file by the local date', () => {
    expect(exportFileName(new Date(2026, 0, 5, 23, 30))).toBe('contacts-2026-01-05.csv');
  });
});

describe('fetchContactsCsv', () => {
  it('downloads every contact, not just one page', async () => {
    const { fetcher } = fakeExportApi(people(CONTACTS_PAGE_SIZE * 2 + 5, 'org-a'));
    const rows = await downloaded(await fetchContactsCsv({ search: '', groupId: '' }, fetcher));
    expect(rows[0]).toEqual(HEADINGS);
    expect(rows.slice(1)).toHaveLength(45);
  });

  it("includes only the signed-in organisation's contacts", async () => {
    const { fetcher } = fakeExportApi([...people(3, 'org-a'), ...people(4, 'org-b')]);
    const rows = await downloaded(await fetchContactsCsv({ search: '', groupId: '' }, fetcher));
    expect(rows.slice(1).every((r) => r[0].startsWith('org-a'))).toBe(true);
    expect(rows.slice(1)).toHaveLength(3);
  });

  it('respects the search and group filter', async () => {
    const db = [
      ...people(30, 'org-a'),
      { orgId: 'org-a', name: 'Asha Rao', email: 'asha@x.io', groupIds: ['g1'] },
      { orgId: 'org-a', name: 'Ashok', email: 'ashok@x.io' },
      { orgId: 'org-b', name: 'Asha B', email: 'asha.b@x.io', groupIds: ['g1'] },
    ];
    const { fetcher } = fakeExportApi(db);
    const names = async (search: string, groupId: string) =>
      (await downloaded(await fetchContactsCsv({ search, groupId }, fetcher)))
        .slice(1)
        .map((r) => r[0]);
    expect(await names('ash', '')).toEqual(['Asha Rao', 'Ashok']);
    expect(await names('ash', 'g1')).toEqual(['Asha Rao']);
  });

  it('keeps commas, quotes, line breaks and empty fields intact', async () => {
    const { fetcher } = fakeExportApi([
      {
        orgId: 'org-a',
        name: 'Rao, Asha',
        email: 'asha@x.io',
        designation: 'Lead "Ops"',
        city: 'Line 1\nLine 2',
        country: null,
        gender: 'Female',
      },
    ]);
    const [, row] = await downloaded(await fetchContactsCsv({ search: '', groupId: '' }, fetcher));
    expect(row).toEqual([
      'Rao, Asha',
      'asha@x.io',
      '',
      'Lead "Ops"',
      '',
      'Line 1\nLine 2',
      '',
      'Female',
    ]);
  });

  it("turns a failed response into an ApiError with the API's message", async () => {
    const fetcher = async () =>
      new Response(JSON.stringify({ message: 'Forbidden resource' }), { status: 403 });
    await expect(fetchContactsCsv({ search: '', groupId: '' }, fetcher)).rejects.toMatchObject({
      status: 403,
      message: 'Forbidden resource',
    });
  });
});

describe('exportErrorMessage', () => {
  it('explains a missing permission', () => {
    expect(exportErrorMessage(new ApiError('Forbidden resource', 403))).toBe(
      'You do not have permission to export contacts.',
    );
  });

  it('passes on other messages, with a fallback', () => {
    expect(exportErrorMessage(new ApiError('groupId must be a mongodb id', 400))).toBe(
      'Export failed: groupId must be a mongodb id',
    );
    expect(exportErrorMessage(null)).toBe('Export failed. Please try again.');
  });
});

describe('contacts page export', () => {
  const page = readFileSync(join(__dirname, '../app/(app)/contacts/page.tsx'), 'utf8');

  it('exports with the current list query and a dated file name', () => {
    expect(page).toContain('fetchContactsCsv(query)');
    expect(page).toContain('a.download = exportFileName()');
    expect(page).toContain('setError(exportErrorMessage(e))');
  });

  it('has an Export CSV button that shows progress', () => {
    expect(page).toContain("{exporting ? 'Exporting…' : 'Export CSV'}");
    expect(page).toContain('disabled={exporting}');
  });
});
