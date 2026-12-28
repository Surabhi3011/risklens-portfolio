// Portfolio-level exposure figures (PLAN-V2.md B2 to B4). The dashboard, CSV and PDF all use these functions.
import type { CommercialAsset, Exposure, ExposureStatus, Rules } from '../types';
import { assessExposure } from './exposure';
import { formatGbpCompact } from './format';

export interface ReviewedAsset {
  asset: CommercialAsset;
  exposure: Exposure;
}

/** Statuses that need attention, most pressing first. The rest need nothing for now and come after. */
export const PRIORITY_STATUSES = ['below_minimum', 'no_valid_epc', 'exposed_2031', 'check_building_size', 'unmatched'] as const;
export const STATUS_ORDER: readonly ExposureStatus[] = [...PRIORITY_STATUSES, 'below_threshold', 'meets_b', 'out_of_scope'];

/** Assess every asset, sorted by status, then lease end (soonest first, unknown last), then rent (highest first). */
export function reviewPortfolio(assets: readonly CommercialAsset[], rules: Rules): ReviewedAsset[] {
  return assets
    .map((asset) => ({ asset, exposure: assessExposure(asset, rules) }))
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
export function reasonText({ asset, exposure }: ReviewedAsset): string {
  const parts: string[] = [];
  const c = asset.certificate;
  if (c) {
    parts.push(exposure.status === 'no_valid_epc' ? `Certificate expired ${exposure.certificate_expiry?.slice(0, 4) ?? ''}` : `Band ${c.band_current}`);
  } else {
    const n = asset.candidates.length;
    parts.push(asset.none_match || n === 0 ? 'No certificate found' : `${String(n)} possible ${n === 1 ? 'certificate' : 'certificates'}`);
  }
  parts.push(asset.lease_end ? `lease ends ${asset.lease_end.slice(0, 4)}` : 'lease end not supplied');
  parts.push(asset.annual_rent_gbp === null ? 'rent not supplied' : `${formatGbpCompact(asset.annual_rent_gbp)} rent`);
  return parts.join(', ');
}
