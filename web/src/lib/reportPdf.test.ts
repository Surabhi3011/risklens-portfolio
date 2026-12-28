import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { CommercialAsset } from '../types';
import { reviewPortfolio } from './exposurePortfolio';
import { parseCommercialSample, parseRules } from './loadData';
import { buildReportPdf, pdfText } from './reportPdf';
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
