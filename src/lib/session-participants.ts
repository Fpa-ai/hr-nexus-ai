import type { Contact, FeedbackSession } from '@pulsefeedback/shared';

/**
 * The API returns each contact's employee login account as `userId` (a User id, never the
 * contact id): the stored link, or the user in the same organisation with the same email.
 * The shared Contact type predates the field.
 */
export type LinkedContact = Contact & { userId?: string | null };

/** Selected contacts with no user account; they are not assigned the session on launch. */
export function unlinkedContacts(contacts: Contact[]): Contact[] {
  return contacts.filter((c) => !(c as LinkedContact).userId);
}

/**
 * Who a launched session was assigned to. S4 saves contact ids (`participantIds`); launch
 * resolves them to user ids, and `participantCount` is the number of employees assigned,
 * which is also what board progress divides by.
 */
export function launchAssignmentSummary(
  session: Pick<FeedbackSession, 'participantIds' | 'participantCount'>,
): { text: string; warn: boolean } {
  const selected = session.participantIds.length;
  const assigned = session.participantCount;
  const people = (n: number) => `${n} ${n === 1 ? 'employee' : 'employees'}`;
  if (assigned === 0) {
    return {
      text: 'No selected participant has a user account, so nobody was assigned this session.',
      warn: true,
    };
  }
  if (assigned >= selected) return { text: `Assigned to ${people(assigned)}.`, warn: false };
  // Fewer than selected: some contacts have no account here, or two contacts are one person.
  return {
    text:
      `Assigned to ${people(assigned)} from ${selected} selected contacts. ` +
      'Contacts without a user account in this organisation are not assigned.',
    warn: true,
  };
}
