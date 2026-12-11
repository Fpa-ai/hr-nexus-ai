import { describe, expect, it } from 'vitest';
import { buildReportModel } from './campaign-report';
import { buildCampaignReportPdf, pdfSafe, reportFileName } from './campaign-report-pdf';
import { detail, iso, prog, session } from './campaign-report.fixtures';

/** jsPDF writes uncompressed content streams, so text drawn on the pages is searchable. */
const raw = (doc: Awaited<ReturnType<typeof buildCampaignReportPdf>>) => doc.output();

describe('pdfSafe / reportFileName', () => {
  it('maps typographic characters and replaces what Latin-1 fonts cannot draw', () => {
    expect(pdfSafe('Q3 — “Pulse” → done…')).toBe('Q3 - "Pulse" -> done...');
    expect(pdfSafe('Café résumé')).toBe('Café résumé');
    expect(pdfSafe('日本語 ok')).toBe('??? ok');
    expect(pdfSafe(null)).toBe('');
  });

  it('builds a safe, dated file name', () => {
    expect(reportFileName('Q3 Engagement / Pulse!', new Date(2026, 5, 9))).toBe('q3-engagement-pulse-report-2026-06-09.pdf');
    expect(reportFileName('日本語', new Date(2026, 0, 2))).toBe('campaign-report-2026-01-02.pdf');
  });
});

describe('buildCampaignReportPdf', () => {
  it('renders a linked campaign with its saved master prompt, steps and every session', async () => {
    const prompt = 'Understand the drivers of burnout in the support team.';
    const model = buildReportModel(
      detail(
        [
          session({ id: 'a', title: 'Burnout — Kick-off', status: 'completed', progress: prog(10, 10) }),
          session({ id: 'b', title: 'Burnout — Deep dive', status: 'ongoing', progress: prog(10, 3) }),
        ],
        {
          type: 'linked',
          title: 'Burnout Study',
          masterPrompt: prompt,
          linkedSequence: [
            { id: 's1', title: 'Kick-off', order: 1, sessionId: 'a', aiDraftedAt: iso(-3) },
            { id: 's2', title: 'Deep dive', order: 2, sessionId: 'b' },
          ],
        },
      ),
    );
    const doc = await buildCampaignReportPdf(model);
    const out = raw(doc);
    expect(out.startsWith('%PDF-')).toBe(true);
    for (const needle of [
      'Burnout Study',
      'Executive Summary',
      'Key Insights & Performance Overview',
      'Campaign Objective & AI Master Prompt',
      prompt,
      'Linked Campaign Sequence',
      'Complete Child Session Breakdown',
      'Burnout - Kick-off',
      'Burnout - Deep dive',
      'Campaign Timeline',
      'Report Summary',
    ]) {
      expect(out, needle).toContain(needle);
    }
    expect(out).toContain(`Page ${doc.getNumberOfPages()} of ${doc.getNumberOfPages()}`);
  });

  it('omits the master prompt section for independent campaigns', async () => {
    const model = buildReportModel(detail([session({ id: 'a' })], { type: 'independent', masterPrompt: 'should never show' }));
    const out = raw(await buildCampaignReportPdf(model));
    expect(out).not.toContain('Master Prompt');
    expect(out).not.toContain('should never show');
    expect(out).not.toContain('Linked Campaign Sequence');
  });

  it('handles zero sessions', async () => {
    const out = raw(await buildCampaignReportPdf(buildReportModel(detail([]))));
    expect(out).toContain('This campaign has no child sessions.');
  });

  it('paginates many sessions and a very long prompt, numbering every page', async () => {
    const sessions = Array.from({ length: 60 }, (_, i) =>
      session({
        id: `s${i}`,
        title: `Long session title number ${i + 1} about team engagement`,
        status: i % 3 === 0 ? 'completed' : i % 3 === 1 ? 'ongoing' : 'scheduled',
        progress: prog(20, i % 21),
      }),
    );
    const longPrompt = Array.from({ length: 220 }, (_, i) => `Paragraph ${i + 1}: explore workload, autonomy and recognition.`).join('\n');
    const model = buildReportModel(
      detail(sessions, {
        type: 'linked',
        masterPrompt: longPrompt,
        linkedSequence: sessions.map((s, i) => ({ id: `st${i}`, title: `Phase ${i + 1}`, order: i + 1, sessionId: s.id })),
      }),
    );
    const doc = await buildCampaignReportPdf(model);
    const pages = doc.getNumberOfPages();
    expect(pages).toBeGreaterThan(5);
    const out = raw(doc);
    expect(out).toContain(`Page 1 of ${pages}`);
    expect(out).toContain(`Page ${pages} of ${pages}`);
    // every session appears in the breakdown, and the last prompt paragraph made it onto a page
    expect(out).toContain('Long session title number 1 about');
    expect(out).toContain('Long session title number 60 about');
    expect(out).toContain('Paragraph 220:');
  });
});
