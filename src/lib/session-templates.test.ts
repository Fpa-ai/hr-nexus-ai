import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SessionTemplate, SessionTopic, SessionType } from '@pulsefeedback/shared';
import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import {
  applySessionTemplate,
  compatibleTemplates,
  durationIdForTopicCount,
  fetchTemplatesFor,
  isUsableTemplate,
  startSessionFromTemplate,
  templatePrompt,
  templateSummary,
  type SessionWithTemplate,
} from './session-templates';

const tpl = (o: Partial<SessionTemplate> & Pick<SessionTemplate, 'id' | 'sessionType'>) =>
  ({
    orgId: null,
    name: o.id,
    description: '',
    goalPrompt: null,
    topics: [],
    tone: null,
    status: 'published',
    estimatedDurationMinutes: 15,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...o,
  }) as SessionTemplate & { orgId: string | null };

const surveyQuestions: SessionTopic[] = [
  {
    id: 'q1',
    title: 'How was your week?',
    order: 1,
    responseType: 'scale',
    options: ['Bad', 'Great'],
  },
  { id: 'q2', title: 'Best part?', order: 2, responseType: 'text' },
  { id: 'q3', title: 'Pick one', order: 3, responseType: 'multiple_choice', options: ['A', 'B'] },
  { id: 'q4', title: 'Recommend us?', order: 4, responseType: 'yes_no' },
  { id: 'q5', title: 'Workload', order: 5, responseType: 'scale' },
  { id: 'q6', title: 'Tools', order: 6, responseType: 'text' },
  { id: 'q7', title: 'Anything else?', order: 7, responseType: 'text' },
];

const catalog = [
  tpl({
    id: 'one-on-one',
    name: 'New hire check-in',
    sessionType: 'one_on_one',
    goalPrompt: 'Understand how new hires are settling in',
    tone: 'warm',
    topics: [
      { id: 't1', title: 'First week', order: 1 },
      { id: 't2', title: 'Support', order: 2 },
    ],
  }),
  tpl({
    id: 'survey',
    name: 'Team pulse',
    sessionType: 'survey',
    orgId: 'org-a',
    tone: 'neutral',
    topics: surveyQuestions,
  }),
  tpl({ id: 'org-b', sessionType: 'survey', orgId: 'org-b' }),
  tpl({ id: 'archived', sessionType: 'one_on_one', status: 'archived' }),
];

/**
 * A fake API following the backend: templates are scoped to the signed-in org (system
 * templates are shared); apply-template requires a draft in the org and a published,
 * visible template of the same type, and copies its title, goal, tone and topics.
 */
function fakeApi(signedInOrg = 'org-a') {
  const sessions = new Map<string, SessionWithTemplate>();
  const calls: { path: string; body?: unknown }[] = [];
  const visible = (t: (typeof catalog)[number]) => t.orgId === null || t.orgId === signedInOrg;
  const fail = (message: string, status: number) => {
    throw new ApiError(message, status);
  };

  const fetcher = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ path, body });
    const url = new URL(path, 'http://api.test');

    if (url.pathname === '/api/session-templates') {
      const type = url.searchParams.get('sessionType');
      const items = catalog.filter(
        (t) => visible(t) && isUsableTemplate(t) && (!type || t.sessionType === type),
      );
      return { items } as T;
    }
    if (url.pathname === '/api/sessions/draft') {
      const id = `s${sessions.size + 1}`;
      const s = {
        id,
        orgId: signedInOrg,
        status: 'draft',
        type: body.type as SessionType,
        title: body.title,
        wizardStep: body.wizardStep,
        goalPrompt: null,
        tone: null,
        topics: [],
        sessionTemplateId: null,
      } as unknown as SessionWithTemplate;
      sessions.set(id, s);
      return s as T;
    }
    const apply = /^\/api\/sessions\/([^/]+)\/apply-template$/.exec(url.pathname);
    if (apply) {
      const s = sessions.get(apply[1]);
      if (!s || s.orgId !== signedInOrg) fail('Session not found', 404);
      const t = catalog.find((c) => c.id === body.templateId && visible(c));
      if (!t) fail('Session template not found', 404);
      if (!isUsableTemplate(t!)) fail('Only published templates can be used for a session', 400);
      if (t!.sessionType !== s!.type) fail(`"${t!.name}" is a template for another type`, 400);
      Object.assign(s!, {
        title: t!.name,
        goalPrompt: t!.goalPrompt || t!.description || null,
        tone: t!.tone ?? s!.tone,
        topics: t!.topics.map((topic, i) => ({ ...topic, order: i + 1 })),
        sessionTemplateId: t!.id,
      });
      return { ...s! } as T;
    }
    return fail('Not found', 404);
  };
  return { fetcher, sessions, calls };
}

const DURATIONS = [
  { id: '10-15', topicCount: 3 },
  { id: '20-30', topicCount: 5 },
  { id: '30-45', topicCount: 6 },
] as const;

describe('compatibleTemplates', () => {
  it('keeps published templates of the session type only', () => {
    expect(compatibleTemplates(catalog, 'one_on_one').map((t) => t.id)).toEqual(['one-on-one']);
    expect(compatibleTemplates(catalog, 'survey').map((t) => t.id)).toEqual(['survey', 'org-b']);
  });

  it('treats templates without a status as published', () => {
    const old = tpl({ id: 'old', sessionType: 'survey', status: undefined });
    expect(compatibleTemplates([old], 'survey')).toHaveLength(1);
  });
});

describe('templateSummary', () => {
  it('counts questions for surveys and topics for 1:1s', () => {
    expect(templateSummary(catalog[1])).toBe('7 questions · ~15 min');
    expect(templateSummary(catalog[0])).toBe('2 topics · ~15 min');
    expect(templateSummary({ ...catalog[0], topics: catalog[0].topics.slice(0, 1) })).toBe(
      '1 topic · ~15 min',
    );
  });
});

describe('fetchTemplatesFor (S2 list)', () => {
  it("asks for the session type's published templates and gets only the org's and system ones", async () => {
    const { fetcher, calls } = fakeApi();
    const surveys = await fetchTemplatesFor('survey', fetcher);
    expect(calls[0].path).toBe('/api/session-templates?sessionType=survey&status=published');
    expect(surveys.map((t) => t.id)).toEqual(['survey']);
    expect((await fetchTemplatesFor('one_on_one', fetcher)).map((t) => t.id)).toEqual([
      'one-on-one',
    ]);
  });

  it('drops anything of the wrong type the API might return', async () => {
    const fetcher = async <T>() => ({ items: catalog }) as T;
    expect((await fetchTemplatesFor('one_on_one', fetcher)).map((t) => t.id)).toEqual([
      'one-on-one',
    ]);
  });
});

describe('applySessionTemplate (S2 select)', () => {
  async function draftOf(type: SessionType, api = fakeApi()) {
    const s = await api.fetcher<SessionWithTemplate>('/api/sessions/draft', {
      method: 'POST',
      body: JSON.stringify({ type, title: 'Untitled session' }),
    });
    return { api, id: s.id };
  }

  it('fills a 1:1 draft with title, goal, tone and topics', async () => {
    const { api, id } = await draftOf('one_on_one');
    const applied = await applySessionTemplate(id, 'one-on-one', api.fetcher);
    expect(applied).toMatchObject({
      title: 'New hire check-in',
      goalPrompt: 'Understand how new hires are settling in',
      tone: 'warm',
      sessionTemplateId: 'one-on-one',
    });
    expect(applied.topics.map((t) => t.title)).toEqual(['First week', 'Support']);
    expect(api.calls.at(-1)).toEqual({
      path: `/api/sessions/${id}/apply-template`,
      body: { templateId: 'one-on-one' },
    });
  });

  it('keeps every survey question with its response type and options', async () => {
    const { api, id } = await draftOf('survey');
    const applied = await applySessionTemplate(id, 'survey', api.fetcher);
    expect(applied.topics).toHaveLength(7);
    expect(applied.topics[0]).toMatchObject({ responseType: 'scale', options: ['Bad', 'Great'] });
    expect(applied.topics[2]).toMatchObject({ responseType: 'multiple_choice' });
  });

  it('rejects a template for the other session type', async () => {
    const { api, id } = await draftOf('survey');
    await expect(applySessionTemplate(id, 'one-on-one', api.fetcher)).rejects.toMatchObject({
      status: 400,
    });
    expect(api.sessions.get(id)?.sessionTemplateId).toBeNull();
  });

  it("cannot use another organisation's template", async () => {
    const { api, id } = await draftOf('survey');
    await expect(applySessionTemplate(id, 'org-b', api.fetcher)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('cannot use an archived template', async () => {
    const { api, id } = await draftOf('one_on_one');
    await expect(applySessionTemplate(id, 'archived', api.fetcher)).rejects.toBeInstanceOf(
      ApiError,
    );
  });
});

describe('startSessionFromTemplate (Templates page)', () => {
  it("creates a draft of the template's type at Describe Session, then applies it", async () => {
    for (const template of [catalog[0], catalog[1]]) {
      const api = fakeApi();
      const session = await startSessionFromTemplate(template, api.fetcher);
      expect(api.calls[0]).toEqual({
        path: '/api/sessions/draft',
        body: {
          entryMode: 'blank',
          type: template.sessionType,
          title: template.name,
          wizardStep: 'describe',
        },
      });
      expect(api.calls[1].path).toBe(`/api/sessions/${session.id}/apply-template`);
      expect(session).toMatchObject({
        type: template.sessionType,
        sessionTemplateId: template.id,
        topics: template.topics.map((t, i) => ({ ...t, order: i + 1 })),
      });
    }
  });
});

describe('templatePrompt', () => {
  it('lists the goal, topics and tone', () => {
    expect(templatePrompt(catalog[0])).toBe(
      'Understand how new hires are settling in\n\nSuggested topics:\n1. First week\n2. Support\n\nTone: warm',
    );
  });

  it('falls back to the description and a supportive tone', () => {
    expect(
      templatePrompt({ goalPrompt: null, description: 'Quick pulse', topics: [], tone: null }),
    ).toBe('Quick pulse\n\nTone: supportive');
  });
});

describe('durationIdForTopicCount', () => {
  it('picks the shortest duration that covers every topic', () => {
    expect(durationIdForTopicCount(DURATIONS, 2)).toBe('10-15');
    expect(durationIdForTopicCount(DURATIONS, 4)).toBe('20-30');
    expect(durationIdForTopicCount(DURATIONS, 6)).toBe('30-45');
  });

  it('uses the longest when the template has more topics than any option', () => {
    expect(durationIdForTopicCount(DURATIONS, 7)).toBe('30-45');
  });
});

describe('wiring', () => {
  const wizard = readFileSync(
    join(__dirname, '../app/(app)/sessions/create/[id]/[step]/page.tsx'),
    'utf8',
  );
  const templatesPage = readFileSync(join(__dirname, '../app/(app)/templates/page.tsx'), 'utf8');
  const detailsModal = readFileSync(
    join(__dirname, '../components/templates/template-details-modal.tsx'),
    'utf8',
  );

  it('S2 lists templates for the session type and applies the choice on the server', () => {
    expect(wizard).toContain('fetchTemplatesFor(session.type)');
    expect(wizard).toContain('applySessionTemplate(session.id, tpl.id)');
    expect(wizard).toContain('onSessionChange(applied)');
    expect(wizard).toContain('onSessionChange={setSession}');
  });

  it('S2 keeps every template topic and remembers an applied template', () => {
    expect(wizard).toContain('setTopics(templateTopics.map((t, i) => ({ ...t, order: i + 1 })))');
    expect(wizard).not.toContain('templateTopics.slice(');
    expect(wizard).toContain('(session as SessionWithTemplate).sessionTemplateId ?? null');
  });

  it('the Templates page starts a session from a usable template and opens S2', () => {
    expect(templatesPage).toContain('startSessionFromTemplate(t)');
    expect(templatesPage).toContain('router.push(`/sessions/create/${session.id}/describe`)');
    expect(templatesPage).toContain('canCreateSession && isUsableTemplate(detail)');
    expect(detailsModal).toContain('Use in new session');
  });
});
