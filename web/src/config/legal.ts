// Disclaimer and attribution text (ARCHITECTURE.md §7). Shared by the footer and the PDF export so they never drift.
// ONSPD attribution wording is from the ONSPD User Guide (Aug 2026), section 3 "Licensing Requirements": the OS,
// Royal Mail and ONS statements must be displayed wherever the data is used. Only England and Wales postcodes are
// used, so the separate Northern Ireland (BT) licence does not apply.

export const DISCLAIMER =
  'Indicative screening only. Not a valuation, flood risk assessment or legal advice. Data may be out of date for ' +
  'individual properties. Upgrade costs are indicative. The 2031 non-domestic EPC B requirement is announced, ' +
  'subject to legislation.';

/** The meaning is fixed by PLAN-V2.md section 2. Use this text wherever the proposed rule is described. */
export const PROPOSED_RULE = [
  'The government intends that, from 2031, privately rented non-domestic buildings over 1,000 m² in England and Wales ' +
    'reach EPC B where cost-effective. It is not law yet: it needs secondary legislation.',
  'The 7-year payback test and existing exemptions stay. Smaller buildings stay at EPC E, with no set date for more.',
  'The government has not said whether 1,000 m² is measured per building, per unit or per certificate.',
] as const;

export const PROPOSED_RULE_SOURCE = 'GOV.UK interim response, 18 June 2026';
export const PROPOSED_RULE_URL =
  'https://www.gov.uk/government/consultations/non-domestic-private-rented-sector-minimum-energy-efficiency-standards-epc-b-implementation/outcome/minimum-energy-efficiency-standards-mees-in-the-non-domestic-private-rented-sector-interim-response';

export const ILLUSTRATIVE_NOTE =
  'Illustrative sample. The certificates are real; the owner, building names, building areas, rents and leases are made up.';

export const ATTRIBUTION =
  'Contains public sector information licensed under the Open Government Licence v3.0, including EPC ' +
  'data (MHCLG), Environment Agency flood data, UK House Price Index (HM Land Registry, ONS) and OS ' +
  'Open UPRN. Contains OS data © Crown copyright and database right 2026. Contains Royal Mail data © ' +
  'Royal Mail copyright and database right 2026. Source: Office for National Statistics licensed under ' +
  'the Open Government Licence v.3.0 (ONS Postcode Directory, local authority boundaries). Map data © ' +
  'OpenStreetMap contributors, tiles by OpenFreeMap.';

export const OGL_URL = 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/';
