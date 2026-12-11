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
export type GrantResource = 'org' | 'users' | 'roles' | 'contacts' | 'sessions' | 'programs' | 'templates' | 'reports' | 'ai';
/**
 * standard  — ordinary capability.
 * sensitive — people data, exports or outward/irreversible actions.
 * protected — governance / Owner-level (changes who can do what). UI hint: never added by
 *             group selection. Classification is a placeholder pending the product spec.
 */
export type GrantSensitivity = 'standard' | 'sensitive' | 'protected';
export interface GrantDef {
    key: string;
    resource: GrantResource;
    action: string;
    name: string;
    description: string;
    sensitivity: GrantSensitivity;
}
export declare const GRANT_RESOURCE_LABELS: Record<GrantResource, string>;
/** Spec areas with no confirmed permission keys yet. */
export declare const UNREGISTERED_GRANT_AREAS: readonly ["Knowledge Base", "Settings & guardrails"];
export declare const GRANT_REGISTRY: readonly GrantDef[];
export declare const GRANT_KEYS: readonly string[];
export declare function isGrantKey(value: unknown): value is string;
/** Drops unknown keys and duplicates, preserving registry order. */
export declare function normalizeGrants(keys: Iterable<string>): string[];
export declare const REGISTRY_VERSION: string;
export type RoleProfileKey = 'owner' | 'admin' | 'hr-people-manager' | 'manager' | 'analyst' | 'facilitator' | 'viewer' | 'custom-role';
export interface RoleProfileDef {
    profileKey: RoleProfileKey;
    name: string;
    description: string;
    /** `template` = a pattern for roles users define themselves; not a role in its own right. */
    kind: 'system' | 'template';
    /**
     * Name of the pre-existing legacy role this profile is linked to, by EXACT name only.
     * Profiles without one have no legacy role, no users and are not assignable.
     */
    legacyRoleName?: 'Admin' | 'Analyst';
}
export declare const ROLE_PROFILE_DEFS: readonly RoleProfileDef[];
export declare function getRoleProfileDef(profileKey: string): RoleProfileDef | undefined;
export interface LegacyRoleSummary {
    id: string;
    name: string;
    /** Legacy `PermissionKey` values — the access the API actually enforces today. */
    permissions: string[];
    /** Real count of users in this organization whose roleId is this role. */
    userCount: number;
}
export interface RoleProfileConfig {
    grants: string[];
    version: number;
    updatedAt: string;
}
export interface RoleProfileItem {
    profileKey: RoleProfileKey;
    name: string;
    description: string;
    kind: 'system' | 'template';
    /** Linked pre-existing role (read-only context), or null when no legacy role exists. */
    legacyRole: LegacyRoleSummary | null;
    /** Saved granular configuration, or null if never configured. NOT enforced by the API yet. */
    config: RoleProfileConfig | null;
    /** True only when users can currently be assigned via the legacy role. */
    assignable: boolean;
    /** Real user count where a legacy role is linked; null (unavailable) otherwise. */
    userCount: number | null;
    editable: boolean;
    readOnlyReason: string | null;
}
export interface RoleProfilesResponse {
    registryVersion: string;
    items: RoleProfileItem[];
    /** Existing roles not linked to any profile (e.g. Employee), shown for transparency. */
    unlinkedLegacyRoles: LegacyRoleSummary[];
}
export interface UpdateRoleGrantsInput {
    grants: string[];
    /** 0 when the profile has never been saved; otherwise the version last loaded. */
    expectedVersion: number;
}
/** Name rules shared by the API (authoritative) and the dashboard (UX only). */
export declare const CUSTOM_ROLE_NAME_MIN = 2;
export declare const CUSTOM_ROLE_NAME_MAX = 50;
export declare const CUSTOM_ROLE_DESCRIPTION_MAX = 500;
export declare const CUSTOM_ROLE_NAME_PATTERN: RegExp;
/** Collapses whitespace so "Team  Lead " and "Team Lead" are the same name. */
export declare function normalizeRoleName(name: string): string;
export interface CustomRoleItem {
    id: string;
    name: string;
    description: string;
    /** Granular grants. Configuration only — a custom role adds NO legacy API permissions. */
    grants: string[];
    version: number;
    userCount: number;
    createdAt: string;
    updatedAt: string;
    editable: boolean;
    editBlockedReason: string | null;
    deletable: boolean;
    deleteBlockedReason: string | null;
}
export interface CustomRolesResponse {
    registryVersion: string;
    items: CustomRoleItem[];
    /** Grants the caller may delegate (their own role's configured grants). Others are locked. */
    delegableGrants: string[];
    canCreate: boolean;
    createBlockedReason: string | null;
}
export interface CreateCustomRoleInput {
    name: string;
    description: string;
    grants: string[];
}
export interface UpdateCustomRoleInput {
    name: string;
    description: string;
    grants: string[];
    /** The `version` last loaded by the client. */
    expectedVersion: number;
}
export interface AssignableRole {
    id: string;
    name: string;
    kind: 'system' | 'custom';
}
/**
 * The ONLY granular grants that take effect, and only for CUSTOM roles. Each is a 1:1 match with a
 * legacy key that guards exactly the same operation (docs/rbac-legacy-mapping.md, "Exact" table).
 * Every other grant is stored configuration and confers no access. Do not add an entry here
 * without resolving its row in that document (Partial / Ambiguous rows are deliberately absent).
 * System roles (Admin, Analyst, Employee, Owner) are NOT affected by this table.
 */
export declare const EXACT_GRANT_TO_LEGACY: Readonly<Record<string, string>>;
/** Legacy permissions a custom role's grants currently confer (exact mappings only). */
export declare function legacyPermissionsForGrants(grants: Iterable<string>): string[];
/** What a grant that currently "takes effect" actually unlocks (verified against the controllers). */
export interface EnforcedCapability {
    legacyKey: string;
    routes: string[];
}
export declare const ENFORCED_CAPABILITIES: Readonly<Record<string, EnforcedCapability>>;
/** Per-grant status for a role editor: configured vs actually enforced vs stored-only. */
export declare function classifyGrants(grants: Iterable<string>): {
    effective: string[];
    unmapped: string[];
};
