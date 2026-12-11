"use strict";
/**
 * Canonical granular permission registry + role profile definitions (Roles & Permissions, Stage 4).
 *
 * IDENTICAL COPIES live in hr-nexus-ai-be/shared/src and hr-nexus-ai-dashboard-fe/shared/src.
 * Edit both together; the API returns REGISTRY_VERSION so the dashboard can detect a mismatch.
 *
 * COMPATIBILITY — these "grants" are CONFIGURATION ONLY at this stage. They are stored separately
 * from the legacy `PermissionKey` list (`roles.permissions`, e.g. `roles:write`) which remains the
 * only thing the API enforces. No legacy-to-granular mapping is applied anywhere; see
 * docs/rbac-legacy-mapping.md for the proposed (unapproved) table reserved for Stage 6.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.ENFORCED_CAPABILITIES = exports.EXACT_GRANT_TO_LEGACY = exports.CUSTOM_ROLE_NAME_PATTERN = exports.CUSTOM_ROLE_DESCRIPTION_MAX = exports.CUSTOM_ROLE_NAME_MAX = exports.CUSTOM_ROLE_NAME_MIN = exports.ROLE_PROFILE_DEFS = exports.REGISTRY_VERSION = exports.GRANT_KEYS = exports.GRANT_REGISTRY = exports.UNREGISTERED_GRANT_AREAS = exports.GRANT_RESOURCE_LABELS = void 0;
exports.isGrantKey = isGrantKey;
exports.normalizeGrants = normalizeGrants;
exports.getRoleProfileDef = getRoleProfileDef;
exports.normalizeRoleName = normalizeRoleName;
exports.legacyPermissionsForGrants = legacyPermissionsForGrants;
exports.classifyGrants = classifyGrants;
exports.GRANT_RESOURCE_LABELS = {
    org: 'Organization',
    users: 'Users',
    roles: 'Roles',
    contacts: 'Contacts',
    sessions: 'Sessions',
    programs: 'Programs',
    templates: 'Templates',
    reports: 'Reports',
    ai: 'AI Assistant',
};
/** Spec areas with no confirmed permission keys yet. */
exports.UNREGISTERED_GRANT_AREAS = ['Knowledge Base', 'Settings & guardrails'];
function def(resource, action, name, description, sensitivity = 'standard') {
    return { key: `${resource}.${action}`, resource, action, name, description, sensitivity };
}
exports.GRANT_REGISTRY = [
    def('org', 'read', 'View organization', 'See organization profile and settings.'),
    def('org', 'update', 'Update organization', 'Change organization profile and settings.', 'protected'),
    def('users', 'read', 'View users', 'See the list of users and their roles.'),
    def('users', 'invite', 'Invite users', 'Send invitations to join the organization.', 'sensitive'),
    def('users', 'update', 'Update users', 'Edit user details.', 'sensitive'),
    def('users', 'deactivate', 'Deactivate users', 'Remove a user’s access to the organization.', 'protected'),
    def('roles', 'read', 'View roles', 'See roles and their permissions.'),
    def('roles', 'create', 'Create roles', 'Define new custom roles.', 'protected'),
    def('roles', 'update', 'Update roles', 'Change the permissions of a role.', 'protected'),
    def('roles', 'assign', 'Assign roles', 'Assign roles to users.', 'protected'),
    def('roles', 'delete', 'Delete roles', 'Delete custom roles.', 'protected'),
    def('contacts', 'read', 'View contacts', 'See contacts and groups.'),
    def('contacts', 'create', 'Create contacts', 'Add new contacts.'),
    def('contacts', 'update', 'Update contacts', 'Edit existing contacts.'),
    def('contacts', 'import', 'Import contacts', 'Bulk-import contacts from a file.', 'sensitive'),
    def('contacts', 'export', 'Export contacts', 'Download contact data.', 'sensitive'),
    def('sessions', 'read', 'View sessions', 'See sessions and their progress.'),
    def('sessions', 'create', 'Create sessions', 'Create new sessions.'),
    def('sessions', 'update', 'Update sessions', 'Edit session setup.'),
    def('sessions', 'launch', 'Launch sessions', 'Start a session and invite participants.', 'sensitive'),
    def('sessions', 'archive', 'Archive sessions', 'Archive completed sessions.', 'sensitive'),
    def('programs', 'read', 'View programs', 'See programs.'),
    def('programs', 'create', 'Create programs', 'Create new programs.'),
    def('programs', 'update', 'Update programs', 'Edit existing programs.'),
    def('templates', 'read', 'View templates', 'See session templates.'),
    def('templates', 'create', 'Create templates', 'Create new templates.'),
    def('templates', 'update', 'Update templates', 'Edit existing templates.'),
    def('templates', 'publish', 'Publish templates', 'Make templates available to the organization.', 'sensitive'),
    def('reports', 'read', 'View reports', 'See reports and insights.'),
    def('reports', 'export', 'Export reports', 'Download report data.', 'sensitive'),
    def('ai', 'use', 'Use AI Assistant', 'Use the AI assistant.'),
];
exports.GRANT_KEYS = exports.GRANT_REGISTRY.map((g) => g.key);
const GRANT_KEY_SET = new Set(exports.GRANT_KEYS);
function isGrantKey(value) {
    return typeof value === 'string' && GRANT_KEY_SET.has(value);
}
/** Drops unknown keys and duplicates, preserving registry order. */
function normalizeGrants(keys) {
    const set = new Set(keys);
    return exports.GRANT_KEYS.filter((k) => set.has(k));
}
/** FNV-1a over the key list — changes whenever a key is added, removed or renamed. */
function fnv1a(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
}
exports.REGISTRY_VERSION = fnv1a(exports.GRANT_KEYS.join('|'));
exports.ROLE_PROFILE_DEFS = [
    {
        profileKey: 'owner',
        name: 'Owner',
        description: 'Full control of the organization, including billing, security and ownership transfer.',
        kind: 'system',
    },
    {
        profileKey: 'admin',
        name: 'Admin',
        description: 'Manages organization settings, users and roles day to day, without billing control.',
        kind: 'system',
        legacyRoleName: 'Admin',
    },
    {
        profileKey: 'hr-people-manager',
        name: 'HR / People Manager',
        description: 'Runs listening programs, campaigns and sessions across the people function.',
        kind: 'system',
    },
    {
        profileKey: 'manager',
        name: 'Manager',
        description: 'Views results and follows up on feedback for their own team.',
        kind: 'system',
    },
    {
        profileKey: 'analyst',
        name: 'Analyst',
        description: 'Explores reports and insights and exports data, with no session administration.',
        kind: 'system',
        legacyRoleName: 'Analyst',
    },
    {
        profileKey: 'facilitator',
        name: 'Facilitator',
        description: 'Prepares and conducts sessions and one-on-ones, and works with their contacts.',
        kind: 'system',
    },
    {
        profileKey: 'viewer',
        name: 'Viewer',
        description: 'Read-only access to shared dashboards and reports.',
        kind: 'system',
    },
    {
        profileKey: 'custom-role',
        name: 'Custom Role',
        description: 'A role you define yourself by choosing exactly which permissions it includes.',
        kind: 'template',
    },
];
function getRoleProfileDef(profileKey) {
    return exports.ROLE_PROFILE_DEFS.find((p) => p.profileKey === profileKey);
}
// ---- Custom roles (Stage 5) -----------------------------------------------------------------
/** Name rules shared by the API (authoritative) and the dashboard (UX only). */
exports.CUSTOM_ROLE_NAME_MIN = 2;
exports.CUSTOM_ROLE_NAME_MAX = 50;
exports.CUSTOM_ROLE_DESCRIPTION_MAX = 500;
exports.CUSTOM_ROLE_NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} _\-&.'/()]*$/u;
/** Collapses whitespace so "Team  Lead " and "Team Lead" are the same name. */
function normalizeRoleName(name) {
    return name.trim().replace(/\s+/g, ' ');
}
// ---- Enforcement for custom roles (Stage 6) -------------------------------------------------
/**
 * The ONLY granular grants that take effect, and only for CUSTOM roles. Each is a 1:1 match with a
 * legacy key that guards exactly the same operation (docs/rbac-legacy-mapping.md, "Exact" table).
 * Every other grant is stored configuration and confers no access. Do not add an entry here
 * without resolving its row in that document (Partial / Ambiguous rows are deliberately absent).
 * System roles (Admin, Analyst, Employee, Owner) are NOT affected by this table.
 */
exports.EXACT_GRANT_TO_LEGACY = {
    'users.read': 'users:read',
    'roles.read': 'roles:read',
    'contacts.import': 'contacts:import',
    'sessions.launch': 'sessions:launch',
    'templates.read': 'templates:read',
    'ai.use': 'ai:use',
};
/** Legacy permissions a custom role's grants currently confer (exact mappings only). */
function legacyPermissionsForGrants(grants) {
    const out = new Set();
    for (const g of grants) {
        const legacy = exports.EXACT_GRANT_TO_LEGACY[g];
        if (legacy)
            out.add(legacy);
    }
    return [...out];
}
exports.ENFORCED_CAPABILITIES = {
    'users.read': { legacyKey: 'users:read', routes: ['GET /api/users'] },
    'roles.read': {
        legacyKey: 'roles:read',
        routes: ['GET /api/roles', 'GET /api/roles/profiles', 'GET /api/roles/custom'],
    },
    'contacts.import': { legacyKey: 'contacts:import', routes: ['POST /api/contacts/import'] },
    'sessions.launch': { legacyKey: 'sessions:launch', routes: ['POST /api/sessions/:id/launch'] },
    'templates.read': {
        legacyKey: 'templates:read',
        routes: ['GET /api/report-templates', 'GET /api/session-templates'],
    },
    'ai.use': {
        legacyKey: 'ai:use',
        routes: [
            'GET /api/ai/knowledge',
            'POST /api/ai/session-topics',
            'POST /api/ai/session-chat',
            'POST /api/ai/assistant-chat',
        ],
    },
};
/** Per-grant status for a role editor: configured vs actually enforced vs stored-only. */
function classifyGrants(grants) {
    const effective = [];
    const unmapped = [];
    for (const g of normalizeGrants(grants)) {
        (exports.EXACT_GRANT_TO_LEGACY[g] ? effective : unmapped).push(g);
    }
    return { effective, unmapped };
}
