import {
  ENFORCED_CAPABILITIES,
  GRANT_REGISTRY,
  normalizeGrants,
  type EnforcedCapability,
  type GrantDef,
} from '@pulsefeedback/shared';

export interface EffectiveEntry {
  grant: GrantDef;
  capability: EnforcedCapability;
}

export interface AccessSummary {
  /** Everything the manager selected and saved. */
  configured: GrantDef[];
  /** Selected grants that currently unlock real API operations (verified exact mappings). */
  effective: EffectiveEntry[];
  /** Selected grants that are stored but unlock nothing yet. */
  storedOnly: GrantDef[];
}

/**
 * Splits a custom role's selected grants into "configured", "effective" and "stored only". Pure and
 * driven by the same shared table the API uses to compute permissions, so the screen cannot claim
 * access the backend does not enforce.
 */
export function summarizeAccess(grants: readonly string[]): AccessSummary {
  const keys = normalizeGrants(grants);
  const byKey = new Map(GRANT_REGISTRY.map((g) => [g.key, g]));
  const configured = keys.map((k) => byKey.get(k)).filter((g): g is GrantDef => !!g);
  const effective: EffectiveEntry[] = [];
  const storedOnly: GrantDef[] = [];
  for (const grant of configured) {
    const capability = ENFORCED_CAPABILITIES[grant.key];
    if (capability) effective.push({ grant, capability });
    else storedOnly.push(grant);
  }
  return { configured, effective, storedOnly };
}
