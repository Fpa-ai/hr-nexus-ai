import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Contact } from '@pulsefeedback/shared';
import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import {
  CSV_IMPORT_MAX_BYTES,
  csvFileError,
  csvTextError,
  importContactsCsv,
  importErrorMessage,
  importHadProblems,
  importSummary,
  type ContactImportResult,
} from './contacts-import';

const result = (o: Partial<ContactImportResult> = {}): ContactImportResult => ({
  imported: 0,
  skipped: 0,
  invalid: 0,
  duplicates: 0,
  incomplete: 0,
  errors: [],
  items: [],
  ...o,
});

type Fetcher = NonNullable<Parameters<typeof importContactsCsv>[1]>;

/**
 * A fake POST /api/contacts/import that follows the backend's rules: the org comes from
 * the signed-in session (never the request), emails compare ignoring case, existing
 * contacts and repeated rows are skipped, and bad rows are counted as invalid.
 */
function fakeImportApi(db: Contact[], signedInOrg = 'org-a') {
  const bodies: unknown[] = [];
  const fetcher: Fetcher = async <T,>(path: string, init?: RequestInit): Promise<T> => {
    const body = JSON.parse(String(init?.body)) as { csv: string };
    bodies.push(body);
    const [, ...rows] = body.csv.split('\n').filter((l) => l.trim());
    const res = result();
    const seen = new Set<string>();
    rows.forEach((row, i) => {
      const [name, rawEmail = ''] = row.split(',').map((s) => s.trim());
      const email = rawEmail.toLowerCase();
      if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.invalid++;
        res.errors.push({ row: i + 2, reason: !name ? 'Name is required' : 'Email is not a valid email address' });
      } else if (seen.has(email)) res.duplicates++;
      else {
        seen.add(email);
        const existing = db.find((c) => c.orgId === signedInOrg && c.email === email);
        if (existing) {
          res.skipped++;
          res.items.push(existing);
        } else {
          const created = { id: `new-${email}`, orgId: signedInOrg, name, email } as Contact;
          db.push(created);
          res.imported++;
          res.items.push(created);
        }
      }
    });
    expect(path).toBe('/api/contacts/import');
    return res as T;
  };
  return { fetcher, bodies, db };
}

describe('csvFileError', () => {
  const file = (o: Partial<Pick<File, 'name' | 'size' | 'type'>> = {}) => ({
    name: 'contacts.csv',
    size: 120,
    type: 'text/csv',
    ...o,
  });

  it('accepts a .csv file', () => {
    expect(csvFileError(file())).toBeNull();
    expect(csvFileError(file({ name: 'EXPORT.CSV', type: '' }))).toBeNull();
  });

  it('rejects other file types', () => {
    expect(csvFileError(file({ name: 'contacts.xlsx', type: 'application/vnd.ms-excel' }))).toBe(
      'Choose a .csv file.',
    );
  });

  it('rejects an empty file', () => {
    expect(csvFileError(file({ size: 0 }))).toBe('The file is empty.');
  });

  it('rejects files over the upload limit with a clear next step', () => {
    expect(csvFileError(file({ size: CSV_IMPORT_MAX_BYTES }))).toBeNull();
    expect(csvFileError(file({ size: CSV_IMPORT_MAX_BYTES + 1 }))).toMatch(
      /larger than 80 KB\. Split it/,
    );
  });
});

describe('csvTextError', () => {
  it('accepts a header plus rows, or rows without a header', () => {
    expect(csvTextError('name,email\nAsha,asha@x.io')).toBeNull();
    expect(csvTextError('Asha,asha@x.io')).toBeNull();
  });

  it('rejects blank content and a header with no contacts', () => {
    expect(csvTextError('\n  \n')).toBe('The file is empty.');
    expect(csvTextError('name,email,department\n')).toBe(
      'The file has a header row but no contacts.',
    );
  });
});

describe('importContactsCsv', () => {
  it('posts the CSV text and never an orgId', async () => {
    const { fetcher, bodies } = fakeImportApi([]);
    await importContactsCsv('name,email\nAsha,asha@x.io', fetcher);
    expect(bodies).toEqual([{ csv: 'name,email\nAsha,asha@x.io' }]);
    expect(JSON.stringify(bodies)).not.toContain('orgId');
  });

  it('valid rows are imported', async () => {
    const { fetcher } = fakeImportApi([]);
    const res = await importContactsCsv('name,email\nAsha,asha@x.io\nRavi,ravi@x.io', fetcher);
    expect(res).toMatchObject({ imported: 2, skipped: 0, invalid: 0, duplicates: 0 });
  });

  it('invalid rows are counted and explained', async () => {
    const { fetcher } = fakeImportApi([]);
    const res = await importContactsCsv('name,email\n,x@x.io\nBad,nope\nOk,ok@x.io', fetcher);
    expect(res).toMatchObject({ imported: 1, invalid: 2 });
    expect(res.errors.map((e) => e.row)).toEqual([2, 3]);
  });

  it('duplicate rows and existing contacts are not created again', async () => {
    const db = [{ id: 'c1', orgId: 'org-a', name: 'Asha', email: 'asha@x.io' } as Contact];
    const { fetcher } = fakeImportApi(db);
    const res = await importContactsCsv(
      'name,email\nAsha,ASHA@x.io\nRavi,ravi@x.io\nRavi Again,Ravi@X.io',
      fetcher,
    );
    expect(res).toMatchObject({ imported: 1, skipped: 1, duplicates: 1 });
    expect(db.filter((c) => c.email === 'ravi@x.io')).toHaveLength(1);
  });

  it('an email that exists only in another org is imported, and nothing from that org is returned', async () => {
    const db = [{ id: 'b1', orgId: 'org-b', name: 'Asha B', email: 'asha@x.io' } as Contact];
    const { fetcher } = fakeImportApi(db, 'org-a');
    const res = await importContactsCsv('name,email\nAsha,asha@x.io', fetcher);
    expect(res).toMatchObject({ imported: 1, skipped: 0 });
    expect(res.items.every((c) => c.orgId === 'org-a')).toBe(true);
  });
});

describe('importSummary', () => {
  it('describes a clean import', () => {
    expect(importSummary(result({ imported: 3 }))).toBe('Imported 3 contacts.');
    expect(importSummary(result({ imported: 1 }))).toBe('Imported 1 contact.');
  });

  it('lists skipped, duplicate and invalid rows', () => {
    expect(
      importSummary(result({ imported: 3, skipped: 1, duplicates: 2, invalid: 1 })),
    ).toBe(
      'Imported 3 contacts · 1 already existed (skipped) · 2 duplicate rows in the file · 1 invalid row.',
    );
  });

  it('flags imports with invalid rows or nothing imported as problems', () => {
    expect(importHadProblems(result({ imported: 2 }))).toBe(false);
    expect(importHadProblems(result({ imported: 2, invalid: 1 }))).toBe(true);
    expect(importHadProblems(result({ skipped: 4 }))).toBe(true);
  });
});

describe('importErrorMessage', () => {
  it('explains a too-large upload', () => {
    expect(importErrorMessage(new ApiError('request entity too large', 413))).toMatch(
      /too large to upload/,
    );
  });

  it('explains a missing permission', () => {
    expect(importErrorMessage(new ApiError('Forbidden', 403))).toBe(
      'You do not have permission to import contacts.',
    );
  });

  it('passes on the server message otherwise, with a generic fallback', () => {
    expect(importErrorMessage(new ApiError('csv must be a string', 400))).toBe(
      'Import failed: csv must be a string',
    );
    expect(importErrorMessage('???')).toBe('Import failed. Please try again.');
  });
});

describe('contacts page import', () => {
  const page = readFileSync(join(__dirname, '../app/(app)/contacts/page.tsx'), 'utf8');

  it('checks the file and its contents before uploading, then shows the summary', () => {
    const fileCheck = page.indexOf('csvFileError(file)');
    const textCheck = page.indexOf('csvTextError(csv)');
    const upload = page.indexOf('importContactsCsv(csv)');
    expect(fileCheck).toBeGreaterThan(-1);
    expect(fileCheck).toBeLessThan(textCheck);
    expect(textCheck).toBeLessThan(upload);
    expect(page).toContain('<ImportSummary result={importResult}');
  });
});
