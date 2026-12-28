import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { CommercialAsset } from '../types';
import { reviewPortfolio } from './exposurePortfolio';
import { parseCommercialSample, parseRules } from './loadData';
import { buildOnePagePdf, buildReportPdf, pdfText } from './reportPdf';
import { DEFAULT_SETTINGS, parseSettings } from './reportSettings';

const read = (rel: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf-8')) as unknown;
const rules = parseRules(read('../../public/config/rules.json'));
const sample = parseCommercialSample(read('../../public/data/commercial_sample.json'));

const build = (assets: readonly CommercialAsset[], illustrative = false) =>
  buildReportPdf({
    reviewed: reviewPortfolio(assets, rules),
    rules,
    rates: { low: null, high: null },
    settings: DEFAULT_SETTINGS,
    illustrative,
    generated: '2026-12-29',
    dataDate: rules.as_of,
  });

describe('buildReportPdf', () => {
  it('builds the sample report (REPORT_OUT=public/sample-report.pdf writes the published copy)', () => {
    const doc = build(sample, true);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(8);
    const out = process.env.REPORT_OUT;
    if (out) writeFileSync(out, Buffer.from(doc.output('arraybuffer')));
  });

  it('copes with one building, none exposed, and 500 rows', () => {
    const [one] = sample;
    if (!one) throw new Error('empty sample');
    expect(build([one]).getNumberOfPages()).toBeGreaterThan(5);
    expect(build([{ ...one, certificate: null, candidates: [], annual_rent_gbp: null, lease_end: null }]).getNumberOfPages()).toBeGreaterThan(5);
    const many = Array.from({ length: 500 }, (_, i) => ({ ...(sample[i % sample.length] ?? one), asset_id: `R${String(i)}` }));
    expect(build(many).getNumberOfPages()).toBeGreaterThan(50);
  });
});

describe('buildOnePagePdf', () => {
  const onePage = (a: CommercialAsset, settings = DEFAULT_SETTINGS) => {
    const [item] = reviewPortfolio([a], rules);
    if (!item) throw new Error('no building');
    return buildOnePagePdf({ rules, settings, illustrative: true, generated: '2026-12-29', dataDate: rules.as_of }, item);
  };
  const matched = sample.filter((a) => a.certificate);

  it('fits every matched sample building on one page', () => {
    expect(matched.length).toBeGreaterThan(20);
    for (const a of matched) expect(onePage(a).getNumberOfPages()).toBe(1);
    const [first] = matched;
    const out = process.env.ONE_PAGE_OUT;
    if (out && first) writeFileSync(out, Buffer.from(onePage(matched.find((a) => a.asset_id === 'NG-16') ?? first).output('arraybuffer')));
  });

  it('stays on one page with long names, many long recommendations and every question open', () => {
    const [a] = matched;
    if (!a?.certificate) throw new Error('no certificate');
    const long = 'A very long piece of text that wraps again and again '.repeat(20);
    const recs = Array.from({ length: 60 }, (_, item) => ({ item, text: long, payback_type: 'long' as const }));
    const worst = { ...a, asset_name: long, building_area_m2: 900, annual_rent_gbp: null, lease_end: null, certificate: { ...a.certificate, band_current: 'C' as const, floor_area_m2: 2000, recs } };
    const doc = onePage(worst, { ...DEFAULT_SETTINGS, clientName: long, preparedBy: long });
    expect(doc.getNumberOfPages()).toBe(1);
    if (process.env.ONE_PAGE_OUT) writeFileSync(`${process.env.ONE_PAGE_OUT}.worst.pdf`, Buffer.from(doc.output('arraybuffer')));
  });

  it('refuses a building with no certificate chosen', () => {
    const [a] = sample.filter((x) => !x.certificate);
    expect(() => a && onePage(a)).toThrow(/choose a certificate/);
  });
});

describe('pdfText', () => {
  it('keeps Latin-1 and simplifies the rest', () => {
    expect(pdfText('£420k – 1,000 m² “Mill’s” café…')).toBe('£420k - 1,000 m² "Mill\'s" café...');
    expect(pdfText('Łódź ≤ 中')).toBe('?\u00f3dz ? ?');
  });
});

describe('parseSettings', () => {
  it('drops anything unexpected in storage', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('not json')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"clientName":"Acme","accent":"red","logo":"https://x/y.png"}')).toEqual(DEFAULT_SETTINGS);
  });
});
