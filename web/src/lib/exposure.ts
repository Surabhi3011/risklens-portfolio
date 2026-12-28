// Exposure of commercial buildings to the proposed 2031 EPC B rule (PLAN-V2.md B1). Separate from the V1 risk score.
// Thresholds, bands and dates come from rules.json.
import type { CommercialRec, Exposure, ExposureInput, ExposureStatus, PaybackType, Rule, Rules } from '../types';
import { bandFails, isExpired, shiftYears } from './scoring';

type ProposedRule = Rule & { floor_area_over_m2: number; deadline: string };

/** The proposed size-limited rule, e.g. EPC B over 1,000 m² from 2031. */
export function proposedRule(rules: Rules): ProposedRule {
  const rule = rules.rules.find(
    (r): r is ProposedRule => r.use === 'commercial' && r.floor_area_over_m2 !== undefined && r.deadline !== null,
  );
  if (!rule) throw new Error('rules.json has no commercial rule with floor_area_over_m2 and a deadline');
  return rule;
}

function currentMinimum(rules: Rules): Rule {
  const rule = rules.rules.find((r) => r.use === 'commercial' && r.deadline === null);
  if (!rule) throw new Error('rules.json has no commercial rule in force');
  return rule;
}

/** Last day a certificate is valid. A certificate lodged exactly epc_valid_years before as_of still counts as valid. */
export function certificateExpiry(lodgementDate: string, rules: Rules): string {
  return shiftYears(lodgementDate, rules.data_quality.epc_valid_years);
}

/** One status per asset. The order of the checks matters and follows the table in PLAN-V2.md B1. */
function exposureStatus({ tenure, certificate: c, building_area_m2: building }: ExposureInput, rules: Rules): ExposureStatus {
  if (tenure === 'owner_occupied') return 'out_of_scope';
  if (c === null) return 'unmatched';
  if (isExpired(c.lodgement_date, rules.as_of, rules.data_quality.epc_valid_years)) return 'no_valid_epc';
  if (bandFails(c.band_current, currentMinimum(rules).min_band)) return 'below_minimum';

  const proposed = proposedRule(rules);
  const over = (area: number | null): boolean => area !== null && area > proposed.floor_area_over_m2;
  const belowTarget = bandFails(c.band_current, proposed.min_band);
  if (belowTarget && over(c.floor_area_m2)) return 'exposed_2031';
  if (belowTarget && (building === null || over(building))) return 'check_building_size';
  if (building !== null && !over(building)) return 'below_threshold';
  return 'meets_b';
}

export function assessExposure(input: ExposureInput, rules: Rules): Exposure {
  const { certificate: c, lease_end } = input;
  const deadline = proposedRule(rules).deadline;
  const expiry = c ? certificateExpiry(c.lodgement_date, rules) : null;
  return {
    status: exposureStatus(input, rules),
    certificate_expiry: expiry,
    certificate_expires_before_2031: expiry === null || expiry < rules.as_of ? null : expiry < deadline,
    lease_ends_before_2031: lease_end === null ? null : lease_end < deadline,
  };
}

/** Recommendations by the assessor's payback category. Evidence for a specialist, not a result of the 7-year payback test. */
export function countByPayback(recs: readonly CommercialRec[]): Record<PaybackType, number> {
  const counts: Record<PaybackType, number> = { short: 0, medium: 0, long: 0, other: 0 };
  for (const r of recs) counts[r.payback_type] += 1;
  return counts;
}
