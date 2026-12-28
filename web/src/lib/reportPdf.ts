// The paid deliverable: a multi-page A4 exposure report (PLAN-V2.md B4). Lazy-loaded with jsPDF.
// Every figure comes from exposurePortfolio.ts, the same functions the dashboard uses.
import { jsPDF } from 'jspdf';
import { brand } from '../config/brand';
import { ATTRIBUTION, ILLUSTRATIVE_NOTE, PROPOSED_RULE, PROPOSED_RULE_SOURCE, PROPOSED_RULE_URL } from '../config/legal';
import type { Rules } from '../types';
import { registerUrl } from './commercialMatch';
import { proposedRule } from './exposure';
import {
  assetLabel,
  budgetRange,
  exposureKpis,
  openQuestions,
  priorityList,
  type Rates,
  reasonText,
  type ReviewedAsset,
  TIMELINE_YEARS,
  timelinePosition,
  withStatus,
} from './exposurePortfolio';
import { formatDate, formatGbp, formatGbpCompact, formatInt } from './format';
import { EXPOSURE_LABEL, EXPOSURE_NOTE, PAYBACK_LABEL, PAYBACK_ORDER } from './labels';
import type { ReportSettings } from './reportSettings';

export interface ReportContext {
  reviewed: readonly ReviewedAsset[];
  rules: Rules;
  rates: Rates;
  settings: ReportSettings;
  illustrative: boolean;
  /** YYYY-MM-DD */
  generated: string;
  /** Date of the certificate data. rules.as_of is the date validity is judged on, which is later for an upload. */
  dataDate: string;
}

type Rgb = [number, number, number];
const PAGE_W = 210;
const PAGE_H = 297;
const M = 16;
const W = PAGE_W - 2 * M;
const TOP = 20;
const BOTTOM = PAGE_H - 20; // content stops here; the footer sits below
const TEXT: Rgb = [15, 27, 43];
const MUTED: Rgb = [86, 98, 114];
const LINE: Rgb = [207, 215, 226];
const SHADE: Rgb = [244, 246, 249];
const MM_PER_PT = 0.3528;
const LEADING = 1.32;

const plural = (n: number, one: string, many = `${one}s`): string => `${formatInt(n)} ${n === 1 ? one : many}`;

/** The built-in PDF fonts only cover Latin-1. Simplify punctuation and accents, and mark anything else with "?". */
export function pdfText(s: string): string {
  return s
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\s+/g, ' ')
    .replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, (ch) => ch.normalize('NFKD').replace(/[^\u0020-\u007e]/g, '') || '?');
}

function hexToRgb(hex: string): Rgb {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

/** Black or white, whichever reads better on the chosen accent. */
function inkOn([r, g, b]: Rgb): Rgb {
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? TEXT : [255, 255, 255];
}

interface TextStyle {
  size?: number;
  bold?: boolean;
  colour?: Rgb;
}

/** A page cursor over jsPDF: wraps text, and starts a new page before anything that would not fit. */
class Page {
  y = TOP;
  /** Content stops here. */
  limit = BOTTOM;
  constructor(readonly doc: jsPDF) {}

  style({ size = 9.5, bold = false, colour = TEXT }: TextStyle = {}): number {
    this.doc.setFont('helvetica', bold ? 'bold' : 'normal');
    this.doc.setFontSize(size);
    this.doc.setTextColor(...colour);
    return size * MM_PER_PT * LEADING;
  }

  wrap(text: string, width: number, style?: TextStyle): string[] {
    this.style(style);
    return this.doc.splitTextToSize(pdfText(text), width) as string[];
  }

  newPage(): void {
    this.doc.addPage();
    this.y = TOP;
  }

  /** Start a new page unless `height` mm still fits. Returns true if it did. */
  need(height: number): boolean {
    if (this.y + height <= this.limit) return false;
    this.newPage();
    return true;
  }

  /** Write wrapped lines at x, breaking across pages line by line. */
  lines(lines: readonly string[], x: number, style?: TextStyle): void {
    for (const line of lines) {
      this.need((style?.size ?? 9.5) * MM_PER_PT * LEADING);
      const lh = this.style(style);
      this.doc.text(line, x, this.y + lh * 0.75);
      this.y += lh;
    }
  }

  paragraph(text: string, style?: TextStyle, gap = 2): void {
    this.lines(this.wrap(text, W, style), M, style);
    this.y += gap;
  }

  section(title: string, intro?: string): void {
    this.newPage();
    this.lines([pdfText(title)], M, { size: 17, bold: true });
    this.y += 2;
    if (intro) this.paragraph(intro, { colour: MUTED }, 4);
  }

  /** A heading kept with at least `next` mm of what follows. */
  heading(title: string, next = 14): void {
    this.need(8 + next);
    this.y += 2;
    this.lines([pdfText(title)], M, { size: 11.5, bold: true });
    this.y += 1;
  }

  rule(): void {
    this.doc.setDrawColor(...LINE);
    this.doc.setLineWidth(0.2);
    this.doc.line(M, this.y, M + W, this.y);
  }
}

interface Column {
  label: string;
  width: number;
  right?: boolean;
  get: (r: ReviewedAsset, index: number) => string;
}

/** Rows grow to fit wrapped cells and are never split; the header repeats on each page. */
function table(p: Page, columns: readonly Column[], rows: readonly ReviewedAsset[]): void {
  const size = 8;
  const pad = 1.5;
  const header = (): void => {
    p.doc.setFillColor(...SHADE);
    p.doc.rect(M, p.y, W, 7, 'F');
    p.style({ size, bold: true, colour: MUTED });
    let x = M;
    for (const c of columns) {
      p.doc.text(c.label, c.right ? x + c.width - pad : x + pad, p.y + 4.7, c.right ? { align: 'right' } : {});
      x += c.width;
    }
    p.y += 7;
  };
  header();
  rows.forEach((r, i) => {
    const cells = columns.map((c) => p.wrap(c.get(r, i), c.width - 2 * pad, { size }));
    const lh = size * MM_PER_PT * LEADING;
    const h = Math.max(...cells.map((c) => c.length)) * lh + 2.6;
    if (p.need(h)) header();
    p.style({ size });
    let x = M;
    columns.forEach((c, j) => {
      cells[j]?.forEach((line, k) => {
        p.doc.text(line, c.right ? x + c.width - pad : x + pad, p.y + 1.3 + lh * (k + 0.75), c.right ? { align: 'right' } : {});
      });
      x += c.width;
    });
    p.y += h;
    p.rule();
  });
}

const dateOr = (d: string | null): string => (d ? formatDate(d) : '-');
const rentOr = (r: ReviewedAsset): string => (r.asset.annual_rent_gbp === null ? '-' : formatGbp(r.asset.annual_rent_gbp));

/** The logo on a white plate, so a dark or transparent one stays readable on the accent. */
function drawLogo(doc: jsPDF, logo: string, y: number, maxW: number, maxH: number): void {
  const { width, height } = doc.getImageProperties(logo);
  const scale = Math.min(maxW / width, maxH / height);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(M, y, width * scale + 6, height * scale + 6, 1.5, 1.5, 'F');
  doc.addImage(logo, M + 3, y + 3, width * scale, height * scale);
}

function cover(p: Page, ctx: ReportContext, accent: Rgb, client: string): void {
  const { doc } = p;
  doc.setFillColor(...accent);
  doc.rect(0, 0, PAGE_W, 112, 'F');
  const ink = inkOn(accent);
  if (ctx.settings.logo) {
    drawLogo(doc, ctx.settings.logo, 18, 60, 22);
  } else {
    p.style({ size: 12, bold: true, colour: ink });
    doc.text(pdfText(ctx.settings.preparedBy || brand.name), M, 26);
  }
  p.y = 62;
  p.lines(p.wrap('2031 EPC exposure report', W, { size: 28, bold: true }), M, { size: 28, bold: true, colour: ink });
  p.y += 2;
  p.lines(p.wrap('Commercial buildings and the proposed EPC B rule', W, { size: 13 }), M, { size: 13, colour: ink });

  p.y = 128;
  const facts: [string, string][] = [
    ['Prepared for', client],
    ...(ctx.settings.preparedBy ? [['Prepared by', ctx.settings.preparedBy] as [string, string]] : []),
    ['Date', formatDate(ctx.generated)],
    ['Certificate data as of', formatDate(ctx.dataDate)],
    ['Buildings reviewed', formatInt(ctx.reviewed.length)],
  ];
  for (const [k, v] of facts) {
    p.lines([k], M, { size: 9, colour: MUTED });
    p.lines(p.wrap(v, W, { size: 13, bold: true }), M, { size: 13, bold: true });
    p.y += 3;
  }
  if (ctx.illustrative) p.paragraph(ILLUSTRATIVE_NOTE, { bold: true });
  p.paragraph('The 2031 rule described in this report is proposed. It is not law yet.', { colour: MUTED });
}

function summary(p: Page, { reviewed, rates, illustrative }: ReportContext): void {
  const k = exposureKpis(reviewed);
  p.section('Executive summary');

  const cards: [string, string][] = [
    ['Buildings reviewed', formatInt(k.buildings)],
    ['Exposed to 2031', formatInt(k.exposed)],
    [illustrative ? 'Annual rent exposed (illustrative)' : 'Annual rent exposed', formatGbpCompact(k.rentExposed)],
    ['EPCs expiring before 2031', formatInt(k.expiringBefore2031)],
    ['Need confirmation', formatInt(k.unmatched + k.checkSize)],
  ];
  const cw = W / cards.length;
  cards.forEach(([label, value], i) => {
    const x = M + i * cw;
    p.doc.setDrawColor(...LINE);
    p.doc.line(x, p.y, x, p.y + 20);
    p.style({ size: 19, bold: true });
    p.doc.text(value, x + 3, p.y + 7);
    const lines = p.wrap(label, cw - 5, { size: 8, colour: MUTED });
    lines.forEach((l, j) => {
      p.doc.text(l, x + 3, p.y + 12 + j * 3.7);
    });
  });
  p.y += 27;

  const exposed = withStatus(reviewed, 'exposed_2031');
  const leases = exposed.filter((r) => r.exposure.lease_ends_before_2031 === true).length;
  const findings: string[] = [];
  findings.push(
    k.exposed === 0
      ? `None of the ${plural(k.buildings, 'building')} is confirmed as exposed to the proposed 2031 rule.`
      : `${formatInt(k.exposed)} of the ${plural(k.buildings, 'building')} ${k.exposed === 1 ? 'is' : 'are'} exposed to the proposed 2031 rule: over 1,000 m² and rated C, D or E on the current certificate.`,
  );
  if (k.exposed > 0) {
    const missing = k.rentUnknown > 0 ? ` Rent was not supplied for ${plural(k.rentUnknown, 'exposed building')}.` : '';
    findings.push(`${formatGbp(k.rentExposed)} of annual rent comes from the exposed buildings.${missing}`);
    findings.push(`Leases on ${formatInt(leases)} of the ${plural(k.exposed, 'exposed building')} end before 2031.`);
  }
  if (k.belowMinimum > 0) findings.push(`${plural(k.belowMinimum, 'building')} ${k.belowMinimum === 1 ? 'is' : 'are'} rated F or G, below today's minimum of EPC E.`);
  const noValid = withStatus(reviewed, 'no_valid_epc').length;
  if (noValid > 0) findings.push(`${plural(noValid, 'building')} ${noValid === 1 ? 'has' : 'have'} no valid EPC on record.`);
  if (k.expiringBefore2031 > 0) {
    findings.push(`${plural(k.expiringBefore2031, 'certificate')} ${k.expiringBefore2031 === 1 ? 'expires' : 'expire'} before 2031, counting every building reviewed. A new assessment may give a different band.`);
  }
  if (k.unmatched + k.checkSize > 0) {
    findings.push(`${plural(k.unmatched + k.checkSize, 'building')} ${k.unmatched + k.checkSize === 1 ? 'needs' : 'need'} confirming before the count is final.`);
  }
  const { areaM2, range } = budgetRange(reviewed, rates);
  if (range && rates.low !== null && rates.high !== null) {
    findings.push(
      `At your rates of £${String(rates.low)} to £${String(rates.high)} per m², upgrading ${formatInt(areaM2)} m² of exposed floor area would cost ${formatGbpCompact(range[0])} to ${formatGbpCompact(range[1])}. This is arithmetic on your rates, not a cost estimate by ${brand.name}.`,
    );
  }
  p.heading('Findings');
  for (const f of findings) bullet(p, f);

  const first = priorityList(reviewed).slice(0, 3);
  if (first.length > 0) {
    p.heading('Look at these first');
    first.forEach((r, i) => {
      bullet(p, `${assetLabel(r.asset)}: ${EXPOSURE_LABEL[r.exposure.status]}. ${reasonText(r)}.`, `${String(i + 1)}.`);
    });
  }

  p.heading('The proposed rule');
  for (const t of PROPOSED_RULE) p.paragraph(t);
}

function bullet(p: Page, text: string, mark = '', style: TextStyle = {}): void {
  bulletLines(p, p.wrap(text, W - 7, style), style, mark);
}

function bulletLines(p: Page, lines: readonly string[], style: TextStyle, mark = ''): void {
  p.need(Math.min(lines.length, 2) * (style.size ?? 9.5) * MM_PER_PT * LEADING);
  const lh = p.style(style);
  p.doc.setFillColor(...TEXT);
  if (mark) p.doc.text(mark, M + 1, p.y + lh * 0.75);
  else p.doc.circle(M + 2.5, p.y + lh * 0.5, 0.45, 'F');
  p.lines(lines, M + 6, style);
  p.y += 1.2;
}

function exposureTable(p: Page, { reviewed, illustrative }: ReportContext): void {
  p.section(
    'All buildings',
    `One row per building, in priority order. Bands, areas and expiry dates come from EPC certificates.${illustrative ? ' Lease ends and rents are illustrative.' : ' Lease ends and rents are as supplied.'}`,
  );
  table(
    p,
    [
      { label: 'Building', width: 40.5, get: (r) => assetLabel(r.asset) },
      { label: 'Postcode', width: 18.5, get: (r) => r.asset.postcode ?? r.asset.certificate?.postcode ?? '-' },
      { label: 'Status', width: 34, get: (r) => EXPOSURE_LABEL[r.exposure.status] },
      { label: 'Band', width: 10, get: (r) => r.asset.certificate?.band_current ?? '-' },
      {
        label: 'Area m²',
        width: 15,
        right: true,
        get: (r) => (r.asset.certificate?.floor_area_m2 == null ? '-' : formatInt(r.asset.certificate.floor_area_m2)),
      },
      { label: 'EPC expires', width: 21.5, get: (r) => dateOr(r.exposure.certificate_expiry) },
      { label: 'Lease ends', width: 21.5, get: (r) => dateOr(r.asset.lease_end) },
      { label: 'Rent a year', width: 17, right: true, get: rentOr },
    ],
    reviewed,
  );
}

function timeline(p: Page, { reviewed, rules, illustrative }: ReportContext, accent: Rgb): void {
  const { doc } = p;
  p.section('Timeline, 2027 to 2031', `When each lease ends and each EPC expires, against the proposed rule.${illustrative ? ' Lease ends are illustrative.' : ''}`);
  const x0 = M + 66;
  const tw = W - 66 - 14;
  const rowH = 6.6;
  const rulePos = timelinePosition(proposedRule(rules).deadline);
  const ruleX = x0 + tw * (rulePos.side === 'in' ? rulePos.fraction : 1);

  const marker = (kind: 'lease' | 'epc', x: number, y: number): void => {
    doc.setLineWidth(0.4);
    if (kind === 'lease') {
      doc.setDrawColor(...TEXT);
      doc.setFillColor(255, 255, 255);
      doc.lines([[1.5, 1.5], [-1.5, 1.5], [-1.5, -1.5]], x, y - 1.5, [1, 1], 'FD', true);
    } else {
      doc.setFillColor(...accent);
      doc.setDrawColor(...TEXT);
      doc.setLineWidth(0.15);
      doc.circle(x, y, 1.25, 'FD');
    }
  };
  const header = (): void => {
    p.style({ size: 8, colour: MUTED });
    marker('lease', M + 2, p.y + 1.6);
    doc.text('Lease ends', M + 5, p.y + 2.6);
    marker('epc', M + 27, p.y + 1.6);
    doc.text('EPC expires', M + 30, p.y + 2.6);
    TIMELINE_YEARS.forEach((year, i) => {
      doc.text(String(year), x0 + (tw * i) / TIMELINE_YEARS.length, p.y + 2.6);
    });
    p.y += 5;
  };
  header();
  for (const r of reviewed) {
    if (p.need(rowH)) header();
    const mid = p.y + rowH / 2;
    const name = p.wrap(assetLabel(r.asset), 52, { size: 8 });
    doc.text(name.length > 1 ? `${name[0] ?? ''}...` : (name[0] ?? ''), M, mid + 1);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.line(x0, mid, x0 + tw, mid);
    for (let i = 0; i <= TIMELINE_YEARS.length; i += 1) {
      const gx = x0 + (tw * i) / TIMELINE_YEARS.length;
      doc.line(gx, p.y, gx, p.y + rowH);
    }
    doc.setDrawColor(...TEXT);
    doc.setLineWidth(0.5);
    doc.setLineDashPattern([1.1, 1.1], 0);
    doc.line(ruleX, p.y, ruleX, p.y + rowH);
    doc.setLineDashPattern([], 0);

    const dates = (
      [
        ['epc', r.exposure.certificate_expiry],
        ['lease', r.asset.lease_end],
      ] as const
    ).flatMap(([kind, date]) => (date ? [{ kind, date, pos: timelinePosition(date) }] : []));
    for (const side of ['before', 'after'] as const) {
      const off = dates.filter((d) => d.pos.side === side);
      off.forEach((d, i) => {
        const y = mid + (off.length === 2 ? (i === 0 ? 1.55 : -1.55) : 0);
        const x = side === 'before' ? x0 - 11 : x0 + tw + 3;
        marker(d.kind, x, y);
        p.style({ size: 7, colour: MUTED });
        doc.text(d.date.slice(0, 4), x + 2.4, y + 0.9);
      });
    }
    for (const d of dates) if (d.pos.side === 'in') marker(d.kind, x0 + tw * d.pos.fraction, mid);
    p.y += rowH;
  }
  p.y += 3;
  p.paragraph('The dashed line marks 2031, when the proposed rule would start. The exact date is not confirmed. Dates outside 2027 to 2031 are shown at the edges with their year.', { size: 8, colour: MUTED });
}

function priorities(p: Page, { reviewed, illustrative }: ReportContext): void {
  const items = priorityList(reviewed);
  p.section(
    'Priority list',
    `Sorted by status, then by the lease that ends soonest, then by rent. There is no hidden score.${illustrative ? ' Lease ends and rents are illustrative.' : ''}`,
  );
  if (items.length === 0) {
    p.paragraph('No buildings need attention on the information supplied.');
    return;
  }
  table(
    p,
    [
      { label: '', width: 9, right: true, get: (_, i) => String(i + 1) },
      { label: 'Building', width: 55, get: (r) => assetLabel(r.asset) },
      { label: 'Status', width: 42, get: (r) => EXPOSURE_LABEL[r.exposure.status] },
      { label: 'Why', width: W - 106, get: reasonText },
    ],
    items,
  );
}

function exposedBlocks(p: Page, { reviewed, illustrative }: ReportContext): void {
  const items = withStatus(reviewed, 'exposed_2031');
  if (items.length === 0) return;
  p.section(
    'Exposed buildings in detail',
    "Recommendations are quoted from each certificate, grouped by the energy assessor's own payback category. They are evidence for a specialist, not a result of the 7-year payback test.",
  );
  const small: TextStyle = { size: 8.5 };
  const lh = 8.5 * MM_PER_PT * LEADING;
  for (const r of items) {
    const c = r.asset.certificate;
    if (!c) continue;
    const groups = PAYBACK_ORDER.map((type) => ({ type, recs: (c.recs ?? []).filter((x) => x.payback_type === type) })).filter((g) => g.recs.length > 0);
    // Measure first, so a block that fits on one page is never split.
    const recLines = groups.reduce(
      (sum, g) => sum + lh + 1 + g.recs.reduce((s, x) => s + p.wrap(x.text || 'No description given', W - 7, small).length * lh + 1.2, 0),
      0,
    );
    const height = 34 + (groups.length > 0 ? recLines : lh + 2);
    p.need(Math.min(height, BOTTOM - TOP));

    p.rule();
    p.y += 2.5;
    p.lines(p.wrap(assetLabel(r.asset), W, { size: 12, bold: true }), M, { size: 12, bold: true });
    p.paragraph(`${reasonText(r)}${illustrative ? ' (lease and rent illustrative)' : ''}`, { size: 9, colour: MUTED }, 1.5);
    const facts: [string, string][] = [
      ['Band', c.score_current === null ? c.band_current : `${c.band_current} (score ${String(c.score_current)})`],
      ['Certificate area', c.floor_area_m2 === null ? 'Unknown' : `${formatInt(c.floor_area_m2)} m²`],
      ['Certificate date', formatDate(c.lodgement_date)],
      ['Valid until', dateOr(r.exposure.certificate_expiry)],
      ['Postcode', r.asset.postcode ?? c.postcode ?? '-'],
    ];
    facts.forEach(([k, v], i) => {
      const x = M + (i * W) / facts.length;
      p.style({ size: 7.5, colour: MUTED });
      p.doc.text(k, x, p.y + 2.5);
      p.style({ size: 9, bold: true });
      p.doc.text(pdfText(v), x, p.y + 6.8);
    });
    p.y += 9.5;
    const url = registerUrl(c);
    if (url && c.certificate_number) {
      p.style({ size: 8.5 });
      const label = `Certificate ${c.certificate_number} on the EPC register`;
      p.doc.textWithLink(label, M, p.y + 3, { url });
      p.doc.setDrawColor(...TEXT);
      p.doc.setLineWidth(0.15);
      p.doc.line(M, p.y + 3.6, M + p.doc.getTextWidth(label), p.y + 3.6);
      p.y += 6;
    }
    if (groups.length === 0) p.paragraph('No recommendations are published for this certificate.', { ...small, colour: MUTED });
    for (const g of groups) {
      p.need(lh * 2 + 2); // keep the group title with its first recommendation
      p.lines([`${PAYBACK_LABEL[g.type]} payback (${String(g.recs.length)})`], M, { ...small, bold: true });
      p.y += 0.6;
      for (const x of g.recs) bullet(p, x.text || 'No description given', undefined, small);
    }
    p.y += 4;
  }
}

function questions(p: Page, { reviewed, rules }: ReportContext): void {
  const items = reviewed.map((r) => ({ r, qs: openQuestions(r, rules) })).filter((x) => x.qs.length > 0);
  p.section('Questions to resolve', 'Answers to these would change or complete the results.');
  if (items.length === 0) {
    p.paragraph('None. Every building has a certificate, a rent and a lease end.');
    return;
  }
  for (const { r, qs } of items) {
    p.need(16);
    p.lines(p.wrap(`${assetLabel(r.asset)} (${r.asset.asset_id})`, W, { bold: true }), M, { bold: true });
    p.lines([EXPOSURE_LABEL[r.exposure.status]].map(pdfText), M, { size: 8.5, colour: MUTED });
    p.y += 0.8;
    for (const q of qs) bullet(p, q);
    p.y += 2;
  }
}

function method(p: Page, { reviewed, rules, illustrative, dataDate }: ReportContext): void {
  p.section('Method, sources and limitations');
  p.heading('How buildings are matched');
  p.paragraph(
    'A building is matched to a certificate by its Unique Property Reference Number (UPRN). Where there is no UPRN match, or its certificate is at a different postcode from the one supplied, the user chooses from the possible certificates and can confirm the address on the public register. Nothing is chosen automatically, and a neighbouring building is never used as a stand-in.',
  );
  p.heading('What each status means');
  for (const s of [...new Set(reviewed.map((r) => r.exposure.status))]) bullet(p, `${EXPOSURE_LABEL[s]}: ${EXPOSURE_NOTE[s]}`);
  p.heading('Limitations');
  for (const t of [
    'This is a screening of data. It is not an energy assessment, a valuation or legal advice.',
    'The 2031 rule is proposed and needs secondary legislation. Its details, including how the 1,000 m² size is measured, may change.',
    'Certificates do not show whether a building is let, or who owns it. Tenure is as supplied.',
    'A newer certificate may exist that is not in this data. Check the register before acting.',
    'Exemptions, including the 7-year payback test, have not been assessed. Payback categories on certificates are the energy assessor’s own.',
    'Flood risk is not assessed in this report.',
    `Certificates are treated as valid or expired as of ${formatDate(rules.as_of)}, for ${String(rules.data_quality.epc_valid_years)} years from their date. The certificate data itself is from ${formatDate(dataDate)}.`,
    illustrative ? ILLUSTRATIVE_NOTE : 'Rents, lease ends, building areas and tenure are as supplied and have not been checked.',
  ]) {
    bullet(p, t);
  }
  p.heading('Sources');
  p.paragraph('Certificates and recommendations: Energy Performance of Buildings register, England and Wales (MHCLG).');
  p.need(6);
  p.style();
  p.doc.textWithLink(`Proposed rule: ${PROPOSED_RULE_SOURCE} (link)`, M, p.y + 3.3, { url: PROPOSED_RULE_URL });
  p.y += 7;
  p.paragraph(ATTRIBUTION, { size: 7.5, colour: MUTED });
}

/** First `max` lines, ending in "..." when some were cut. */
const clip = (lines: readonly string[], max: number): string[] =>
  lines.length <= max ? [...lines] : [...lines.slice(0, max - 1), `${lines[max - 1] ?? ''}...`];

/** One building on one A4 page. Recommendations are cut to fit; everything else always shows. */
export function buildOnePagePdf(ctx: Omit<ReportContext, 'reviewed' | 'rates'>, item: ReviewedAsset): jsPDF {
  const { rules, settings, illustrative } = ctx;
  const { asset, exposure } = item;
  const c = asset.certificate;
  if (!c) throw new Error('choose a certificate for this building first');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  const accent = hexToRgb(settings.accent);
  const name = assetLabel(asset);
  doc.setProperties({ title: `2031 EPC exposure: ${pdfText(name)}`, author: settings.preparedBy || brand.name, creator: brand.name });
  doc.setLanguage('en-GB');
  const p = new Page(doc);

  doc.setFillColor(...accent);
  doc.rect(0, 0, PAGE_W, 30, 'F');
  const ink = inkOn(accent);
  if (settings.logo) drawLogo(doc, settings.logo, 6, 50, 12);
  else {
    const [by] = p.wrap(settings.preparedBy || brand.name, 90, { size: 12, bold: true });
    p.style({ size: 12, bold: true, colour: ink });
    doc.text(by ?? '', M, 17);
  }
  p.style({ size: 10, colour: ink });
  doc.text('2031 EPC exposure: one building', M + W, 14, { align: 'right' });
  doc.text(formatDate(ctx.generated), M + W, 19.5, { align: 'right' });

  p.y = 37;
  const title: TextStyle = { size: 18, bold: true };
  p.lines(clip(p.wrap(name, W, title), 2), M, title);
  const credits = [
    asset.postcode ?? c.postcode,
    settings.clientName && `Prepared for ${settings.clientName}`,
    settings.logo && settings.preparedBy && `Prepared by ${settings.preparedBy}`,
  ].filter(Boolean);
  p.lines(clip(p.wrap(credits.join('  |  '), W, { colour: MUTED }), 2), M, { colour: MUTED });
  p.y += 4;
  p.paragraph(EXPOSURE_LABEL[exposure.status], { size: 13, bold: true }, 0.5);
  p.paragraph(EXPOSURE_NOTE[exposure.status], { size: 10.5 }, 4);

  const note = illustrative ? ' (illustrative)' : '';
  const facts: [string, string][] = [
    ['Band', c.score_current === null ? c.band_current : `${c.band_current} (score ${String(c.score_current)})`],
    ['Certificate area', c.floor_area_m2 === null ? 'Unknown' : `${formatInt(c.floor_area_m2)} m²`],
    ['Certificate date', formatDate(c.lodgement_date)],
    [exposure.status === 'no_valid_epc' ? 'Expired' : 'Valid until', dateOr(exposure.certificate_expiry)],
    ...(asset.building_area_m2 === null ? [] : [[`Building area${note}`, `${formatInt(asset.building_area_m2)} m²`] as [string, string]]),
    ...(asset.annual_rent_gbp === null ? [] : [[`Annual rent${note}`, formatGbp(asset.annual_rent_gbp)] as [string, string]]),
    ...(asset.lease_end === null ? [] : [[`Lease ends${note}`, formatDate(asset.lease_end)] as [string, string]]),
  ];
  facts.forEach(([k, v], i) => {
    const x = M + ((i % 4) * W) / 4;
    const y = p.y + Math.floor(i / 4) * 12;
    p.style({ size: 7.5, colour: MUTED });
    doc.text(k, x, y + 2.5);
    p.style({ size: 10.5, bold: true });
    doc.text(pdfText(v), x, y + 7.2);
  });
  p.y += Math.ceil(facts.length / 4) * 12 + 1;
  const url = registerUrl(c);
  if (url && c.certificate_number) {
    p.style({ size: 8.5 });
    const label = `Certificate ${c.certificate_number} on the EPC register`;
    doc.textWithLink(label, M, p.y + 3, { url });
    doc.setDrawColor(...TEXT);
    doc.setLineWidth(0.15);
    doc.line(M, p.y + 3.6, M + doc.getTextWidth(label), p.y + 3.6);
    p.y += 6;
  }

  p.heading('The proposed rule');
  p.paragraph(PROPOSED_RULE.join(' '), { size: 9 }, 1);

  // Measure what must follow, so the recommendations only use the space left.
  const small: TextStyle = { size: 8.5 };
  const tiny: TextStyle = { size: 7, colour: MUTED };
  const lh = 8.5 * MM_PER_PT * LEADING;
  const asks = openQuestions(item, rules).slice(0, 4).map((q) => clip(p.wrap(q, W - 7, small), 2));
  const limits = p.wrap(
    `This is a screening of EPC data, not an energy assessment, a valuation or legal advice. Exemptions, the 7-year payback test and flood risk are not assessed. Certificates do not show whether a building is let or who owns it. Certificate data is from ${formatDate(ctx.dataDate)}, and a newer certificate may exist. Payback categories are the energy assessor's own, not a result of the payback test.${illustrative ? ` ${ILLUSTRATIVE_NOTE}` : ''}`,
    W,
    small,
  );
  const credit = p.wrap(ATTRIBUTION, W, tiny);
  const HEADING = 9;
  const tail =
    (asks.length > 0 ? HEADING + asks.reduce((sum, a) => sum + a.length * lh + 1.2, 0) : 0) +
    HEADING + limits.length * lh + 2 + credit.length * 7 * MM_PER_PT * LEADING;
  const floor = PAGE_H - 12 - tail;

  const recs = PAYBACK_ORDER.flatMap((type) => (c.recs ?? []).filter((r) => r.payback_type === type));
  if (recs.length > 0) {
    const counts = PAYBACK_ORDER.map((t) => [t, recs.filter((r) => r.payback_type === t).length] as const).filter(([, n]) => n > 0);
    p.heading('Recommendations on the certificate', 0);
    p.paragraph(`By the assessor's payback category: ${counts.map(([t, n]) => `${formatInt(n)} ${PAYBACK_LABEL[t].toLowerCase()}`).join(', ')}.`, small, 1);
    let shown = 0;
    for (const r of recs) {
      const lines = clip(p.wrap(`${PAYBACK_LABEL[r.payback_type]}: ${r.text || 'No description given'}`, W - 7, small), 2);
      const last = shown === recs.length - 1;
      if (p.y + lines.length * lh + 1.2 + (last ? 0 : lh + 1.2) > floor) break;
      bulletLines(p, lines, small);
      shown += 1;
    }
    if (shown < recs.length) p.paragraph(`${shown > 0 ? 'And ' : ''}${formatInt(recs.length - shown)} more on the EPC register.`, { ...small, colour: MUTED }, 0);
  }

  // Page.need would start a second page at BOTTOM; the measured tail may use the space where the footer normally sits.
  p.limit = PAGE_H - 8;
  if (asks.length > 0) {
    p.heading('To confirm', 0);
    for (const a of asks) bulletLines(p, a, small);
  }
  p.heading('Limitations and sources', 0);
  p.lines(limits, M, small);
  p.y += 2;
  p.lines(credit, M, tiny);
  return doc;
}

export function buildReportPdf(ctx: ReportContext): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  const client = ctx.settings.clientName || (ctx.illustrative ? brand.sampleOwner : 'Client name not set');
  const accent = hexToRgb(ctx.settings.accent);
  doc.setProperties({ title: `2031 EPC exposure report: ${client}`, author: ctx.settings.preparedBy || brand.name, creator: brand.name });
  doc.setLanguage('en-GB');

  const p = new Page(doc);
  cover(p, ctx, accent, client);
  summary(p, ctx);
  exposureTable(p, ctx);
  timeline(p, ctx, accent);
  priorities(p, ctx);
  exposedBlocks(p, ctx);
  questions(p, ctx);
  method(p, ctx);

  const pages = doc.getNumberOfPages();
  for (let i = 2; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFillColor(...accent);
    doc.rect(0, 0, PAGE_W, 2.5, 'F');
    p.style({ size: 7.5, colour: MUTED });
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.line(M, PAGE_H - 14, M + W, PAGE_H - 14);
    const [name] = p.wrap(client, 95, { size: 7.5, colour: MUTED });
    doc.text(`${name ?? ''}${ctx.illustrative ? '  |  Illustrative sample' : ''}  |  Proposed rule, not law yet`, M, PAGE_H - 9.5);
    doc.text(`Page ${String(i)} of ${String(pages)}`, M + W, PAGE_H - 9.5, { align: 'right' });
  }
  return doc;
}
