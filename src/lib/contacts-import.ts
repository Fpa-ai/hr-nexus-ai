import type { Contact } from '@pulsefeedback/shared';
import { ApiError, apiFetch } from './api';

/**
 * The CSV is sent as JSON and the API accepts request bodies up to 100 KB; escaping
 * adds a little, so files are capped below that.
 */
export const CSV_IMPORT_MAX_BYTES = 80 * 1024;

/** A row the server could not import; `row` is its line number in the file. */
export interface ContactImportError {
  row: number;
  email?: string;
  reason: string;
}

/** Response of POST /api/contacts/import. */
export interface ContactImportResult {
  imported: number;
  skipped: number;
  invalid: number;
  duplicates: number;
  incomplete: number;
  errors: ContactImportError[];
  items: Contact[];
}

type Fetcher = <T>(path: string, init?: RequestInit) => Promise<T>;

/** Problems with the chosen file itself, caught before anything is uploaded. */
export function csvFileError(file: Pick<File, 'name' | 'size' | 'type'>): string | null {
  const isCsv = /\.csv$/i.test(file.name) || file.type === 'text/csv';
  if (!isCsv) return 'Choose a .csv file.';
  if (file.size === 0) return 'The file is empty.';
  if (file.size > CSV_IMPORT_MAX_BYTES) {
    return 'The file is larger than 80 KB. Split it into smaller files and import them one at a time.';
  }
  return null;
}

/** Problems with the file's contents, caught before uploading. */
export function csvTextError(csv: string): string | null {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) return 'The file is empty.';
  const header = lines[0].toLowerCase();
  const hasHeader = header.includes('email') || header.includes('name');
  if (hasHeader && lines.length === 1) return 'The file has a header row but no contacts.';
  return null;
}

/** Uploads CSV text; the backend imports it into the signed-in user's organisation. */
export function importContactsCsv(
  csv: string,
  fetcher: Fetcher = apiFetch,
): Promise<ContactImportResult> {
  return fetcher<ContactImportResult>('/api/contacts/import', {
    method: 'POST',
    body: JSON.stringify({ csv }),
  });
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** One-line summary, e.g. "Imported 3 contacts · 1 already existed (skipped) · 2 invalid rows". */
export function importSummary(result: ContactImportResult): string {
  const parts = [`Imported ${plural(result.imported, 'contact', 'contacts')}`];
  if (result.skipped) parts.push(`${result.skipped} already existed (skipped)`);
  if (result.duplicates) {
    parts.push(plural(result.duplicates, 'duplicate row', 'duplicate rows') + ' in the file');
  }
  if (result.invalid) parts.push(plural(result.invalid, 'invalid row', 'invalid rows'));
  return parts.join(' · ') + '.';
}

/** Whether the summary should be shown as a warning rather than plain success. */
export function importHadProblems(result: ContactImportResult): boolean {
  return result.invalid > 0 || result.imported === 0;
}

/** A clear message for an upload that failed outright. */
export function importErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 413) {
      return 'The file is too large to upload. Split it into smaller files and import them one at a time.';
    }
    if (err.status === 403) return 'You do not have permission to import contacts.';
    if (err.message) return `Import failed: ${err.message}`;
  }
  if (err instanceof Error && err.message) return `Import failed: ${err.message}`;
  return 'Import failed. Please try again.';
}
