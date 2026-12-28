import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { CommercialCertificate, ExposureInput, ExposureStatus } from '../types';
import { assessExposure, certificateExpiry, countByPayback } from './exposure';
import { parseRules } from './loadData';

const rules = parseRules(
  JSON.parse(readFileSync(fileURLToPath(new URL('../../public/config/rules.json', import.meta.url)), 'utf-8')) as unknown,
);

const cert = (over: Partial<CommercialCertificate> = {}): CommercialCertificate => ({
  certificate_number: '0000-0000-0000-0000-0000',
  uprn: '1',
  postcode: 'LS1 1AA',
  la_name: 'Leeds',
  band_current: 'D',
  score_current: 90,
  floor_area_m2: 2400,
  lodgement_date: '2023-06-01',
  property_type: 'Office',
  recs: [],
  ...over,
});
const input = (over: Partial<ExposureInput> = {}): ExposureInput => ({
  tenure: 'rented',
  certificate: cert(),
  building_area_m2: null,
  lease_end: null,
  ...over,
});
const status = (over: Partial<ExposureInput>): ExposureStatus => assessExposure(input(over), rules).status;

describe('exposure status', () => {
  it('owner-occupied is out of scope before any other check', () => {
    expect(status({ tenure: 'owner_occupied' })).toBe('out_of_scope');
    expect(status({ tenure: 'owner_occupied', certificate: null })).toBe('out_of_scope');
    expect(status({ tenure: 'owner_occupied', certificate: cert({ band_current: 'G' }) })).toBe('out_of_scope');
  });

  it('unmatched when no certificate is selected', () => {
    expect(status({ certificate: null, building_area_m2: 500 })).toBe('unmatched');
  });

  it('expired certificate means no valid EPC on record, whatever the band', () => {
    expect(status({ certificate: cert({ lodgement_date: '2015-01-01', band_current: 'A' }) })).toBe('no_valid_epc');
    expect(status({ certificate: cert({ lodgement_date: '2015-01-01', band_current: 'G' }) })).toBe('no_valid_epc');
  });

  it('F and G are below today’s minimum at any size', () => {
    expect(status({ certificate: cert({ band_current: 'F' }) })).toBe('below_minimum');
    expect(status({ certificate: cert({ band_current: 'G', floor_area_m2: 200 }) })).toBe('below_minimum');
  });

  it.each(['C', 'D', 'E'] as const)('band %s over 1,000 m² is exposed', (band_current) => {
    expect(status({ certificate: cert({ band_current }) })).toBe('exposed_2031');
  });

  it('small certificate, C to E: check the building size unless the supplied area settles it', () => {
    const small = cert({ floor_area_m2: 600 });
    expect(status({ certificate: small })).toBe('check_building_size');
    expect(status({ certificate: small, building_area_m2: 3000 })).toBe('check_building_size');
    expect(status({ certificate: small, building_area_m2: 900 })).toBe('below_threshold');
  });

  it('A and B meet B today', () => {
    expect(status({ certificate: cert({ band_current: 'A' }) })).toBe('meets_b');
    expect(status({ certificate: cert({ band_current: 'B', floor_area_m2: 600 }) })).toBe('meets_b');
  });

  it('a supplied building area of 1,000 m² or less is checked before Meets B', () => {
    expect(status({ certificate: cert({ band_current: 'B', floor_area_m2: 600 }), building_area_m2: 800 })).toBe('below_threshold');
  });

  it('a large certificate is exposed even if the client’s building area says otherwise', () => {
    expect(status({ building_area_m2: 800 })).toBe('exposed_2031');
  });
});

describe('area boundary', () => {
  it.each([
    [999, 'check_building_size'],
    [1000, 'check_building_size'],
    [1000.1, 'exposed_2031'],
  ] as const)('certificate of %d m² -> %s', (floor_area_m2, expected) => {
    expect(status({ certificate: cert({ floor_area_m2 }) })).toBe(expected);
  });

  it.each([
    [1000, 'below_threshold'],
    [1000.1, 'check_building_size'],
  ] as const)('building of %d m² with a small certificate -> %s', (building_area_m2, expected) => {
    expect(status({ certificate: cert({ floor_area_m2: 600 }), building_area_m2 })).toBe(expected);
  });

  it('an unknown certificate area is never assumed to be over the threshold', () => {
    expect(status({ certificate: cert({ floor_area_m2: null }) })).toBe('check_building_size');
  });
});

describe('expiry boundary (as_of 2026-11-09)', () => {
  it('a certificate expires the day before its tenth anniversary', () => {
    expect(status({ certificate: cert({ lodgement_date: '2016-11-10' }) })).toBe('exposed_2031');
    expect(status({ certificate: cert({ lodgement_date: '2016-11-09' }) })).toBe('no_valid_epc');
  });

  it.each([
    ['2010-07-05', '2020-07-04'],
    ['2016-02-29', '2026-02-28'],
    ['2016-03-01', '2026-02-28'],
    ['2018-03-01', '2028-02-29'],
  ])('lodged %s expires %s, as on the EPC register (checked 28 December 2026)', (lodged, expiry) => {
    expect(certificateExpiry(lodged, rules)).toBe(expiry);
  });
});

describe('flags', () => {
  const flags = (over: Partial<ExposureInput>) => assessExposure(input(over), rules);

  it('certificate expires before 2031', () => {
    expect(flags({ certificate: cert({ lodgement_date: '2021-01-01' }) }).certificate_expires_before_2031).toBe(true);
    expect(flags({ certificate: cert({ lodgement_date: '2021-01-02' }) }).certificate_expires_before_2031).toBe(false);
  });

  it('is unknown, not false, without a valid certificate', () => {
    expect(flags({ certificate: null }).certificate_expires_before_2031).toBeNull();
    expect(flags({ certificate: cert({ lodgement_date: '2015-01-01' }) }).certificate_expires_before_2031).toBeNull();
  });

  it('lease ends before 2031, and unknown when no lease date is supplied', () => {
    expect(flags({ lease_end: '2030-12-31' }).lease_ends_before_2031).toBe(true);
    expect(flags({ lease_end: '2031-01-01' }).lease_ends_before_2031).toBe(false);
    expect(flags({ lease_end: null }).lease_ends_before_2031).toBeNull();
  });
});

describe('countByPayback', () => {
  it('counts recommendations by payback type', () => {
    const recs = (['short', 'short', 'long', 'other'] as const).map((payback_type, item) => ({ item, text: 'x', payback_type }));
    expect(countByPayback(recs)).toEqual({ short: 2, medium: 0, long: 1, other: 1 });
  });
});
