// Match uploaded commercial rows to EPC certificates (PLAN-V2.md B2). The SQL runs in DuckDB (lib/duck.ts).
// Only a UPRN match selects a certificate, and only if its postcode agrees with the one supplied. Postcode matches are candidates that the user must confirm.
import type { Band, CommercialAsset, CommercialCertificate, CommercialRec, PaybackType } from '../types';
import type { PortfolioRow } from './validateUpload';

const COLUMNS = `certificate_number, uprn, postcode, la_name, band_current, score_current, floor_area_m2,
  lodgement_date, property_type, recs`;

/**
 * Needs a table upload(idx, uprn, postcode) and the published Parquet files.
 * The V1 lookup (uprn_epc, demo areas only) adds certificates of 1,000 m² or less, which the national file leaves out.
 */
export const MATCH_SQL = `
WITH large AS (SELECT ${COLUMNS} FROM read_parquet('commercial_large.parquet')),
no_uprn AS (
  SELECT ${COLUMNS.replace('uprn', 'NULL::VARCHAR AS uprn')} FROM read_parquet('commercial_large_no_uprn.parquet')
),
las AS (SELECT DISTINCT la_code, la_name FROM read_parquet('commercial_large.parquet') WHERE la_code IS NOT NULL),
small AS (
  SELECT NULL::VARCHAR AS certificate_number, e.uprn, e.postcode, las.la_name, e.band_current, e.score_current,
    e.floor_area_m2, e.lodgement_date, e.property_type, NULL AS recs
  FROM read_parquet('uprn_epc.parquet') e LEFT JOIN las USING (la_code)
  WHERE e.use = 'commercial' AND e.band_current IS NOT NULL AND e.lodgement_date IS NOT NULL
    AND e.uprn NOT IN (SELECT uprn FROM large)
),
by_uprn AS (
  SELECT u.idx, true AS by_uprn, c.* FROM upload u JOIN (SELECT * FROM large UNION ALL SELECT * FROM small) c ON c.uprn = u.uprn
),
by_postcode AS (
  SELECT u.idx, false AS by_uprn, c.* FROM upload u JOIN (SELECT * FROM large UNION ALL SELECT * FROM no_uprn) c ON c.postcode = u.postcode
  WHERE NOT EXISTS (SELECT 1 FROM by_uprn b WHERE b.idx = u.idx AND (b.postcode IS NULL OR b.postcode = u.postcode))
)
SELECT * FROM by_uprn UNION ALL SELECT * FROM by_postcode
ORDER BY idx, lodgement_date DESC, certificate_number`;

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' ? v : typeof v === 'bigint' ? Number(v) : null);

/** Arrow returns a list of structs as an iterable of row proxies. */
function toRecs(v: unknown): CommercialRec[] | null {
  if (v === null || v === undefined) return null;
  return Array.from(v as Iterable<{ item: number | bigint; text: string; payback_type: PaybackType }>, (r) => ({
    item: Number(r.item),
    text: r.text,
    payback_type: r.payback_type,
  }));
}

function toCertificate(r: Record<string, unknown>): CommercialCertificate {
  return {
    certificate_number: str(r.certificate_number),
    uprn: str(r.uprn),
    postcode: str(r.postcode),
    la_name: str(r.la_name),
    band_current: r.band_current as Band, // the ETL and MATCH_SQL only pass rows with a band A to G
    score_current: num(r.score_current),
    floor_area_m2: num(r.floor_area_m2),
    lodgement_date: String(r.lodgement_date).slice(0, 10),
    property_type: str(r.property_type),
    recs: toRecs(r.recs),
  };
}

export function toCommercialAssets(input: readonly PortfolioRow[], matches: readonly Record<string, unknown>[]): CommercialAsset[] {
  const assets = input.map(
    (r): CommercialAsset => ({
      asset_id: r.asset_id,
      asset_name: r.asset_name,
      uprn: r.uprn,
      postcode: r.postcode,
      tenure: r.tenure,
      building_area_m2: r.building_area_m2,
      annual_rent_gbp: r.annual_rent_gbp,
      lease_end: r.lease_end,
      certificate: null,
      candidates: [],
      none_match: false,
    }),
  );
  for (const m of matches) {
    const asset = assets[num(m.idx) ?? -1];
    if (!asset) throw new Error('match returned an unknown row index');
    const c = toCertificate(m);
    // A UPRN whose certificate is at another postcode may be a typing error, so the user decides.
    if (m.by_uprn === true && (asset.postcode === null || c.postcode === null || c.postcode === asset.postcode)) asset.certificate = c;
    else asset.candidates.push(c);
  }
  return assets;
}

/** True while the user still has to choose between candidates, even if there is only one. */
export function needsConfirming(a: CommercialAsset): boolean {
  return a.certificate === null && a.candidates.length > 0 && !a.none_match;
}

/** The certificate's page on the public register, where the address can be confirmed. */
export function registerUrl(c: CommercialCertificate): string | null {
  return c.certificate_number === null
    ? null
    : `https://find-energy-certificate.service.gov.uk/energy-certificate/${c.certificate_number}`;
}
