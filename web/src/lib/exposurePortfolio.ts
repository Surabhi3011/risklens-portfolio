// Portfolio-level exposure figures (PLAN-V2.md B2 to B4). The dashboard, CSV and PDF all use these functions.
import type { CommercialAsset, Exposure, ExposureStatus, Rules } from '../types';
import { assessExposure, proposedRule } from './exposure';
import { formatGbpCompact, formatInt } from './format';

export interface ReviewedAsset {
  asset: CommercialAsset;
  exposure: Exposure;
  /** Other buildings in the file that use the same certificate. */
  sharedWith: string[];
}

const certificateKey = (a: CommercialAsset): string | null => a.certificate && (a.certificate.certificate_number ?? a.certificate.uprn);

/** Statuses that need attention, most pressing first. The rest need nothing for now and come after. */
export const PRIORITY_STATUSES = ['below_minimum', 'no_valid_epc', 'exposed_2031', 'check_building_size', 'unmatched'] as const;
export const STATUS_ORDER: readonly ExposureStatus[] = [...PRIORITY_STATUSES, 'below_threshold', 'meets_b', 'out_of_scope'];

/** Assess every asset, sorted by status, then lease end (soonest first, unknown last), then rent (highest first). */
export function reviewPortfolio(assets: readonly CommercialAsset[], rules: Rules): ReviewedAsset[] {
  const users = new Map<string, CommercialAsset[]>();
  for (const a of assets) {
    const key = certificateKey(a);
    if (key !== null) users.set(key, [...(users.get(key) ?? []), a]);
  }
  return assets
    .map((asset) => ({
      asset,
      exposure: assessExposure(asset, rules),
      sharedWith: (users.get(certificateKey(asset) ?? '') ?? []).filter((a) => a !== asset).map(assetLabel),
    }))
    .sort(
      (a, b) =>
        STATUS_ORDER.indexOf(a.exposure.status) - STATUS_ORDER.indexOf(b.exposure.status) ||
        (a.asset.lease_end ?? '9999').localeCompare(b.asset.lease_end ?? '9999') ||
        (b.asset.annual_rent_gbp ?? -1) - (a.asset.annual_rent_gbp ?? -1) ||
        a.asset.asset_id.localeCompare(b.asset.asset_id),
    );
}

export const withStatus = (reviewed: readonly ReviewedAsset[], ...statuses: ExposureStatus[]): ReviewedAsset[] =>
  reviewed.filter((r) => statuses.includes(r.exposure.status));

export const priorityList = (reviewed: readonly ReviewedAsset[]): ReviewedAsset[] => withStatus(reviewed, ...PRIORITY_STATUSES);

export const assetLabel = (a: CommercialAsset): string => a.asset_name ?? a.asset_id;

/** Why a building is where it is in the list, e.g. "Band D, lease ends 2028, £420k rent". */
export function reasonText({ asset, exposure, sharedWith }: ReviewedAsset): string {
  const parts: string[] = [];
  const c = asset.certificate;
  if (c) {
    parts.push(exposure.status === 'no_valid_epc' ? `Certificate expired ${exposure.certificate_expiry?.slice(0, 4) ?? ''}` : `Band ${c.band_current}`);
  } else {
    const n = asset.candidates.length;
    parts.push(asset.none_match ? 'No certificate confirmed' : n === 0 ? 'No certificate found' : `${String(n)} possible ${n === 1 ? 'certificate' : 'certificates'}`);
  }
  parts.push(asset.lease_end ? `lease ends ${asset.lease_end.slice(0, 4)}` : 'lease end not supplied');
  parts.push(asset.annual_rent_gbp === null ? 'rent not supplied' : `${formatGbpCompact(asset.annual_rent_gbp)} rent`);
  if (sharedWith.length > 0) parts.push('certificate shared with another building');
  return parts.join(', ');
}

export interface ExposureKpis {
  buildings: number;
  exposed: number;
  /** Annual rent of buildings with status "Exposed 2031" only. */
  rentExposed: number;
  /** Exposed buildings left out of rentExposed because no rent was supplied. */
  rentUnknown: number;
  belowMinimum: number;
  /** Valid today, but expiring before 2031. */
  expiringBefore2031: number;
  expired: number;
  unmatched: number;
  checkSize: number;
}

export function exposureKpis(reviewed: readonly ReviewedAsset[]): ExposureKpis {
  const count = (status: ExposureStatus): number => withStatus(reviewed, status).length;
  const exposed = withStatus(reviewed, 'exposed_2031');
  return {
    buildings: reviewed.length,
    exposed: exposed.length,
    rentExposed: exposed.reduce((sum, r) => sum + (r.asset.annual_rent_gbp ?? 0), 0),
    rentUnknown: exposed.filter((r) => r.asset.annual_rent_gbp === null).length,
    belowMinimum: count('below_minimum'),
    expiringBefore2031: reviewed.filter((r) => r.exposure.certificate_expires_before_2031 === true).length,
    expired: reviewed.filter((r) => r.exposure.certificate_expiry !== null && r.exposure.certificate_expires_before_2031 === null).length,
    unmatched: count('unmatched'),
    checkSize: count('check_building_size'),
  };
}

/** Rates the user enters from their own surveyor. RiskLens never supplies one (PLAN-V2.md rule 4). */
export interface Rates {
  low: number | null;
  high: number | null;
}

/** Certificate floor area of the exposed buildings (each certificate counted once), and the budget range at the user's rates (null until both are valid). */
export function budgetRange(reviewed: readonly ReviewedAsset[], { low, high }: Rates): { areaM2: number; range: [number, number] | null } {
  const areas = new Map(withStatus(reviewed, 'exposed_2031').map((r) => [certificateKey(r.asset), r.asset.certificate?.floor_area_m2 ?? 0]));
  const areaM2 = [...areas.values()].reduce((sum, m2) => sum + m2, 0);
  return { areaM2, range: low !== null && high !== null && low <= high ? [areaM2 * low, areaM2 * high] : null };
}

export const TIMELINE_YEARS = [2027, 2028, 2029, 2030, 2031] as const;

export type TimelinePosition = { side: 'before' | 'after' } | { side: 'in'; fraction: number };

/** Where a date falls on the 2027 to 2031 axis. Dates off either end are shown in the margin with their year. */
export function timelinePosition(iso: string): TimelinePosition {
  const start = Date.UTC(TIMELINE_YEARS[0], 0, 1);
  const end = Date.UTC(TIMELINE_YEARS[TIMELINE_YEARS.length - 1] ?? 0, 11, 31) + 86_400_000;
  const t = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  if (t < start) return { side: 'before' };
  if (t >= end) return { side: 'after' };
  return { side: 'in', fraction: (t - start) / (end - start) };
}

/** What the client should confirm for this building, because it would change or complete the result. */
export function openQuestions({ asset: a, exposure, sharedWith }: ReviewedAsset, rules: Rules): string[] {
  if (exposure.status === 'out_of_scope') return [];
  const q: string[] = [];
  const limit = proposedRule(rules).floor_area_over_m2;
  const c = a.certificate;
  if (c === null) {
    const n = a.candidates.length;
    q.push(
      n > 0 && !a.none_match
        ? `Which of the ${formatInt(n)} possible ${n === 1 ? 'certificate' : 'certificates'} is this building?`
        : `${n > 0 ? `None of the ${formatInt(n)} possible ${n === 1 ? 'certificate' : 'certificates'} was confirmed as this building` : `No certificate over ${formatInt(limit)} m² was found`}. What is the UPRN or certificate number, or is there a smaller certificate?`,
    );
  } else if (exposure.status === 'no_valid_epc') {
    q.push('Is there a newer EPC? The latest one found has expired.');
  } else if (exposure.status === 'check_building_size') {
    q.push(
      a.building_area_m2 === null
        ? `What is the floor area of the whole building? The certificate covers ${formatInt(limit)} m² or less.`
        : `The building is over ${formatInt(limit)} m² but this certificate covers less. Do other certificates cover the rest?`,
    );
  } else if (exposure.status === 'exposed_2031' && a.building_area_m2 !== null && a.building_area_m2 <= limit) {
    q.push(
      `The certificate records ${formatInt(c.floor_area_m2 ?? 0)} m² but the building area supplied is ${formatInt(a.building_area_m2)} m². Which is right?`,
    );
  }
  if (sharedWith.length > 0) q.push(`The same certificate is used for ${sharedWith.join(', ')}. Is this one building or two?`);
  if (a.annual_rent_gbp === null) q.push('What is the annual rent?');
  if (a.lease_end === null) q.push('When does the lease end?');
  return q;
}
