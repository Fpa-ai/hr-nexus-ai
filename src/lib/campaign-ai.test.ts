import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { aiErrorMessage, requestMasterPrompt, requestStepName } from './campaign-ai';
import { buildCampaignPayload, validateCampaignForm, type CampaignFormValues } from './campaign-form';

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({
  apiFetch,
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      readonly status: number,
    ) {
      super(message);
    }
  },
}));

describe('requestMasterPrompt', () => {
  beforeEach(() => apiFetch.mockReset());

  it('POSTs the description and context to the authenticated campaign endpoint', async () => {
    apiFetch.mockResolvedValue({ masterPrompt: 'Objective: x', suggestedStepTitle: 'Pulse survey', source: 'heuristic' });
    const out = await requestMasterPrompt({ description: 'goal', sessionType: 'survey' });
    expect(out.suggestedStepTitle).toBe('Pulse survey');
    const [path, init] = apiFetch.mock.calls[0];
    expect(path).toBe('/api/campaigns/ai/master-prompt');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ description: 'goal', sessionType: 'survey' });
  });
});

describe('requestStepName', () => {
  beforeEach(() => apiFetch.mockReset());

  it('POSTs the Master Prompt and current name to the authenticated step-name endpoint', async () => {
    apiFetch.mockResolvedValue({ name: 'Employee Retention Insights', source: 'openai' });
    const out = await requestStepName({ masterPrompt: 'Objective: x', previousName: 'Old', sessionType: 'survey' });
    expect(out.name).toBe('Employee Retention Insights');
    const [path, init] = apiFetch.mock.calls[0];
    expect(path).toBe('/api/campaigns/ai/step-name');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ masterPrompt: 'Objective: x', previousName: 'Old', sessionType: 'survey' });
  });
});

describe('requestStepName on an API without the step-name route', () => {
  beforeEach(() => apiFetch.mockReset());

  it('falls back to the Master Prompt route and uses its suggested name', async () => {
    apiFetch
      .mockImplementationOnce(() => Promise.reject(new ApiError('Cannot POST /api/campaigns/ai/step-name', 404)))
      .mockResolvedValueOnce({ masterPrompt: 'Objective: x', suggestedStepTitle: 'Onboarding Pulse', source: 'heuristic' });
    const out = await requestStepName({ masterPrompt: 'Objective: onboarding', sessionType: 'survey' });
    expect(out).toEqual({ name: 'Onboarding Pulse', source: 'heuristic' });
    expect(apiFetch.mock.calls[1][0]).toBe('/api/campaigns/ai/master-prompt');
  });
});

describe('aiErrorMessage', () => {
  it('uses the server message, else the fallback', () => {
    expect(aiErrorMessage(new Error('Boom'), 'fb')).toBe('Boom');
    expect(aiErrorMessage('nope', 'fb')).toBe('fb');
  });
});

describe('linked program form with an AI-written Master Prompt', () => {
  const form: CampaignFormValues = {
    title: 'Pulse',
    type: 'linked',
    objective: 'Understand engagement',
    background: '',
    targetAudience: '',
    intendedDecision: '',
    cadence: 'monthly',
    recurrenceEndDate: '',
    linkedSteps: ['Engineering engagement pulse survey', 'Interview'],
    masterPrompt: 'Objective: understand engagement',
    sessionType: 'survey',
    sessionCount: 2,
    sessionNames: [],
    sessionTemplateId: '',
  };

  it('sends the (possibly edited) Master Prompt and the Step 1 name the user kept', () => {
    const payload = buildCampaignPayload(form);
    expect(payload.masterPrompt).toBe('Objective: understand engagement');
    expect(payload.linkedSequence?.[0]).toMatchObject({ id: 'step1', title: 'Engineering engagement pulse survey' });
  });

  it('still requires a Master Prompt and a named step', () => {
    expect(validateCampaignForm({ ...form, masterPrompt: ' ' })).toContain('Master Prompt');
    expect(validateCampaignForm({ ...form, linkedSteps: ['', ''] })).toContain('Name at least one step');
    expect(validateCampaignForm(form)).toBeNull();
  });
});
