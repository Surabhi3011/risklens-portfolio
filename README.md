# RiskLens 2031

**See which commercial buildings are exposed to the proposed 2031 EPC B rule, and which to tackle first. Built entirely on open data.**

[![Deploy to GitHub Pages](https://github.com/Surabhi3011/risklens-portfolio/actions/workflows/deploy.yml/badge.svg)](https://github.com/Surabhi3011/risklens-portfolio/actions/workflows/deploy.yml)

**Live site:** https://surabhi3011.github.io/risklens-portfolio/ · **Sample report:** [PDF](web/public/sample-report.pdf)

The government intends that, from 2031, privately rented non-domestic buildings over 1,000 m² in England and Wales reach EPC B where cost-effective. **It is not law yet:** it needs secondary legislation. The 7-year payback test and existing exemptions stay. ([GOV.UK interim response, 18 June 2026](https://www.gov.uk/government/consultations/non-domestic-private-rented-sector-minimum-energy-efficiency-standards-epc-b-implementation/outcome/minimum-energy-efficiency-standards-mees-in-the-non-domestic-private-rented-sector-interim-response))

RiskLens 2031 takes a list of commercial buildings and shows which are exposed to that rule, how much annual rent comes from them, and when their leases and certificates end.

![RiskLens 2031 dashboard](docs/screenshot.png)

*The sample portfolio is illustrative. The certificates are real; the owner, building names, building areas, rents and leases are made up.*

## What you can do

- **Upload a CSV** of buildings anywhere in England and Wales. It is matched **in your browser** and nothing is sent to a server.
- **Confirm the certificate.** A UPRN is matched directly if its postcode agrees with yours. Otherwise you choose from the possible certificates, with links to the public register. Nothing is guessed from neighbouring buildings.
- **See the exposure:** a timeline of lease ends and certificate expiry, and a priority list with the reason for each building.
- **Enter your own cost per m²** to get a budget range. RiskLens does not supply one.
- **Export** a CSV, or a multi-page PDF report with your logo and colour. For a single building, open it and choose "One-page report".

### Residential demo

The first version is still available from the header. It has 180 synthetic assets built from real EPC records in York, Great Yarmouth, Westminster, and Hammersmith and Fulham, with a map, Environment Agency flood bands and indicative upgrade costs. Its risk tiers (Act now, Watch, Low) combine EPC rules (50%), flood (35%) and data quality (15%).

## How it works

```
Open data (OGL) ──► Python ETL (run locally) ──► static files in web/public/data ──► React dashboard on GitHub Pages
                                                         └──► DuckDB-Wasm joins uploaded CSVs in the browser
```

- **No backend:** no servers, databases, API keys or secrets. GitHub Pages serves the site as static files.
- **ETL** (`etl/`, Python): loads EPC certificates, joins them to UPRN locations, spatially joins each UPRN to the flood layers, adds UK HPI values, scores each asset, and writes the published files. Address columns are never read, and published files contain no street addresses. Recommendation texts that contain an address, a phone number or an email are withheld.
- **Rules in config:** deadlines, thresholds and weights live in `web/public/config/rules.json`.
- **Dashboard** (`web/`, Vite + React + TypeScript): MapLibre GL JS for the map, ECharts for the charts, DuckDB-Wasm for uploads, and jsPDF for the PDF export.
- **Scoring parity:** the same scoring runs in Python (`etl/risklens_etl/scoring.py`) and TypeScript (`web/src/lib/scoring.ts`), and both are tested against one shared fixture (`etl/tests/fixtures/scoring_cases.json`).

See [ARCHITECTURE.md](ARCHITECTURE.md) for schemas and scoring rules, and [docs/verification.md](docs/verification.md) for the spot-checks, Lighthouse scores and deployment checks.

## Data sources and licences

All data is open. Downloads are recorded with dates and checksums in [`data/raw/MANIFEST.md`](data/raw/MANIFEST.md).

| Source | Used for | Licence |
| --- | --- | --- |
| [EPC register](https://get-energy-performance-data.communities.gov.uk/) (MHCLG): domestic and non-domestic certificates and recommendations | EPC bands, scores, floor areas and recommendations. Non-domestic certificates over 1,000 m² cover England and Wales; the rest cover four local authorities | Open Government Licence v3.0 (certificate data) |
| Environment Agency: Risk of Flooding from Rivers and Sea, Flood Map for Planning (Flood Zones 2 and 3), Risk of Flooding from Surface Water | Residential demo only: flood bands (ETL) and map overlays (WMS) | Open Government Licence v3.0 |
| [UK House Price Index](https://www.gov.uk/government/collections/uk-house-price-index-reports) (HM Land Registry, ONS) | Residential demo only: indicative values | Open Government Licence v3.0 |
| [OS Open UPRN](https://osdatahub.os.uk/downloads/open/OpenUPRN) (Ordnance Survey) | UPRN locations | Open Government Licence v3.0 |
| [ONS Postcode Directory](https://geoportal.statistics.gov.uk/) | Postcode locations and LA codes | Open Government Licence v3.0 |
| ONS Local Authority District boundaries | Clipping to the four local authorities | Open Government Licence v3.0 |
| OpenStreetMap via [OpenFreeMap](https://openfreemap.org) | Basemap in the residential demo | ODbL; © OpenStreetMap contributors |

HM Land Registry Price Paid Data is deliberately **not** used, because its address fields carry third-party restrictions.

> Contains public sector information licensed under the Open Government Licence v3.0, including EPC data (MHCLG), Environment Agency flood data, UK House Price Index (HM Land Registry, ONS) and OS Open UPRN. Contains OS data © Crown copyright and database right 2026. Contains Royal Mail data © Royal Mail copyright and database right 2026. Source: Office for National Statistics licensed under the Open Government Licence v.3.0 (ONS Postcode Directory, local authority boundaries). Map data © OpenStreetMap contributors, tiles by OpenFreeMap.

## Running it yourself

### Web app

Requires Node 24.

```bash
cd web
npm ci
npm run dev        # http://localhost:5173
npm test           # vitest, including Python/TS scoring parity
npm run lint && npm run typecheck
npm run build && npm run preview
```

The published data in `web/public/data/` is committed, so the app runs without the ETL.

### ETL (rebuilding the data)

Requires Python 3.11+ and [uv](https://docs.astral.sh/uv/).

1. **Download the EPC bulk files** by hand from the [EPC register](https://get-energy-performance-data.communities.gov.uk/). This needs a free GOV.UK One Login. Put the domestic `certificates.csv` and `recommendations.csv` in `data/raw/epc/domestic/`, and the non-domestic zip in `data/raw/epc/non_domestic/`.
2. **Download the national files** into their own folders in `data/raw/`: OS Open UPRN, the ONS Postcode Directory and the UK HPI full file. The URLs are in `data/raw/MANIFEST.md`.
3. **Fetch the LA boundaries and flood layers** for the four local authorities. They are requested natively in British National Grid, EPSG:27700.
4. **Run the pipeline.**

```bash
cd etl
uv sync
uv run python scripts/00_fetch_raw.py      # boundaries + EA flood layers (step 3)
uv run python scripts/run_all.py           # steps 01-09, then copies outputs to web/public/data/
uv run pytest
```

`run_all.py` finishes with publish checks: no address columns or address-like text, GeoJSON under 1 MB, and Parquet under 25 MB. Demo areas are set in `etl/config/areas.yaml`. The sample portfolio is kept stable between runs; pass `--resample` to `06_sample_portfolio.py` for a new one.

Recommendation texts that name a building are listed by hand in `etl/config/epc_columns.yaml` (`withhold_recommendations`). Repeat that check when you refresh the raw data.

### Upload format

| Column | Required | Notes |
| --- | --- | --- |
| `asset_id` | yes | unique per row |
| `tenure` | yes | `rented` or `owner_occupied` |
| `uprn` | preferred | digits only |
| `postcode` | if no UPRN | UK postcode |
| `asset_name` | no | the name shown in the report |
| `building_area_m2` | no | the whole building, not one unit |
| `annual_rent_gbp` | no | current annual rent |
| `lease_end` | no | `2028-03-24` or `24/03/2028` |
| `use` | no | blank means `commercial`; the commercial review skips `residential` rows |

The residential demo also accepts `floor_area_m2` and `value_gbp`.

## Limitations

This is a **screening of data**. It is not an energy assessment, a valuation, a flood risk assessment or legal advice.

- **The 2031 rule is proposed, not law.** The government has not said whether 1,000 m² is measured per building, per unit or per certificate. Buildings where that matters are marked "Check building size".
- **"Exposed" means** over 1,000 m² and rated C, D or E on a valid certificate. It does not take exemptions or the 7-year payback test into account.
- **Tenure is as supplied.** Certificates do not show whether a building is let, or who owns it.
- **Certificates can be out of date.** The data is from 9 November 2026. Uploads are checked for expiry as of today, but a newer certificate may be on the register.
- **Certificates of 1,000 m² or less** are only included for the four local authorities in the residential demo.
- **Payback categories** on recommendations are the energy assessor's own. They are evidence for a specialist, not a result of the payback test.
- **Flood risk is not assessed** in the commercial review.
- **In the residential demo,** upgrade costs and values are indicative. Costs are midpoints from EPC recommendations, or the government average of £5,400 (DESNZ, January 2026). Values are local-authority house price averages. Flood bands are screening-level: each point takes the worst band it falls in.

## Project docs

- [CLAUDE.md](CLAUDE.md): working rules for this project
- [ARCHITECTURE.md](ARCHITECTURE.md): data sources, schemas, scoring and deployment
- [PLAN.md](PLAN.md) and [PLAN-V2.md](PLAN-V2.md): build plans and status
- [docs/verification.md](docs/verification.md): register and flood spot-checks, Lighthouse scores and live checks

## Licence

The code is released under the [MIT License](LICENSE). The data is not covered by it: each dataset keeps its own licence, listed above.
