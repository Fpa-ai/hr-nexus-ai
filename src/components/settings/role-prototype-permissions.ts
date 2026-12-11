import { ALL_PERMISSION_KEYS, normalizeSelection } from '@/lib/permission-registry';

/**
 * SUGGESTED STARTING SELECTIONS — not stored anywhere and not read from the API.
 * Offered only for a profile that has never been configured, via an explicit "Use suggested
 * selection" action; nothing is saved until the user presses Save. They are illustrative
 * product suggestions, not effective permissions. Custom Role has none (it must never inherit
 * Owner-level permissions).
 */
const SUGGESTED: Record<string, string[]> = {
  owner: [...ALL_PERMISSION_KEYS],
  admin: ALL_PERMISSION_KEYS.filter((k) => k !== 'roles.delete'),
  'hr-people-manager': [
    'org.read', 'users.read', 'roles.read',
    'contacts.read', 'contacts.create', 'contacts.update', 'contacts.import', 'contacts.export',
    'sessions.read', 'sessions.create', 'sessions.update', 'sessions.launch', 'sessions.archive',
    'programs.read', 'programs.create', 'programs.update',
    'templates.read', 'templates.create', 'templates.update', 'templates.publish',
    'reports.read', 'reports.export', 'ai.use',
  ],
  manager: [
    'org.read', 'users.read', 'contacts.read',
    'sessions.read', 'sessions.create', 'sessions.update',
    'programs.read', 'templates.read', 'reports.read', 'ai.use',
  ],
  analyst: [
    'org.read', 'contacts.read', 'sessions.read', 'programs.read',
    'templates.read', 'reports.read', 'reports.export', 'ai.use',
  ],
  facilitator: [
    'org.read', 'contacts.read',
    'sessions.read', 'sessions.create', 'sessions.update', 'sessions.launch',
    'programs.read', 'templates.read', 'ai.use',
  ],
  viewer: ['org.read', 'sessions.read', 'programs.read', 'reports.read'],
  'custom-role': [],
};

export function suggestedPermissionsFor(profileKey: string): string[] {
  return normalizeSelection(SUGGESTED[profileKey] ?? []);
}
