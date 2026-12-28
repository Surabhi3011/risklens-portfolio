// CSV export of the commercial review (PLAN-V2.md B2).
import Papa from 'papaparse';
import type { Rules } from '../types';
import { registerUrl } from './commercialMatch';
import { countByPayback, proposedRule } from './exposure';
import type { ReviewedAsset } from './exposurePortfolio';
import { safe } from './exportCsv';
import { EXPOSURE_LABEL } from './labels';

export function buildExposureCsv(reviewed: readonly ReviewedAsset[], rules: Rules, illustrative: boolean): string {
  const year = proposedRule(rules).deadline.slice(0, 4);
  const data = reviewed.map(({ asset: a, exposure: e }) => {
    const c = a.certificate;
    const payback = c?.recs ? countByPayback(c.recs) : null;
    const row = {
      asset_id: a.asset_id,
      asset_name: a.asset_name,
      uprn: a.uprn,
      postcode: a.postcode,
      tenure: a.tenure,
      building_area_m2: a.building_area_m2,
      annual_rent_gbp: a.annual_rent_gbp,
      lease_end: a.lease_end,
      rent_and_lease_basis: illustrative ? 'Illustrative' : 'Supplied by client',
      exposure_status: EXPOSURE_LABEL[e.status],
      matched_by: c === null ? null : a.candidates.length > 0 ? 'Confirmed by user' : 'UPRN',
      certificate_number: c?.certificate_number ?? null,
      certificate_band: c?.band_current ?? null,
      certificate_score: c?.score_current ?? null,
      certificate_floor_area_m2: c?.floor_area_m2 ?? null,
      certificate_date: c?.lodgement_date ?? null,
      certificate_expiry: e.certificate_expiry,
      [`certificate_expires_before_${year}`]: e.certificate_expires_before_2031,
      [`lease_ends_before_${year}`]: e.lease_ends_before_2031,
      property_type: c?.property_type ?? null,
      local_authority: c?.la_name ?? null,
      recommendations_short_payback: payback?.short ?? null,
      recommendations_medium_payback: payback?.medium ?? null,
      recommendations_long_payback: payback?.long ?? null,
      recommendations_other_payback: payback?.other ?? null,
      register_link: c ? registerUrl(c) : null,
      proposed_rule_status: 'Proposed, not law yet',
    };
    return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, safe(v)]));
  });
  return Papa.unparse(data, { newline: '\r\n' });
}
