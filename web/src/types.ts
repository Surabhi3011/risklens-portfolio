// Shared types. Mirrors ARCHITECTURE.md §3.3 (enriched asset) and §4 (rules.json).

export type Band = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
export type Use = 'residential' | 'commercial';
export type Tenure = 'rented' | 'owner_occupied';
export type MatchLevel = 'uprn' | 'postcode' | 'none';
export type Likelihood = 'high' | 'medium' | 'low' | 'very_low' | 'none';
export type FloodZone = '3' | '2' | 'none';
export type ComplianceStatus = 'compliant' | 'fails_future' | 'fails_current' | 'no_epc';
export type Tier = 'low' | 'watch' | 'act';
export type ScoreValue = 0 | 50 | 100;
/** Where an indicative upgrade cost comes from (null = no cost available). */
export type CostSource = 'recommendations' | 'fallback' | 'not_required';

export interface Recommendation {
  summary: string;
  cost_low: number | null;
  cost_high: number | null;
}

export interface Asset {
  asset_id: string;
  uprn: string | null;
  postcode: string | null;
  la_code: string;
  la_name: string;
  use: Use;
  tenure: Tenure;
  match_level: MatchLevel;
  epc: {
    band_current: Band | null;
    band_potential: Band | null;
    score_current: number | null;
    floor_area_m2: number | null;
    lodgement_date: string | null;
    expired: boolean;
  };
  flood: { rofrs: Likelihood; zone: FloodZone; rofsw: Likelihood };
  compliance: { failing_rule_id: string | null; deadline: string | null; status: ComplianceStatus };
  scores: { compliance: ScoreValue; flood: ScoreValue; data_quality: ScoreValue; total: number };
  tier: Tier;
  recommendations: Recommendation[];
  upgrade_cost_mid_gbp: number | null;
  upgrade_cost_source: CostSource | null;
  value_gbp: number | null;
  value_source: 'client' | 'hpi' | null;
}

/** An asset plus its map position (from the GeoJSON point geometry). */
export interface PortfolioAsset extends Asset {
  lon: number;
  lat: number;
}

export interface AssetFeature {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: Asset;
}

export interface AssetFeatureCollection {
  type: 'FeatureCollection';
  features: AssetFeature[];
}

export type RuleStatus = 'in_force' | 'confirmed_policy' | 'announced';

export interface Rule {
  id: string;
  use: Use;
  tenure: Tenure;
  min_band: Band;
  floor_area_over_m2?: number;
  deadline: string | null;
  status: RuleStatus;
  note?: string;
}

/** A configured fallback cost, or the literal "TODO" while no source-backed figure exists. */
export type FallbackCost = number | 'TODO';

export interface Rules {
  as_of: string;
  rules: Rule[];
  weights: { compliance: number; flood: number; data_quality: number };
  tiers: { watch: number; act: number };
  data_quality: { epc_fresh_years: number; epc_valid_years: number };
  fallback_upgrade_cost_gbp: Record<Use, FallbackCost>;
}

// --- V2: commercial exposure to the proposed 2031 rule (PLAN-V2.md B1) ---

/** The assessor's payback category on the EPC register. The register gives no year ranges. */
export type PaybackType = 'short' | 'medium' | 'long' | 'other';

export interface CommercialRec {
  item: number;
  text: string;
  payback_type: PaybackType;
}

export interface CommercialCertificate {
  /** Null for certificates of 1,000 m² or less from the V1 lookup, which doesn't carry it. */
  certificate_number: string | null;
  uprn: string | null;
  postcode: string | null;
  la_name: string | null;
  band_current: Band;
  score_current: number | null;
  floor_area_m2: number | null;
  lodgement_date: string; // YYYY-MM-DD
  property_type: string | null;
  /** Null when recommendations by payback type aren't available for this certificate. */
  recs: CommercialRec[] | null;
}

export type ExposureStatus =
  | 'out_of_scope'
  | 'unmatched'
  | 'no_valid_epc'
  | 'below_minimum'
  | 'exposed_2031'
  | 'check_building_size'
  | 'below_threshold'
  | 'meets_b';

export interface ExposureInput {
  tenure: Tenure;
  /** The certificate matched by UPRN or chosen by the user. Never a neighbour's or a postcode median. */
  certificate: CommercialCertificate | null;
  building_area_m2: number | null;
  lease_end: string | null; // YYYY-MM-DD
}

/** A commercial building under review: the client's own facts plus the certificate selected for it. */
export interface CommercialAsset {
  asset_id: string;
  asset_name: string | null;
  uprn: string | null;
  postcode: string | null;
  tenure: Tenure;
  building_area_m2: number | null;
  annual_rent_gbp: number | null;
  lease_end: string | null;
  certificate: CommercialCertificate | null;
  /** Certificates at the postcode, offered when the UPRN gave no match. Never selected automatically. */
  candidates: CommercialCertificate[];
  /** The user said none of the candidates is their building. */
  none_match: boolean;
}

export interface Exposure {
  status: ExposureStatus;
  /** Last day the certificate is valid; null without a certificate. */
  certificate_expiry: string | null;
  /** Null (not false) when there is no valid certificate. */
  certificate_expires_before_2031: boolean | null;
  /** Null (not false) when no lease end was supplied. */
  lease_ends_before_2031: boolean | null;
}
