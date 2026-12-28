import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Papa from 'papaparse';
import { describe, expect, it } from 'vitest';
import type { CommercialAsset, CommercialCertificate } from '../types';
import { buildExposureCsv } from './commercialCsv';
import { budgetRange, exposureKpis, openQuestions, priorityList, reasonText, reviewPortfolio, timelinePosition } from './exposurePortfolio';
import { parseCommercialSample, parseRules } from './loadData';

const rules = parseRules(
  JSON.parse(readFileSync(fileURLToPath(new URL('../../public/config/rules.json', import.meta.url)), 'utf-8')) as unknown,
);
const cert = (over: Partial<CommercialCertificate> = {}): CommercialCertificate => ({
  certificate_number: '1111-2222-3333-4444-5555',
  uprn: '1',
  postcode: 'LS1 1AA',
  la_name: 'Leeds',
  band_current: 'D',
  score_current: 90,
  floor_area_m2: 2000,
  lodgement_date: '2023-06-01',
  property_type: 'Office',
  recs: [{ item: 1, text: 'Fit LEDs', payback_type: 'short' }],
  ...over,
});
const asset = (asset_id: string, over: Partial<CommercialAsset> = {}): CommercialAsset => ({
  asset_id,
  asset_name: null,
  uprn: null,
  postcode: 'LS1 1AA',
  tenure: 'rented',
  building_area_m2: null,
  annual_rent_gbp: 100_000,
  lease_end: '2029-01-01',
  certificate: cert(),
  candidates: [],
  none_match: false,
  ...over,
});

const PORTFOLIO = [
  asset('later', { lease_end: '2030-01-01' }),
  asset('no-lease', { lease_end: null }),
  asset('same-lease-low-rent', { lease_end: '2028-03-24', annual_rent_gbp: null }),
  asset('first', { lease_end: '2028-03-24', annual_rent_gbp: 420_000 }),
  asset('unmatched', { certificate: null, candidates: [cert()] }),
  asset('minimum', { certificate: cert({ band_current: 'F' }) }),
  asset('expired', { certificate: cert({ lodgement_date: '2014-05-01' }) }),
  asset('good', { certificate: cert({ band_current: 'A' }) }),
  asset('owner', { tenure: 'owner_occupied' }),
];
const reviewed = reviewPortfolio(
  PORTFOLIO.map((a) => ({ ...a, certificate: a.certificate && { ...a.certificate, certificate_number: `cert-${a.asset_id}` } })),
  rules,
);

describe('priority list', () => {
  it('sorts by status, then lease end, then rent, and leaves out buildings that need nothing', () => {
    expect(priorityList(reviewed).map((r) => r.asset.asset_id)).toEqual([
      'minimum', 'expired', 'first', 'same-lease-low-rent', 'later', 'no-lease', 'unmatched',
    ]);
  });

  it('gives the reason in words', () => {
    const reason = (id: string): string | undefined => {
      const r = reviewed.find((x) => x.asset.asset_id === id);
      return r && reasonText(r);
    };
    expect(reason('first')).toBe('Band D, lease ends 2028, £420k rent');
    expect(reason('same-lease-low-rent')).toBe('Band D, lease ends 2028, rent not supplied');
    expect(reason('expired')).toBe('Certificate expired 2024, lease ends 2029, £100k rent');
    expect(reason('unmatched')).toBe('1 possible certificate, lease ends 2029, £100k rent');
  });
});

describe('exposureKpis', () => {
  it('counts exposed buildings and their rent, and says what is missing', () => {
    expect(exposureKpis(reviewed)).toEqual({
      buildings: 9,
      exposed: 4,
      rentExposed: 620_000, // later 100k + no-lease 100k + first 420k; one rent unknown
      rentUnknown: 1,
      belowMinimum: 1,
      expiringBefore2031: 0,
      expired: 1,
      unmatched: 1,
      checkSize: 0,
    });
  });
});

describe('budgetRange', () => {
  it('uses only the rates the user enters', () => {
    expect(budgetRange(reviewed, { low: null, high: null })).toEqual({ areaM2: 8000, range: null });
    expect(budgetRange(reviewed, { low: 50, high: null }).range).toBeNull();
    expect(budgetRange(reviewed, { low: 80, high: 50 }).range).toBeNull();
    expect(budgetRange(reviewed, { low: 50, high: 80 }).range).toEqual([400_000, 640_000]);
  });
});

describe('one certificate used for two buildings', () => {
  const pair = reviewPortfolio([asset('a'), asset('b'), asset('c', { certificate: cert({ certificate_number: 'other' }) })], rules);

  it('counts its floor area once and asks about it', () => {
    expect(budgetRange(pair, { low: null, high: null }).areaM2).toBe(4000);
    expect(pair.map((r) => r.sharedWith)).toEqual([['b'], ['a'], []]);
    expect(pair[0] && openQuestions(pair[0], rules)).toEqual(['The same certificate is used for b. Is this one building or two?']);
    expect(pair[0] && reasonText(pair[0])).toMatch(/certificate shared with another building$/);
  });
});

describe('openQuestions', () => {
  const questions = (over: Partial<CommercialAsset>): string[] =>
    reviewPortfolio([asset('x', over)], rules).flatMap((r) => openQuestions(r, rules));

  it('asks nothing when the facts are complete', () => {
    expect(questions({})).toEqual([]);
  });

  it('asks for whatever would change or complete the result', () => {
    expect(questions({ certificate: null, candidates: [cert(), cert()] })).toEqual([
      'Which of the 2 possible certificates is this building?',
    ]);
    expect(questions({ certificate: null, candidates: [cert()], none_match: true })[0]).toMatch(/^None of the 1 possible certificate was confirmed/);
    expect(questions({ certificate: null })[0]).toMatch(/^No certificate over 1,000 m² was found/);
    expect(questions({ certificate: cert({ lodgement_date: '2014-05-01' }) })[0]).toMatch(/^Is there a newer EPC/);
    expect(questions({ certificate: cert({ floor_area_m2: 600 }) })[0]).toMatch(/^What is the floor area of the whole building/);
    expect(questions({ building_area_m2: 900 })[0]).toBe(
      'The certificate records 2,000 m² but the building area supplied is 900 m². Which is right?',
    );
    expect(questions({ annual_rent_gbp: null, lease_end: null })).toEqual(['What is the annual rent?', 'When does the lease end?']);
  });

  it('asks nothing about owner-occupied buildings', () => {
    expect(questions({ tenure: 'owner_occupied', certificate: null })).toEqual([]);
  });
});

describe('timelinePosition', () => {
  it('places dates on the 2027 to 2031 axis and marks those off either end', () => {
    expect(timelinePosition('2026-12-31')).toEqual({ side: 'before' });
    expect(timelinePosition('2027-01-01')).toEqual({ side: 'in', fraction: 0 });
    expect(timelinePosition('2031-12-31').side).toBe('in');
    expect(timelinePosition('2032-01-01')).toEqual({ side: 'after' });
  });
});

describe('the published sample', () => {
  const sample = parseCommercialSample(
    JSON.parse(readFileSync(fileURLToPath(new URL('../../public/data/commercial_sample.json', import.meta.url)), 'utf-8')) as unknown,
  );
  const r = reviewPortfolio(sample, rules);

  it('has 24 buildings in at least 8 local authorities, covering every status', () => {
    expect(sample).toHaveLength(24);
    expect(new Set(sample.map((a) => a.certificate?.la_name)).size).toBeGreaterThanOrEqual(8);
    expect(new Set(r.map((x) => x.exposure.status)).size).toBe(8);
  });
});

describe('buildExposureCsv', () => {
  const parse = (illustrative: boolean): Record<string, string>[] =>
    Papa.parse<Record<string, string>>(buildExposureCsv(reviewed, rules, illustrative), { header: true }).data;

  it('exports every building with its status, payback counts and register link', () => {
    const rows = parse(false);
    expect(rows).toHaveLength(PORTFOLIO.length);
    expect(rows.find((r) => r.asset_id === 'first')).toMatchObject({
      exposure_status: 'Exposed 2031',
      matched_by: 'UPRN',
      certificate_expiry: '2033-05-31',
      lease_ends_before_2031: 'true',
      recommendations_short_payback: '1',
      register_link: 'https://find-energy-certificate.service.gov.uk/energy-certificate/cert-first',
      rent_and_lease_basis: 'Supplied by client',
    });
  });

  it('labels sample rents and leases as illustrative', () => {
    expect(new Set(parse(true).map((r) => r.rent_and_lease_basis))).toEqual(new Set(['Illustrative']));
  });

  it('neutralises spreadsheet formulas in client text', () => {
    const csv = buildExposureCsv(reviewPortfolio([asset('=1+1', { asset_name: '@SUM(A1)' })], rules), rules, false);
    expect(csv).toContain("'=1+1");
    expect(csv).toContain("'@SUM(A1)");
  });
});
