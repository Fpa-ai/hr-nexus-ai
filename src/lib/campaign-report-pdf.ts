import type { jsPDF as JsPdfType } from 'jspdf';
import {
  ATTENTION_LABEL,
  formatDate,
  formatRange,
  plural,
  STATUS_LABEL,
  type InsightTone,
  type ReportModel,
} from '@/lib/campaign-report';

/**
 * Builds the campaign report PDF entirely in the browser from the same ReportModel the report
 * page renders, so the download always holds the complete report (every session, every section),
 * not just what is on screen. jsPDF + autotable lay the document out natively: real text, tables
 * that break across pages with repeated headers, drawn progress bars and "Page X of Y" footers.
 */

type RGB = [number, number, number];

const COLOR = {
  accent: [47, 93, 74] as RGB,
  ink: [28, 27, 25] as RGB,
  muted: [92, 88, 79] as RGB,
  line: [222, 217, 206] as RGB,
  soft: [244, 241, 234] as RGB,
  track: [226, 223, 216] as RGB,
  white: [255, 255, 255] as RGB,
};

const STATUS_RGB: Record<string, RGB> = {
  completed: [5, 150, 105],
  ongoing: [37, 99, 235],
  scheduled: [245, 158, 11],
  draft: [148, 163, 184],
  archived: [214, 211, 209],
};

const TONE_RGB: Record<InsightTone, RGB> = {
  good: [5, 150, 105],
  info: [37, 99, 235],
  warn: [217, 119, 6],
  neutral: [120, 113, 108],
};

const MARGIN = 40;
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FOOTER_H = 34;

const CHAR_MAP: Array<[RegExp, string]> = [
  [/[‘’‚′]/g, "'"],
  [/[“”„″]/g, '"'],
  [/[–—−]/g, '-'],
  [/…/g, '...'],
  [/[•·●]/g, '-'],
  [/→/g, '->'],
  [/←/g, '<-'],
  [/✓/g, 'v'],
  [/[   ]/g, ' '],
];

/**
 * jsPDF's built-in fonts only cover Latin-1. Common typographic characters are mapped to ASCII;
 * anything else outside Latin-1 becomes "?" instead of corrupting the whole line.
 */
export function pdfSafe(input: string | null | undefined): string {
  let out = String(input ?? '');
  for (const [re, to] of CHAR_MAP) out = out.replace(re, to);
  return out.replace(/[^\u0009\u000A -~¡-ÿ]/g, '?');
}

export function reportFileName(title: string, now: Date = new Date()): string {
  const slug =
    pdfSafe(title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'campaign';
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return `${slug}-report-${d}.pdf`;
}

export async function buildCampaignReportPdf(model: ReportModel): Promise<JsPdfType> {
  const [{ jsPDF }, autoTableModule] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const autoTable = autoTableModule.default;

  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' });
  const t = pdfSafe;
  const generated = formatDate(model.generatedAt, true) ?? '';
  const period = formatRange(model.startAt, model.endAt) ?? 'Not scheduled yet';

  doc.setProperties({
    title: t(`${model.title} - Campaign Report`),
    subject: 'Campaign report',
    author: t(model.createdByName || 'HR Nexus AI'),
    creator: 'HR Nexus AI',
  });

  let y = MARGIN;
  const bottom = () => PAGE_H - MARGIN - FOOTER_H;
  const fill = (c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
  const stroke = (c: RGB) => doc.setDrawColor(c[0], c[1], c[2]);
  const ink = (c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
  const lastY = () =>
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) as number;
  const ensure = (h: number) => {
    if (y + h > bottom()) {
      doc.addPage();
      y = MARGIN;
    }
  };

  const bar = (x: number, by: number, w: number, h: number, percent: number, color: RGB) => {
    fill(COLOR.track);
    doc.roundedRect(x, by, w, h, h / 2, h / 2, 'F');
    const fw = Math.max(0, Math.min(100, percent)) / 100 * w;
    if (fw > 0) {
      fill(color);
      doc.roundedRect(x, by, Math.max(fw, h), h, h / 2, h / 2, 'F');
    }
  };

  const heading = (text: string, hint?: string) => {
    ensure(70);
    y += 16;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    ink(COLOR.accent);
    doc.text(t(text), MARGIN, y);
    y += 6;
    stroke(COLOR.accent);
    doc.setLineWidth(1);
    doc.line(MARGIN, y, MARGIN + CONTENT_W, y);
    y += 14;
    if (hint) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      ink(COLOR.muted);
      const lines = doc.splitTextToSize(t(hint), CONTENT_W) as string[];
      doc.text(lines, MARGIN, y);
      y += lines.length * 11 + 4;
    }
  };

  const paragraph = (text: string, opts: { size?: number; bold?: boolean; color?: RGB; gap?: number } = {}) => {
    const size = opts.size ?? 10;
    doc.setFont('helvetica', opts.bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    ink(opts.color ?? COLOR.ink);
    const lh = size * 1.4;
    for (const line of doc.splitTextToSize(t(text), CONTENT_W) as string[]) {
      ensure(lh);
      doc.text(line, MARGIN, y + size);
      y += lh;
    }
    y += opts.gap ?? 4;
  };

  const baseTable = {
    margin: { left: MARGIN, right: MARGIN, bottom: MARGIN + FOOTER_H },
    styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 5, textColor: COLOR.ink, lineColor: COLOR.line, lineWidth: 0.5, overflow: 'linebreak' as const },
    headStyles: { fillColor: COLOR.accent, textColor: COLOR.white, fontStyle: 'bold' as const, fontSize: 8.5 },
    alternateRowStyles: { fillColor: [250, 248, 243] as RGB },
    theme: 'grid' as const,
  };

  // ---- cover block -----------------------------------------------------------------------------
  fill(COLOR.accent);
  doc.rect(0, 0, PAGE_W, 112, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(210, 230, 220);
  doc.text('CAMPAIGN REPORT', MARGIN, 36);
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  const titleLines = (doc.splitTextToSize(t(model.title), CONTENT_W) as string[]).slice(0, 2);
  doc.text(titleLines, MARGIN, 62);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(225, 238, 231);
  doc.text(
    t(`${model.typeLabel} campaign  |  ${model.statusLabel}  |  ${period}`),
    MARGIN,
    62 + titleLines.length * 24 + 2,
  );
  y = 112 + 18;

  // meta
  const meta: Array<[string, string]> = [
    ['Reporting period', period],
    ['Generated', generated],
    ['Created by', model.createdByName || '-'],
    ['Created', formatDate(model.createdAt) ?? '-'],
  ];
  const colW = CONTENT_W / 4;
  meta.forEach(([k, v], i) => {
    const x = MARGIN + i * colW;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    ink(COLOR.muted);
    doc.text(k.toUpperCase(), x, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    ink(COLOR.ink);
    doc.text(doc.splitTextToSize(t(v), colW - 8) as string[], x, y + 12);
  });
  y += 42;

  // KPI tiles
  const s = model.summary;
  const c = s.statusCounts;
  const kpis: Array<[string, string, RGB | null]> = [
    ['Total sessions', String(s.totalSessions), null],
    ['Completed', String(c.completed), STATUS_RGB.completed],
    ['Ongoing', String(c.ongoing), STATUS_RGB.ongoing],
    ['Scheduled', String(c.scheduled), STATUS_RGB.scheduled],
    ['Not started', String(c.draft), STATUS_RGB.draft],
    ['Completion', `${s.completionPercent}%`, COLOR.accent],
  ];
  const gap = 8;
  const tileW = (CONTENT_W - gap * (kpis.length - 1)) / kpis.length;
  kpis.forEach(([label, value, color], i) => {
    const x = MARGIN + i * (tileW + gap);
    fill(COLOR.soft);
    stroke(COLOR.line);
    doc.setLineWidth(0.5);
    doc.roundedRect(x, y, tileW, 52, 4, 4, 'FD');
    if (color) {
      fill(color);
      doc.rect(x, y + 6, 3, 40, 'F');
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    ink(COLOR.ink);
    doc.text(value, x + 10, y + 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    ink(COLOR.muted);
    doc.text(label, x + 10, y + 42);
  });
  y += 52 + 18;

  // overall progress
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  ink(COLOR.ink);
  doc.text('Overall campaign progress', MARGIN, y);
  doc.setFont('helvetica', 'normal');
  doc.text(
    t(`${c.completed} of ${plural(s.totalSessions, 'session')} completed (${s.completionPercent}%)`),
    MARGIN + CONTENT_W,
    y,
    { align: 'right' },
  );
  y += 7;
  bar(MARGIN, y, CONTENT_W, 9, s.completionPercent, STATUS_RGB.completed);
  y += 9;
  if (model.participation) {
    y += 14;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    ink(COLOR.ink);
    doc.text('Participant response rate', MARGIN, y);
    doc.setFont('helvetica', 'normal');
    doc.text(
      t(
        model.participation.invited > 0
          ? `${model.participation.completed} of ${model.participation.invited} invited responded (${model.participation.percentage}%)`
          : 'No participants invited yet',
      ),
      MARGIN + CONTENT_W,
      y,
      { align: 'right' },
    );
    y += 7;
    bar(MARGIN, y, CONTENT_W, 6, model.participation.percentage, STATUS_RGB.ongoing);
    y += 6;
  }
  y += 14;

  // ---- executive summary -----------------------------------------------------------------------
  heading('Executive Summary');
  for (const line of model.executiveSummary) paragraph(line, { gap: 5 });
  const context: Array<[string, string | null]> = [
    ['Background', model.background],
    ['Target audience', model.targetAudience],
    ['Intended decision', model.intendedDecision],
  ];
  const ctxRows = context.filter(([, v]) => v).map(([k, v]) => [k, t(v!)]);
  if (ctxRows.length > 0) {
    y += 2;
    autoTable(doc, {
      ...baseTable,
      startY: y,
      body: ctxRows,
      theme: 'plain',
      styles: { ...baseTable.styles, lineWidth: 0 },
      columnStyles: { 0: { cellWidth: 100, fontStyle: 'bold', textColor: COLOR.muted } },
    });
    y = lastY() + 6;
  }

  // ---- key insights ----------------------------------------------------------------------------
  heading('Key Insights & Performance Overview', 'Campaign execution insights, derived only from the recorded sessions and their participation counts.');
  autoTable(doc, {
    ...baseTable,
    startY: y,
    head: [['Insight', 'Detail']],
    body: model.insights.map((i) => [t(i.title), t(i.detail)]),
    columnStyles: { 0: { cellWidth: 150, fontStyle: 'bold' } },
    didDrawCell: (d) => {
      const insight = model.insights[d.row.index];
      if (d.section === 'body' && d.column.index === 0 && insight) {
        fill(TONE_RGB[insight.tone]);
        doc.rect(d.cell.x, d.cell.y, 3, d.cell.height, 'F');
      }
    },
  });
  y = lastY() + 8;
  ensure(40);
  fill(COLOR.soft);
  const noteLines = doc.splitTextToSize(t(`Employee feedback insights: ${model.feedbackNote}`), CONTENT_W - 16) as string[];
  const noteH = noteLines.length * 11 + 12;
  ensure(noteH);
  doc.roundedRect(MARGIN, y, CONTENT_W, noteH, 3, 3, 'F');
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  ink(COLOR.muted);
  doc.text(noteLines, MARGIN + 8, y + 14);
  y += noteH + 6;

  // ---- distribution & health -------------------------------------------------------------------
  heading('Session Health & Progress Distribution');
  const total = s.totalSessions;
  if (total > 0) {
    ensure(40);
    let x = MARGIN;
    for (const key of ['completed', 'ongoing', 'scheduled', 'draft', 'archived'] as const) {
      const n = c[key];
      if (!n) continue;
      const w = (n / total) * CONTENT_W;
      fill(STATUS_RGB[key]);
      doc.rect(x, y, w, 12, 'F');
      x += w;
    }
    y += 26;
  }
  autoTable(doc, {
    ...baseTable,
    startY: y,
    head: [['Measure', 'Sessions', 'Share']],
    body: [
      ...(['completed', 'ongoing', 'scheduled', 'draft', 'archived'] as const)
        .filter((k) => c[k] > 0 || k !== 'archived')
        .map((k) => [STATUS_LABEL[k] === 'Draft' ? 'Not started (draft)' : STATUS_LABEL[k], String(c[k]), `${total ? Math.round((c[k] / total) * 100) : 0}%`]),
      ['Past end date, not completed', String(s.overdueSessionIds.length), total ? `${Math.round((s.overdueSessionIds.length / total) * 100)}%` : '0%'],
      ...model.progressBuckets.map((b) => [t(`Response: ${b.label}`), String(b.count), total ? `${Math.round((b.count / total) * 100)}%` : '0%']),
    ],
    columnStyles: { 1: { halign: 'right', cellWidth: 70 }, 2: { halign: 'right', cellWidth: 70 } },
  });
  y = lastY() + 10;
  if (model.attentionSessions.length > 0) {
    ensure(40);
    paragraph('Sessions requiring HR attention', { bold: true, size: 10, gap: 2 });
    autoTable(doc, {
      ...baseTable,
      startY: y,
      head: [['Session', 'Reason']],
      body: model.attentionSessions.map((a) => [t(a.session.title), t(a.reasons.map((r) => ATTENTION_LABEL[r]).join('; '))]),
      headStyles: { ...baseTable.headStyles, fillColor: [217, 119, 6] as RGB },
    });
    y = lastY() + 8;
  }

  // ---- objective & master prompt (linked) ------------------------------------------------------
  if (model.type === 'linked' && (model.masterPrompt || model.steps.length > 0)) {
    heading('Campaign Objective & AI Master Prompt');
    if (model.objective) paragraph(`Objective: ${model.objective}`, { gap: 6 });
    if (model.masterPrompt) {
      paragraph('Original Master Prompt (as saved with the campaign)', { bold: true, size: 9.5, gap: 2 });
      autoTable(doc, {
        ...baseTable,
        startY: y,
        body: [[t(model.masterPrompt)]],
        theme: 'plain',
        styles: { ...baseTable.styles, fontSize: 9, cellPadding: 9, fillColor: COLOR.soft, lineWidth: 0 },
        rowPageBreak: 'auto',
      });
      y = lastY() + 10;
    } else {
      paragraph('No Master Prompt was saved for this campaign.', { color: COLOR.muted });
    }
    if (model.step1) {
      paragraph('Step 1 session', { bold: true, size: 9.5, gap: 2 });
      autoTable(doc, {
        ...baseTable,
        startY: y,
        theme: 'plain',
        styles: { ...baseTable.styles, lineWidth: 0 },
        columnStyles: { 0: { cellWidth: 110, fontStyle: 'bold', textColor: COLOR.muted } },
        body: [
          ['Step title', t(model.step1.title)],
          ['Session', t(model.step1.sessionTitle ?? 'No session linked')],
          ['Session status', model.step1.status ? STATUS_LABEL[model.step1.status] ?? model.step1.status : '-'],
          ['AI draft', model.step1.draftedAt ? `Drafted by AI on ${formatDate(model.step1.draftedAt, true)}` : 'Not drafted by AI'],
          ['Topics', model.step1.topics.length ? t(model.step1.topics.map((x, i) => `${i + 1}. ${x}`).join('\n')) : 'No topics saved yet'],
        ],
      });
      y = lastY() + 8;
    }
  }

  // ---- linked sequence -------------------------------------------------------------------------
  if (model.steps.length > 0) {
    heading('Linked Campaign Sequence');
    autoTable(doc, {
      ...baseTable,
      startY: y,
      head: [['Step', 'Step title', 'Session', 'Status', 'Progress']],
      body: model.steps.map((st) => [
        `${st.number}`,
        t(st.title),
        t(st.session?.title ?? 'No session linked'),
        st.session ? st.session.statusLabel : '-',
        st.session ? `${st.session.percentage}%` : '-',
      ]),
      columnStyles: { 0: { cellWidth: 34, halign: 'center' }, 3: { cellWidth: 66 }, 4: { cellWidth: 54, halign: 'right' } },
      didParseCell: (d) => {
        const step = model.steps[d.row.index];
        if (d.section === 'body' && step) {
          if (d.column.index === 3) d.cell.styles.fontStyle = 'bold';
          if (step.state === 'current') d.cell.styles.fillColor = [232, 240, 254];
        }
      },
    });
    y = lastY() + 8;
  }

  // ---- complete session breakdown --------------------------------------------------------------
  heading('Complete Child Session Breakdown', `${plural(model.sessions.length, 'session')} in this campaign. Progress is the participant response rate recorded for each session.`);
  if (model.sessions.length === 0) {
    paragraph('This campaign has no child sessions.', { color: COLOR.muted });
  } else {
    autoTable(doc, {
      ...baseTable,
      startY: y,
      head: [['#', 'Session', 'Type', 'Status', 'Progress', 'Dates']],
      body: model.sessions.map((se, i) => [
        String(model.type === 'linked' && se.stepNumber ? se.stepNumber : i + 1),
        t(se.stepTitle ? `${se.title}\nStep: ${se.stepTitle}` : se.title),
        se.typeLabel,
        se.statusLabel + (se.overdue ? '\n(past end date)' : ''),
        `${se.percentage}%${se.invited > 0 ? `  (${se.completed}/${se.invited})` : '  no invitees'}\n `,
        t(formatRange(se.startAt, se.endAt) ?? '-').replace(' - ', '\nto '),
      ]),
      columnStyles: {
        0: { cellWidth: 24, halign: 'center' },
        2: { cellWidth: 44 },
        3: { cellWidth: 62 },
        4: { cellWidth: 92 },
        5: { cellWidth: 92 },
      },
      didParseCell: (d) => {
        if (d.section === 'body' && d.column.index === 3) d.cell.styles.fontStyle = 'bold';
      },
      didDrawCell: (d) => {
        if (d.section !== 'body') return;
        const se = model.sessions[d.row.index];
        // Repeated header rows on continuation pages arrive with a negative row index.
        if (!se) return;
        if (d.column.index === 4) {
          bar(d.cell.x + 5, d.cell.y + d.cell.height - 12, d.cell.width - 10, 6, se.percentage, STATUS_RGB[se.status] ?? STATUS_RGB.draft);
        }
        if (d.column.index === 3) {
          fill(STATUS_RGB[se.status] ?? STATUS_RGB.draft);
          doc.rect(d.cell.x, d.cell.y, 3, d.cell.height, 'F');
        }
      },
    });
    y = lastY() + 8;
  }

  // ---- timeline --------------------------------------------------------------------------------
  const timelineRows: string[][] = [];
  if (model.startAt) timelineRows.push([formatDate(model.startAt, true) ?? '-', 'Campaign window opens', '']);
  for (const se of [...model.sessions].filter((x) => x.startAt || x.endAt)) {
    timelineRows.push([
      t(formatRange(se.startAt, se.endAt) ?? '-'),
      t(se.stepNumber ? `Step ${se.stepNumber}: ${se.stepTitle}` : se.title),
      se.statusLabel,
    ]);
  }
  if (model.endAt) timelineRows.push([formatDate(model.endAt, true) ?? '-', 'Campaign window closes', '']);
  if (timelineRows.length > 0) {
    heading('Campaign Timeline', `Report generated ${generated}.`);
    autoTable(doc, {
      ...baseTable,
      startY: y,
      head: [['Date', 'Milestone', 'Status']],
      body: timelineRows,
      columnStyles: { 0: { cellWidth: 150 }, 2: { cellWidth: 70 } },
    });
    y = lastY() + 8;
  }

  // ---- report summary --------------------------------------------------------------------------
  heading('Report Summary');
  const remaining = model.sessions.filter((x) => x.status !== 'completed' && x.status !== 'archived');
  autoTable(doc, {
    ...baseTable,
    startY: y,
    theme: 'plain',
    styles: { ...baseTable.styles, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 150, fontStyle: 'bold', textColor: COLOR.muted } },
    body: [
      ['Campaign', t(`${model.title} (${model.typeLabel}, ${model.statusLabel})`)],
      ['Current position', t(model.type === 'linked' && model.currentStepNumber ? `Step ${model.currentStepNumber} of ${model.steps.length}` : `${s.completionPercent}% of sessions completed`)],
      ['Sessions completed', `${c.completed} of ${s.totalSessions}`],
      ['Remaining sessions', remaining.length ? t(remaining.map((x) => x.title).join('\n')) : 'None - all sessions are completed'],
      ['Execution observations', t(model.insights.filter((i) => i.tone === 'warn').map((i) => i.title).join('\n') || 'No execution issues detected in the recorded data.')],
    ],
  });
  y = lastY() + 8;

  // ---- footer on every page --------------------------------------------------------------------
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    stroke(COLOR.line);
    doc.setLineWidth(0.5);
    doc.line(MARGIN, PAGE_H - MARGIN - 8, PAGE_W - MARGIN, PAGE_H - MARGIN - 8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    ink(COLOR.muted);
    const short = t(model.title).length > 70 ? `${t(model.title).slice(0, 67)}...` : t(model.title);
    doc.text(`${short} - Campaign Report`, MARGIN, PAGE_H - MARGIN + 4);
    doc.text(`Generated ${t(generated)}  |  Page ${p} of ${pages}`, PAGE_W - MARGIN, PAGE_H - MARGIN + 4, { align: 'right' });
  }
  return doc;
}

/** Builds the PDF and triggers a browser download. */
export async function downloadCampaignReportPdf(model: ReportModel): Promise<void> {
  const doc = await buildCampaignReportPdf(model);
  doc.save(reportFileName(model.title));
}
