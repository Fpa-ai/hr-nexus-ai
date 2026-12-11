import { describe, expect, it } from 'vitest';
import {
  buildCampaignPayload,
  CAMPAIGN_TYPE_OPTIONS,
  CADENCES,
  reconcileTemplateId,
  recurrenceEndToIso,
  todayLocalDate,
  validateCampaignForm,
  type CampaignFormValues,
} from './campaign-form';

const base: CampaignFormValues = {
  title: 'Pulse',
  type: 'independent',
  objective: 'Understand engagement',
  background: '',
  targetAudience: '',
  intendedDecision: '',
  cadence: 'monthly',
  recurrenceEndDate: '2099-12-31',
  linkedSteps: ['Culture survey', '', 'Interview'],
  masterPrompt: 'Understand satisfaction and gather culture suggestions',
  sessionType: 'survey',
  sessionCount: 2,
  sessionNames: ['Onboarding survey', 'Manager 1:1'],
  sessionTemplateId: '',
};

describe('type options', () => {
  it('offers exactly the three existing types', () => {
    expect(CAMPAIGN_TYPE_OPTIONS.map((o) => o.type)).toEqual(['independent', 'linked', 'recurring']);
  });
});

describe('validateCampaignForm', () => {
  it('accepts valid independent, linked and recurring forms', () => {
    expect(validateCampaignForm(base)).toBeNull();
    expect(validateCampaignForm({ ...base, type: 'linked' })).toBeNull();
    expect(validateCampaignForm({ ...base, type: 'recurring', sessionNames: [''] })).toBeNull();
  });

  it('does not require session names or linked steps for other types', () => {
    expect(validateCampaignForm({ ...base, type: 'linked', sessionNames: ['', ''] })).toBeNull();
    expect(validateCampaignForm({ ...base, type: 'recurring', linkedSteps: ['', ''] })).toBeNull();
  });

  it('rejects blank independent names, bad counts, blank title/objective, bad cadence', () => {
    expect(validateCampaignForm({ ...base, sessionNames: ['A', ' '] })).toMatch(/name/);
    expect(validateCampaignForm({ ...base, sessionCount: 13, sessionNames: Array(13).fill('x') })).toMatch(/between/);
    expect(validateCampaignForm({ ...base, title: ' ' })).toMatch(/Title/);
    expect(validateCampaignForm({ ...base, objective: '' })).toMatch(/objective/);
    expect(validateCampaignForm({ ...base, type: 'recurring', cadence: 'hourly' })).toMatch(/repeats/);
    // daily was offered before the cadence set was fixed to weekly/monthly/quarterly
    expect(validateCampaignForm({ ...base, type: 'recurring', cadence: 'daily' })).toMatch(/repeats/);
  });

  it('linked: requires a non-blank Master Prompt within the 4000-char limit', () => {
    expect(validateCampaignForm({ ...base, type: 'linked', masterPrompt: '' })).toMatch(/Master Prompt/);
    expect(validateCampaignForm({ ...base, type: 'linked', masterPrompt: ' \n\t ' })).toMatch(/Master Prompt/);
    expect(validateCampaignForm({ ...base, type: 'linked', masterPrompt: 'x'.repeat(4000) })).toBeNull();
    expect(validateCampaignForm({ ...base, type: 'linked', masterPrompt: 'x'.repeat(4001) })).toMatch(/4000/);
  });

  it('linked: requires at least one named step, since Step 1 is what AI drafts', () => {
    expect(validateCampaignForm({ ...base, type: 'linked', linkedSteps: ['', '  '] })).toMatch(/at least one step/);
    expect(validateCampaignForm({ ...base, type: 'linked', linkedSteps: [] })).toMatch(/at least one step/);
    expect(validateCampaignForm({ ...base, type: 'linked', linkedSteps: ['', 'Only step'] })).toBeNull();
  });

  it('does not require a Master Prompt for independent or recurring', () => {
    expect(validateCampaignForm({ ...base, type: 'independent', masterPrompt: '' })).toBeNull();
    expect(validateCampaignForm({ ...base, type: 'recurring', masterPrompt: '' })).toBeNull();
  });
});

describe('buildCampaignPayload', () => {
  it('independent: sends session titles, no linkedSequence/cadence', () => {
    const p = buildCampaignPayload(base);
    expect(p.type).toBe('independent');
    expect(p.sessionTitles).toEqual(['Onboarding survey', 'Manager 1:1']);
    expect(p.linkedSequence).toBeUndefined();
    expect(p.cadence).toBeNull();
    expect(p.recurrenceEndAt).toBeNull();
    expect(p.recurringMode).toBeNull();
  });

  it('linked: sends ordered steps with blanks dropped, no session titles', () => {
    const p = buildCampaignPayload({ ...base, type: 'linked' });
    expect(p.linkedSequence).toEqual([
      { id: 'step1', title: 'Culture survey', order: 1 },
      { id: 'step2', title: 'Interview', order: 2 },
    ]);
    expect(p.sessionTitles).toBeUndefined();
    expect(p.cadence).toBeNull();
    expect(p.recurrenceEndAt).toBeNull();
    expect(p.masterPrompt).toBe('Understand satisfaction and gather culture suggestions');
  });

  it('only linked sends masterPrompt', () => {
    expect(buildCampaignPayload(base).masterPrompt).toBeUndefined();
    expect(buildCampaignPayload({ ...base, type: 'recurring' }).masterPrompt).toBeUndefined();
  });

  it('recurring: sends cadence and unlinked mode only', () => {
    const p = buildCampaignPayload({ ...base, type: 'recurring', cadence: 'weekly' });
    expect(p.cadence).toBe('weekly');
    expect(p.recurrenceEndAt).toBe(recurrenceEndToIso('2099-12-31'));
    expect(p.recurringMode).toBe('unlinked');
    expect(p.linkedSequence).toBeUndefined();
    expect(p.sessionTitles).toBeUndefined();
  });
});

describe('recurrence', () => {
  const recurring = { ...base, type: 'recurring' as const };
  const noon = new Date(2026, 5, 15, 12, 0, 0).getTime(); // 15 Jun 2026, local noon

  it('offers exactly weekly, monthly and quarterly', () => {
    expect([...CADENCES]).toEqual(['weekly', 'monthly', 'quarterly']);
  });

  it.each(['weekly', 'monthly', 'quarterly'])('accepts %s and sends it with the end date', (cadence) => {
    const v = { ...recurring, cadence, recurrenceEndDate: '2026-12-31' };
    expect(validateCampaignForm(v, noon)).toBeNull();
    const p = buildCampaignPayload(v);
    expect(p.cadence).toBe(cadence);
    expect(p.recurrenceEndAt).toBe(new Date(2026, 11, 31, 23, 59, 59, 999).toISOString());
  });

  it('requires an end date for recurring', () => {
    expect(validateCampaignForm({ ...recurring, recurrenceEndDate: '' }, noon)).toMatch(/ends/);
  });

  it('rejects an end date in the past or that is not a real day, accepts today', () => {
    expect(validateCampaignForm({ ...recurring, recurrenceEndDate: '2026-06-14' }, noon)).toMatch(/today or later/);
    expect(validateCampaignForm({ ...recurring, recurrenceEndDate: '2026-02-31' }, noon)).toMatch(/not a valid/);
    expect(validateCampaignForm({ ...recurring, recurrenceEndDate: 'soon' }, noon)).toMatch(/not a valid/);
    expect(validateCampaignForm({ ...recurring, recurrenceEndDate: '2026-06-15' }, noon)).toBeNull();
  });

  it('ignores recurrence fields for independent and linked', () => {
    for (const type of ['independent', 'linked'] as const) {
      const v = { ...base, type, recurrenceEndDate: '' };
      expect(validateCampaignForm(v, noon)).toBeNull();
      expect(buildCampaignPayload(v).recurrenceEndAt).toBeNull();
      expect(buildCampaignPayload(v).cadence).toBeNull();
    }
  });

  it('formats today in the local zone', () => {
    expect(todayLocalDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('reconcileTemplateId', () => {
  const tpls = [
    { id: 't1', sessionType: 'survey' as const },
    { id: 't2', sessionType: 'one_on_one' as const },
  ];
  it('keeps a matching template and clears a mismatched one', () => {
    expect(reconcileTemplateId(tpls, 'survey', 't1')).toBe('t1');
    expect(reconcileTemplateId(tpls, 'one_on_one', 't1')).toBe('');
    expect(reconcileTemplateId(tpls, 'survey', '')).toBe('');
  });
});
