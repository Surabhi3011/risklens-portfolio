import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Papa from 'papaparse';
import { describe, expect, it } from 'vitest';
import type { CommercialAsset, CommercialCertificate } from '../types';
import { buildExposureCsv } from './commercialCsv';
import { priorityList, reasonText, reviewPortfolio } from './exposurePortfolio';
import { parseRules } from './loadData';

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
const reviewed = reviewPortfolio(PORTFOLIO, rules);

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

describe('buildExposureCsv', () => {
  const parse = (illustrative: boolean): Record<string, string>[] =>
    Papa.parse<Record<string, string>>(buildExposureCsv(reviewed, rules, illustrative), { header: true }).data;

  it('exports every building with its status, payback counts and register link', () => {
    const rows = parse(false);
    expect(rows).toHaveLength(PORTFOLIO.length);
    expect(rows.find((r) => r.asset_id === 'first')).toMatchObject({
      exposure_status: 'Exposed 2031',
      matched_by: 'UPRN',
      certificate_expiry: '2033-06-01',
      lease_ends_before_2031: 'true',
      recommendations_short_payback: '1',
      register_link: 'https://find-energy-certificate.service.gov.uk/energy-certificate/1111-2222-3333-4444-5555',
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
