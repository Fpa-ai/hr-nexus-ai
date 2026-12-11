'use client';

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  CONTACT_GENDER_LABELS,
  CONTACT_LANGUAGE_LABELS,
  type Contact,
  type ContactGroup,
  type PermissionKey,
} from '@pulsefeedback/shared';
import { apiFetch } from '@/lib/api';
import { ConfirmDialog } from '@/components/contacts/confirm-dialog';
import { ContactFormModal, type ContactInput } from '@/components/contacts/contact-form-modal';
import { GroupsPanel } from '@/components/contacts/groups-panel';
import { errorMessage } from '@/components/contacts/modal';
import { ImportSummary } from '@/components/contacts/import-summary';
import { Pagination } from '@/components/contacts/pagination';
import {
  CONTACTS_SEARCH_MAX_LENGTH,
  INITIAL_CONTACTS_QUERY,
  contactsListReducer,
  fetchContactsPage,
  pageToRecover,
  rangeLabel,
  type ContactsPage,
} from '@/lib/contacts-api';
import {
  exportErrorMessage,
  exportFileName,
  exportIsFiltered,
  fetchContactsCsv,
} from '@/lib/contacts-export';
import {
  csvFileError,
  csvTextError,
  importContactsCsv,
  importErrorMessage,
  type ContactImportResult,
} from '@/lib/contacts-import';

/** Wait this long after the last keystroke before searching. */
const SEARCH_DEBOUNCE_MS = 300;

type ConfirmState = {
  title: string;
  message: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
};

/** Shown in the table wherever a contact has no value for a detail — never a made-up one. */
const EMPTY = '—';

/**
 * "1990-02-28" -> "28 Feb 1990". Built and formatted in UTC so the viewer's timezone
 * can never move the day.
 */
function formatDateOfBirth(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export default function ContactsPage() {
  const [items, setItems] = useState<Contact[]>([]);
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  // What is typed; `query.search` is the debounced value actually sent to the API.
  const [searchInput, setSearchInput] = useState('');
  const [query, dispatch] = useReducer(contactsListReducer, INITIAL_CONTACTS_QUERY);
  const { groupId } = query;
  const setGroupId = useCallback((id: string) => dispatch({ type: 'group', groupId: id }), []);
  // Paging details from the last successful response (not the requested page).
  const [paging, setPaging] = useState<Omit<ContactsPage, 'items'> | null>(null);
  const loadSeq = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<ContactImportResult | null>(null);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [canWrite, setCanWrite] = useState(false);
  // undefined = closed, null = adding, Contact = editing
  const [formContact, setFormContact] = useState<Contact | null | undefined>(undefined);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [targetGroupId, setTargetGroupId] = useState('');
  const [adding, setAdding] = useState(false);

  const groupsById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  // `silent` refreshes after a mutation without flashing the table's loading row.
  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      // Responses can arrive out of order while typing or paging; only the latest counts.
      const seq = ++loadSeq.current;
      if (!opts?.silent) setLoading(true);
      setError(null);
      try {
        const [contacts, groupRes] = await Promise.all([
          fetchContactsPage(query),
          apiFetch<{ items: ContactGroup[] }>('/api/groups'),
        ]);
        if (seq !== loadSeq.current) return;
        const recover = pageToRecover(contacts);
        if (recover !== null) {
          // e.g. the last contact on the final page was deleted: show the new last page.
          dispatch({ type: 'page', page: recover });
          return;
        }
        setItems(contacts.items);
        setPaging({
          page: contacts.page,
          limit: contacts.limit,
          total: contacts.total,
          totalPages: contacts.totalPages,
        });
        setGroups(groupRes.items);
        const visible = new Set(contacts.items.map((c) => c.id));
        setSelected((prev) => new Set([...prev].filter((id) => visible.has(id))));
      } catch (e) {
        if (seq !== loadSeq.current) return;
        setError(e instanceof Error ? e.message : 'Failed to load contacts');
      } finally {
        if (seq === loadSeq.current) setLoading(false);
      }
    },
    [query],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const t = setTimeout(() => dispatch({ type: 'search', value: searchInput }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Permissions come from the existing /api/auth/me payload. If it can't be read,
  // show the controls and let the API's PermissionsGuard be the source of truth.
  useEffect(() => {
    apiFetch<{ permissions: PermissionKey[] }>('/api/auth/me')
      .then((me) => setCanWrite(me.permissions.includes('contacts:write')))
      .catch(() => setCanWrite(true));
  }, []);

  async function onImportFile(file: File) {
    setNotice(null);
    setError(null);
    setImportResult(null);
    const fileProblem = csvFileError(file);
    if (fileProblem) {
      setError(fileProblem);
      return;
    }
    setImporting(true);
    try {
      const csv = await file.text();
      const textProblem = csvTextError(csv);
      if (textProblem) {
        setError(textProblem);
        return;
      }
      setImportResult(await importContactsCsv(csv));
      await load();
    } catch (e) {
      setError(importErrorMessage(e));
    } finally {
      setImporting(false);
    }
  }

  // Exports every contact matching the current search and group, not just this page.
  async function onExport() {
    setError(null);
    setExporting(true);
    try {
      const blob = await fetchContactsCsv(query);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = exportFileName();
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(exportErrorMessage(e));
    } finally {
      setExporting(false);
    }
  }

  // ---- Contact mutations (errors propagate to the modal/dialog that called them) ----

  async function saveContact(input: ContactInput) {
    const editing = formContact;
    if (editing) {
      await apiFetch<Contact>(`/api/contacts/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      });
    } else {
      await apiFetch<Contact>('/api/contacts', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    }
    setFormContact(undefined);
    const savedName = input.name ?? editing?.name ?? 'contact';
    setNotice(editing ? `Updated ${savedName}.` : `Added ${savedName}.`);
    await load({ silent: true });
  }

  function askDeleteContact(c: Contact) {
    setConfirm({
      title: 'Delete contact',
      message: (
        <>
          Delete <strong className="text-ink">{c.name}</strong> ({c.email})? They will also be
          removed from {c.groupIds.length === 1 ? '1 group' : `${c.groupIds.length} groups`}. This
          cannot be undone.
        </>
      ),
      confirmLabel: 'Delete contact',
      onConfirm: async () => {
        await apiFetch(`/api/contacts/${c.id}`, { method: 'DELETE' });
        setConfirm(null);
        setNotice(`Deleted ${c.name}.`);
        await load({ silent: true });
      },
    });
  }

  // ---- Group mutations ----

  async function createGroup(name: string) {
    await apiFetch<ContactGroup>('/api/groups', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
    setNotice(`Created group ${name}.`);
    await load({ silent: true });
  }

  async function renameGroup(id: string, name: string) {
    await apiFetch<ContactGroup>(`/api/groups/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    });
    setNotice(`Renamed group to ${name}.`);
    await load({ silent: true });
  }

  function askDeleteGroup(g: ContactGroup) {
    setConfirm({
      title: 'Delete group',
      message: (
        <>
          Delete <strong className="text-ink">{g.name}</strong>? Its {g.memberCount} member(s)
          stay in your contacts — only the group is removed.
        </>
      ),
      confirmLabel: 'Delete group',
      onConfirm: async () => {
        await apiFetch(`/api/groups/${g.id}`, { method: 'DELETE' });
        setConfirm(null);
        setNotice(`Deleted group ${g.name}.`);
        if (targetGroupId === g.id) setTargetGroupId('');
        // Changing the filter re-runs load via the effect; otherwise refresh directly.
        if (groupId === g.id) setGroupId('');
        else await load({ silent: true });
      },
    });
  }

  async function addSelectedToGroup() {
    const group = groupsById.get(targetGroupId);
    if (!group || selected.size === 0) return;
    setAdding(true);
    setError(null);
    setNotice(null);
    try {
      const contactIds = [...selected];
      await apiFetch<ContactGroup>(`/api/groups/${group.id}/members`, {
        method: 'POST',
        body: JSON.stringify({ contactIds }),
      });
      setSelected(new Set());
      setNotice(`Added ${contactIds.length} contact(s) to ${group.name}.`);
      await load({ silent: true });
    } catch (e) {
      setError(errorMessage(e, 'Failed to add contacts to group'));
    } finally {
      setAdding(false);
    }
  }

  async function removeFromGroup(c: Contact, g: ContactGroup) {
    setError(null);
    setNotice(null);
    try {
      await apiFetch<ContactGroup>(`/api/groups/${g.id}/members/${c.id}`, { method: 'DELETE' });
      setNotice(`Removed ${c.name} from ${g.name}.`);
      await load({ silent: true });
    } catch (e) {
      setError(errorMessage(e, 'Failed to remove contact from group'));
    }
  }

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const allSelected = items.length > 0 && items.every((c) => selected.has(c.id));
  const colCount = canWrite ? 12 : 10;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl tracking-tight text-ink">Contacts</h1>
          <p className="mt-1 text-ink-muted">Employees and groups — CSV import / export.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-secondary disabled:opacity-40"
            onClick={onExport}
            disabled={exporting}
            title={
              exportIsFiltered(query)
                ? 'Exports all contacts matching the current search and group'
                : 'Exports all contacts'
            }
          >
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          <button
            type="button"
            className={`${canWrite ? 'btn btn-secondary' : 'btn btn-primary'} disabled:opacity-40`}
            onClick={() => fileRef.current?.click()}
            disabled={importing}
          >
            {importing ? 'Importing…' : 'Import CSV'}
          </button>
          {canWrite ? (
            <button type="button" className="btn btn-primary" onClick={() => setFormContact(null)}>
              Add contact
            </button>
          ) : null}
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onImportFile(file);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <input
          type="search"
          className="min-w-[220px] flex-1 rounded-xl border border-line bg-bg-elevated px-3 py-2 text-sm"
          placeholder="Search name or email"
          aria-label="Search contacts by name or email"
          maxLength={CONTACTS_SEARCH_MAX_LENGTH}
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <select
          className="rounded-xl border border-line bg-bg-elevated px-3 py-2 text-sm"
          value={groupId}
          onChange={(e) => setGroupId(e.target.value)}
        >
          <option value="">All groups</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name} ({g.memberCount})
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <p className="mt-4 rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">{error}</p>
      ) : null}
      {notice ? (
        <p className="mt-4 rounded-xl border border-line bg-accent-soft px-4 py-2 text-sm">
          {notice}
        </p>
      ) : null}
      {importResult ? (
        <ImportSummary result={importResult} onDismiss={() => setImportResult(null)} />
      ) : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <GroupsPanel
          groups={groups}
          activeGroupId={groupId}
          canWrite={canWrite}
          onSelect={setGroupId}
          onCreate={createGroup}
          onRename={renameGroup}
          onDelete={askDeleteGroup}
        />

        <div>
          {canWrite && selected.size > 0 ? (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-info-soft/60 px-4 py-2 text-sm">
              <span className="font-medium text-ink">{selected.size} selected</span>
              <span className="text-ink-muted">· Add to</span>
              <select
                className="rounded-xl border border-line bg-bg-elevated px-3 py-1.5 text-sm"
                value={targetGroupId}
                onChange={(e) => setTargetGroupId(e.target.value)}
                aria-label="Group to add selected contacts to"
              >
                <option value="">Choose group…</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-primary !h-8"
                onClick={addSelectedToGroup}
                disabled={adding || !targetGroupId}
              >
                {adding ? 'Adding…' : 'Add'}
              </button>
              <button
                type="button"
                className="ml-auto text-xs text-ink-muted hover:text-ink"
                onClick={() => setSelected(new Set())}
              >
                Clear selection
              </button>
            </div>
          ) : null}

          <div className="overflow-x-auto rounded-2xl border border-line bg-bg-elevated">
            <table className="w-full min-w-[80rem] text-left text-sm">
              <thead className="border-b border-line bg-info-soft/60 text-xs uppercase tracking-wide text-ink-muted">
                <tr>
                  {canWrite ? (
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label="Select all contacts"
                        checked={allSelected}
                        disabled={items.length === 0}
                        onChange={() =>
                          setSelected(allSelected ? new Set() : new Set(items.map((c) => c.id)))
                        }
                      />
                    </th>
                  ) : null}
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Email</th>
                  <th className="px-4 py-3 font-medium">Department</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Location</th>
                  <th className="px-4 py-3 font-medium">Timezone</th>
                  <th className="px-4 py-3 font-medium">Gender</th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium">Date of birth</th>
                  <th className="px-4 py-3 font-medium">Language</th>
                  <th className="px-4 py-3 font-medium">Groups</th>
                  {canWrite ? (
                    <th className="px-4 py-3 text-right font-medium">
                      <span className="sr-only">Actions</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={colCount} className="px-4 py-10 text-center text-ink-muted">
                      Loading…
                    </td>
                  </tr>
                ) : error && items.length === 0 ? (
                  <tr>
                    <td colSpan={colCount} className="px-4 py-10 text-center text-ink-muted">
                      Couldn’t load contacts.{' '}
                      <button type="button" className="underline hover:text-ink" onClick={() => void load()}>
                        Try again
                      </button>
                    </td>
                  </tr>
                ) : items.length === 0 && (query.search || groupId) ? (
                  <tr>
                    <td colSpan={colCount} className="px-4 py-10 text-center text-ink-muted">
                      {query.search
                        ? `No contacts match “${query.search}”${groupId ? ' in this group' : ''}.`
                        : 'No contacts in this group yet.'}
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={colCount} className="px-4 py-10 text-center text-ink-muted">
                      No contacts found. Import a CSV with columns name,email,department
                      (optionally designation,timezone,city,country,gender,dateOfBirth,preferredLanguage)
                      {canWrite ? ' or add one manually.' : '.'}
                    </td>
                  </tr>
                ) : (
                  items.map((c) => (
                    <tr key={c.id} className="border-b border-line last:border-0">
                      {canWrite ? (
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            aria-label={`Select ${c.name}`}
                            checked={selected.has(c.id)}
                            onChange={() => toggleSelected(c.id)}
                          />
                        </td>
                      ) : null}
                      <td className="px-4 py-3">
                        <div className="font-medium text-ink">{c.name}</div>
                        <div className="mt-0.5 text-xs text-ink-muted">
                          {c.designation || EMPTY}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-ink-muted">{c.email}</td>
                      <td className="px-4 py-3 text-ink-muted">{c.department || '—'}</td>
                      <td className="px-4 py-3 capitalize text-ink-muted">{c.contactType}</td>
                      <td className="px-4 py-3 text-ink-muted">
                        {[c.city, c.country].filter(Boolean).join(', ') || EMPTY}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-ink-muted">
                        {c.timezone || EMPTY}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-ink-muted">
                        {(c.gender && CONTACT_GENDER_LABELS[c.gender]) || EMPTY}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-ink-muted">
                        {c.dateOfBirth ? formatDateOfBirth(c.dateOfBirth) : EMPTY}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-ink-muted">
                        {(c.preferredLanguage && CONTACT_LANGUAGE_LABELS[c.preferredLanguage]) ||
                          EMPTY}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {c.groupIds.length === 0 ? (
                            <span className="text-ink-muted">—</span>
                          ) : (
                            c.groupIds.map((gid) => {
                              const g = groupsById.get(gid);
                              if (!g) return null;
                              return (
                                <span
                                  key={gid}
                                  className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-xs text-ink"
                                >
                                  {g.name}
                                  {canWrite ? (
                                    <button
                                      type="button"
                                      className="leading-none text-ink-muted hover:text-ink"
                                      aria-label={`Remove ${c.name} from ${g.name}`}
                                      title={`Remove from ${g.name}`}
                                      onClick={() => void removeFromGroup(c, g)}
                                    >
                                      ×
                                    </button>
                                  ) : null}
                                </span>
                              );
                            })
                          )}
                        </div>
                      </td>
                      {canWrite ? (
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <button
                            type="button"
                            className="rounded-lg px-2 py-1 text-xs text-ink-muted hover:bg-info-soft hover:text-ink"
                            onClick={() => setFormContact(c)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="rounded-lg px-2 py-1 text-xs text-red-700 hover:bg-warn-soft"
                            onClick={() => askDeleteContact(c)}
                          >
                            Delete
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {paging && paging.total > 0 ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-muted">
              <p aria-live="polite">
                {rangeLabel({ ...paging, items })} · Page {paging.page} of {paging.totalPages}
              </p>
              <Pagination
                page={paging.page}
                totalPages={paging.totalPages}
                disabled={loading}
                onChange={(p) => dispatch({ type: 'page', page: p })}
              />
            </div>
          ) : null}
        </div>
      </div>

      {formContact !== undefined ? (
        <ContactFormModal
          contact={formContact}
          onClose={() => setFormContact(undefined)}
          onSubmit={saveContact}
        />
      ) : null}

      {confirm ? (
        <ConfirmDialog
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.confirmLabel}
          onConfirm={confirm.onConfirm}
          onClose={() => setConfirm(null)}
        />
      ) : null}
    </div>
  );
}
