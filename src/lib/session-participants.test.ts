import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Contact, FeedbackSession } from '@pulsefeedback/shared';
import { describe, expect, it } from 'vitest';
import { selectedContacts, withContacts } from './contacts-api';
import {
  launchAssignmentSummary,
  unlinkedContacts,
  type LinkedContact,
} from './session-participants';

const contact = (o: Partial<LinkedContact> & { id: string }): LinkedContact =>
  ({
    orgId: 'org-a',
    name: o.id,
    email: `${o.id}@a.io`,
    userId: null,
    ...o,
  }) as LinkedContact;

type User = { id: string; orgId: string; email: string };

/**
 * A fake backend following the API's rules: contacts and users are scoped to the signed-in
 * org; a contact's account is its stored link (if that user is in the org) or the same-org
 * user with its email; S4 saves contact ids; launch assigns the resolved user ids, once each.
 */
function fakeApi(contacts: LinkedContact[], users: User[], signedInOrg = 'org-a') {
  const accountOf = (c: LinkedContact) => {
    const inOrg = users.filter((u) => u.orgId === signedInOrg);
    return (
      inOrg.find((u) => u.id === c.userId)?.id ??
      inOrg.find((u) => u.email === c.email.toLowerCase())?.id ??
      null
    );
  };
  const lookup = (ids: string[]): LinkedContact[] =>
    contacts
      .filter((c) => c.orgId === signedInOrg && ids.includes(c.id))
      .map((c) => ({ ...c, userId: accountOf(c) }));
  const session = {
    participantIds: [] as string[],
    assignedUserIds: [] as string[],
  };
  return {
    lookup,
    saveParticipants(ids: string[]) {
      session.participantIds = ids;
    },
    launch(): Pick<FeedbackSession, 'participantIds' | 'participantCount'> {
      const userIds = lookup(session.participantIds).map((c) => c.userId);
      session.assignedUserIds = [...new Set(userIds.filter((u): u is string => !!u))];
      return {
        participantIds: session.participantIds,
        participantCount: session.assignedUserIds.length,
      };
    },
    /** GET /api/me/assignments for an employee: matches on user id. */
    assignedTo: (userId: string) => session.assignedUserIds.includes(userId),
  };
}

const users: User[] = [
  { id: 'user-asha', orgId: 'org-a', email: 'asha@a.io' },
  { id: 'user-ravi', orgId: 'org-a', email: 'ravi.login@a.io' },
  { id: 'user-meera-b', orgId: 'org-b', email: 'meera@a.io' },
];
const directory = [
  contact({ id: 'c-asha', email: 'asha@a.io' }),
  contact({ id: 'c-ravi', email: 'ravi@a.io', userId: 'user-ravi' }),
  contact({ id: 'c-nobody' }),
  contact({ id: 'c-meera', email: 'meera@a.io' }),
  contact({ id: 'c-spoof', userId: 'user-meera-b' }),
  contact({ id: 'c-org-b', orgId: 'org-b', email: 'asha@a.io' }),
];

describe('unlinkedContacts', () => {
  it('returns the contacts with no user account', () => {
    const people = [contact({ id: 'a', userId: 'u1' }), contact({ id: 'b' })];
    expect(unlinkedContacts(people).map((c) => c.id)).toEqual(['b']);
  });

  it('treats a contact without the field as unlinked', () => {
    const bare: Contact = { ...contact({ id: 'x' }) };
    delete (bare as LinkedContact).userId;
    expect(unlinkedContacts([bare])).toHaveLength(1);
  });
});

describe('launchAssignmentSummary', () => {
  const launched = (selected: number, assigned: number) => ({
    participantIds: Array.from({ length: selected }, (_, i) => `c${i}`),
    participantCount: assigned,
  });

  it('confirms when everyone selected was assigned', () => {
    expect(launchAssignmentSummary(launched(3, 3))).toEqual({
      text: 'Assigned to 3 employees.',
      warn: false,
    });
    expect(launchAssignmentSummary(launched(1, 1)).text).toBe('Assigned to 1 employee.');
  });

  it('warns when some selected contacts were not assigned', () => {
    expect(launchAssignmentSummary(launched(5, 2))).toEqual({
      text:
        'Assigned to 2 employees from 5 selected contacts. ' +
        'Contacts without a user account in this organisation are not assigned.',
      warn: true,
    });
  });

  it('warns when nobody was assigned', () => {
    expect(launchAssignmentSummary(launched(2, 0))).toMatchObject({
      warn: true,
    });
    expect(launchAssignmentSummary(launched(2, 0)).text).toMatch(/nobody was assigned/);
  });
});

describe('S4 selection → launch → My Assignments', () => {
  it('saves contact ids, assigns the matching same-org employees, and reports the rest', () => {
    const api = fakeApi(directory, users);
    const selected = new Set(directory.map((c) => c.id));
    const known = withContacts(new Map(), api.lookup([...selected]));

    // The S4 note lists who will not be assigned; org B's contact is never returned.
    const people = selectedContacts(selected, known);
    expect(people.map((c) => c.id)).not.toContain('c-org-b');
    expect(unlinkedContacts(people).map((c) => c.id)).toEqual(['c-meera', 'c-nobody', 'c-spoof']);

    api.saveParticipants([...selected]);
    const session = api.launch();
    expect(session.participantIds).toEqual(directory.map((c) => c.id));
    expect(session.participantCount).toBe(2);
    expect(launchAssignmentSummary(session).warn).toBe(true);

    expect(api.assignedTo('user-asha')).toBe(true);
    expect(api.assignedTo('user-ravi')).toBe(true);
    expect(api.assignedTo('user-meera-b')).toBe(false);
    expect(api.assignedTo('c-asha')).toBe(false);
  });

  it('two contacts for the same employee count once', () => {
    const alias = contact({
      id: 'c-asha-alias',
      email: 'asha@x.io',
      userId: 'user-asha',
    });
    const api = fakeApi([...directory, alias], users);
    api.saveParticipants(['c-asha', 'c-asha-alias']);
    expect(launchAssignmentSummary(api.launch()).text).toBe(
      'Assigned to 1 employee from 2 selected contacts. ' +
        'Contacts without a user account in this organisation are not assigned.',
    );
  });
});

describe('session wizard wiring', () => {
  const page = readFileSync(
    join(__dirname, '../app/(app)/sessions/create/[id]/[step]/page.tsx'),
    'utf8',
  );

  it('S4 continues with the selected contact ids and flags unlinked contacts', () => {
    expect(page).toContain('onContinue([...selected])');
    expect(page).toContain('onContinue={(participantIds) => continueNext({ participantIds })}');
    expect(page).toContain('unlinkedContacts(selectedPeople)');
  });

  it('the launch confirmation shows who was assigned', () => {
    expect(page).toContain('launchAssignmentSummary(session)');
    expect(page).toContain('{assignment.text}');
  });
});
