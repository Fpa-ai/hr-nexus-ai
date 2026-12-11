import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SessionReport } from '@pulsefeedback/shared';
import { SessionReportFindings, SessionReportPanel } from './session-report';

const report: SessionReport = {
  id: 'r1',
  sessionId: 's1',
  sessionTitle: 'Q3 pulse',
  templateId: 'tpl',
  templateName: 'Survey summary',
  templateKind: 'summary',
  source: 'heuristic',
  version: 2,
  generatedAt: '2026-11-16T10:00:00.000Z',
  generatedBy: 'u1',
  participation: { invited: 4, responded: 3, percent: 75 },
  executiveSummary: '3 of 4 invited participants (75%) responded to "Q3 pulse".',
  themes: [{ title: 'Deadlines', summary: 'Raised in 3 of 6 answers.', mentions: 3 }],
  topicFindings: [
    {
      topicId: 't1',
      title: 'Workload',
      responseCount: 3,
      summary: '3 responses; most mentioned: deadlines.',
      highlights: ['Deadlines keep slipping'],
    },
    { topicId: 't2', title: 'Growth', responseCount: 0, summary: 'No responses to this question.', highlights: [] },
  ],
  recommendedActions: ['Review the responses mentioning "deadlines".'],
};

describe('<SessionReportFindings />', () => {
  const html = renderToStaticMarkup(<SessionReportFindings report={report} />);

  it('renders the stored structured findings', () => {
    expect(html).toContain('Executive summary');
    expect(html).toContain('3 of 4 invited participants (75%)');
    expect(html).toContain('Key themes');
    expect(html).toContain('Deadlines');
    expect(html).toContain('3 mentions');
    expect(html).toContain('Findings by question');
    expect(html).toContain('Workload');
    expect(html).toContain('3 responses');
    expect(html).toContain('Deadlines keep slipping');
    expect(html).toContain('No responses to this question.');
    expect(html).toContain('Recommended actions');
  });

  it('shows participation stats, template, and version', () => {
    expect(html).toContain('Invited');
    expect(html).toContain('Response rate');
    expect(html).toContain('75%');
    expect(html).toContain('Survey summary');
    expect(html).toContain('version 2');
  });

  it('omits sections that have nothing to show', () => {
    const bare = renderToStaticMarkup(
      <SessionReportFindings report={{ ...report, themes: [], recommendedActions: [] }} />,
    );
    expect(bare).not.toContain('Key themes');
    expect(bare).not.toContain('Recommended actions');
  });
});

describe('<SessionReportPanel />', () => {
  it('lets a writer generate: shows the Generate report button (disabled while the stored report loads)', () => {
    const html = renderToStaticMarkup(
      <SessionReportPanel sessionId="s1" sessionTitle="Q3 pulse" action="generate" onClose={() => {}} />,
    );
    expect(html).toContain('Report for Q3 pulse');
    expect(html).toContain('Generate report');
    expect(html).toContain('Loading report…');
  });

  it('a view-only reader never gets a Generate button', () => {
    const html = renderToStaticMarkup(
      <SessionReportPanel sessionId="s1" sessionTitle="Q3 pulse" action="view" onClose={() => {}} />,
    );
    expect(html).not.toContain('Generate report');
    expect(html).not.toContain('Regenerate report');
  });
});
