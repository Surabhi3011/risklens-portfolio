# PLAN-V2.md: RiskLens 2031

**Goal:** turn RiskLens from a portfolio demo into a tool that produces a paid deliverable: a branded report showing a commercial landlord which buildings are exposed to the proposed 2031 EPC B rule, how much rent depends on them, and what to look at first.

**Deadline:** live by Tuesday 29 December 2026, 21:00 IST.
**Read with:** `CLAUDE.md` and `ARCHITECTURE.md`. Where they conflict with this file, this file wins for V2 (see section 3).

---

## 1. What exists today (checked 28 December 2026)

**Keep:** the React, MapLibre, ECharts and DuckDB-Wasm stack, in-browser upload, Python/TypeScript scoring parity, rules in config, data provenance, the visual design and the GitHub Pages deployment. The production build passes.

**The main problem:** the demo is aimed at the wrong buyer for this offer. Of its 180 assets, 150 are residential. Only 6 commercial assets are over 1,000 m², and **only 2 fail the 2031 rule**.

| # | Gap found | Why it matters | Fixed in |
|---|---|---|---|
| 1 | Uploads only work in 4 local authorities | Almost any real prospect gets "not covered" | B1 |
| 2 | Commercial upgrade cost is always "unknown", and no rent field exists | No money figure for a commercial client | B2, B3 |
| 3 | Payback type is loaded for commercial recommendations but dropped before publishing | It is the best open signal for the 7-year payback question | B1 |
| 4 | Uploads need a UPRN, or fall back to the *median* band of the postcode | Clients rarely hold UPRNs, and a neighbour's band is not evidence about their building | B2 |
| 5 | Rule is coded as `>= 1000`; the proposal says *over* 1,000 m² | Wrong at exactly 1,000 m² (6 certificates in the data) | A1 |
| 6 | Summary says assets "are let without a valid EPC" | We only know there is no valid EPC *on record*; this reads as an accusation | A1 |
| 7 | Main KPI is "Below EPC C" | C is the residential target; commercial needs B | B3 |
| 8 | PDF is one page | Reads as an export, not something worth paying for | B4 |
| 9 | One test fails on Node 22 (`£973.0k` instead of `£973k`) | Output depends on the runtime; CI uses Node 24 | A1 |

**Proof the data is good enough.** In the four areas already loaded, at `as_of` 2026-11-09, latest certificate per UPRN, floor area over 1,000 m²:

| Area | On record | Valid EPC | Valid but below B | Expired |
|---|---:|---:|---:|---:|
| Westminster | 2,133 | 1,599 | 785 | 534 |
| York | 458 | 352 | 166 | 106 |
| Hammersmith and Fulham | 324 | 243 | 111 | 81 |
| Great Yarmouth | 165 | 119 | 79 | 46 |
| **Total** | **3,080** | **2,313** | **1,141 (49%)** | **767** |

Of the 2,313 valid certificates, 651 (28%) expire before 2031. These are certificates, not confirmed rented buildings: tenure is not published. Always say so.

---

## 2. The product

**Name:** RiskLens 2031 (working name, set in `brand.ts`).
**One line:** "See which of your commercial buildings are exposed to the proposed 2031 EPC B rule, and which to tackle first."

**First buyer:** surveyors and small property consultancies that advise landlords. They already have the clients, and one sale can cover many portfolios. **Second buyer:** landlords and small funds with about 10-50 commercial buildings.

### Market check: do not skip this

- **Building Atlas** offers a portfolio retrofit plan in 48 hours, **from £100 per building** (https://www.buildingatlas.io/mees).
- **CrowAgent** sells MEES analysis and PDF reports from **£149 a month** (https://crowagent-website.pages.dev/crowagent-core).

A plain EPC report is therefore not a high-ticket product. The high-ticket part is the custom work around it:

| Offer | What they get | Suggested price* |
|---|---|---|
| Exposure report | Up to 15 buildings, checked by hand, PDF + CSV + walkthrough | £1,200-1,500 |
| Portfolio review | Up to 50 buildings, lease and rent view, one update | £3,000-4,500 |
| **White-label tool (lead with this)** | Consultancy's own branded version, their rules and report layout | **£5,000-10,000 + monthly support** |

*Estimates to test in conversations, not market data. Keep prices off the site and LinkedIn.

### Regulatory wording (use exactly this meaning everywhere)

- The government *intends* that, from 2031, privately rented non-domestic buildings over 1,000 m² in England and Wales reach EPC B **where cost-effective**. **It is not law yet**; it needs secondary legislation.
- The 7-year payback test and existing exemptions stay.
- Smaller buildings stay at EPC E, with no set date for more.
- The interim response does **not** say whether 1,000 m² is measured per building, per unit or per certificate. RiskLens must flag this, not guess.

Source: GOV.UK interim response, 18 June 2026: https://www.gov.uk/government/consultations/non-domestic-private-rented-sector-minimum-energy-efficiency-standards-epc-b-implementation/outcome/minimum-energy-efficiency-standards-mees-in-the-non-domestic-private-rented-sector-interim-response

---

## 3. Rules for V2

All hard rules in `CLAUDE.md` stay: open data only, no backend, no published addresses, no secrets, no invented figures. Changes:

1. **Coverage:** certificates over 1,000 m² across England and Wales. Flood data stays limited to the 4 demo areas.
2. **"Not assessed" is not "none".** Outside those areas, flood shows "Not assessed" and is left out of any score. Never show it as no risk.
3. **No postcode medians for commercial assets.** Match by UPRN, or the user picks the certificate. Otherwise the asset is "Unmatched".
4. **Costs come from the user.** The tool never supplies a commercial £/m² figure.
5. **Never say** "compliant", "illegal", "cannot be let" or "passes the payback test" about 2031. Say "exposed to the proposed rule", "meets B on current certificate" or "needs review".
6. **Sample rents and leases are made up.** Label them "Illustrative" on screen, in the CSV and in the PDF.
7. Work on branch `v2`. Merge to `main` only at Gate 3. The current URL is in emails already sent, so it must keep working.

---

## 4. Build plan

### Before starting: Surabhi, tonight

- [ ] On the computer used for V1, confirm these are still in `data/raw/`: `epc/non_domestic/non-domestic-csv.zip` (307 MB) and `os_open_uprn/osopenuprn_202610_csv.zip` (620 MB). **The non-domestic file already covers England and Wales, so no new EPC download is needed.**
- [ ] If either is missing, start that download first. Sources are in `data/raw/MANIFEST.md`.
- [ ] Create the branch: `git checkout -b v2`, then copy this file into the repo root.

### Block A: tonight (Monday)

**A1. Fix the foundations**
- [x] Change the area test to strictly greater than, in `scoring.py` and `scoring.ts`. Rename the config key to `floor_area_over_m2`. Update the shared fixture with cases at 999, 1,000 and 1,000.1 m².
- [x] Reword "let without a valid EPC" to "have no valid EPC on record".
- [x] Make compact currency formatting independent of the Node version.
- *Done when:* pytest and vitest pass, including parity.

**A2. National commercial data** (`etl/scripts/08_national_commercial.py`)
- [x] Stream the zip and keep the latest certificate per UPRN, **then** filter to floor area over 1,000 m². Filtering first could bring back an old, superseded certificate.
- [x] Output `commercial_large.parquet`: `certificate_number, uprn, postcode, la_code, la_name, band_current, score_current, floor_area_m2, lodgement_date, property_type, lat, lon, recs`.
- [x] `recs` holds the item, text and `payback_type`. Inspect and log the actual payback values before mapping them.
- [x] Join coordinates from OS Open UPRN, for the UPRNs needed only.
- [x] Log how many large certificates have no UPRN. Report the number; do not hide it.
- *Done when:* the four areas reproduce the table in section 1 exactly, the address check passes, and the file is under 6 MB. Scaling from the current areas suggests about 3 MB.

**GATE 1 (Monday night):** national file built and the four-area numbers match. If the ETL is not working by then, continue with the four areas so the front end is not blocked, and return to it on Tuesday morning.

### Block B: Tuesday morning and afternoon

**B1. Data types and exposure logic** (`lib/exposure.ts`, separate from the existing risk score)
- [x] Give every commercial asset one status, checked in this order:

| Status | Condition |
|---|---|
| Unmatched | No certificate selected |
| No valid EPC on record | Certificate expired |
| Below today's minimum | Band F or G |
| Exposed 2031 | Over 1,000 m² and band C, D or E |
| Check building size | Certificate is 1,000 m² or less, band C-E, and total building area is over 1,000 m² or not supplied |
| Below size threshold | Total building area supplied and 1,000 m² or less |
| Meets B today | Band A or B |

- [x] Owner-occupied assets are "Out of scope" before any other check.
- [x] Add two flags: certificate expires before 2031, and lease ends before 2031.
- [x] Count recommendations by payback type, as evidence for a specialist. It is not a test result.
- *Done when:* there is at least one unit test per status, plus boundary tests on area and expiry dates.

**B2. Upload that works for a real client**
- [x] New optional columns: `asset_name, building_area_m2, annual_rent_gbp, lease_end`. `use` defaults to commercial. Old V1 files still work.
- [x] Match by UPRN. If there is none, find certificates over 1,000 m² in that postcode and let the user choose from floor area, type, band and date.
- [x] Each candidate links to its page on the public EPC register, where the address can be confirmed. RiskLens itself never displays addresses from the data.
- [x] Never auto-select, even with a single candidate. Show "3 of 20 need confirming".
- [x] State clearly: "Your file is processed in your browser and is not uploaded to us."
- *Done when:* a 25-row file with postcodes only can be matched, scored and exported.

**B3. The commercial dashboard**
- [ ] Make commercial the default view. Keep the V1 portfolio behind a "Residential demo" switch and at `?view=residential`.
- [ ] New sample: 24 large commercial buildings from real certificates, mixed across statuses and at least 8 local authorities. Fictional owner, "Northgate Estates (sample)".
- [ ] Five KPIs: buildings reviewed, exposed to 2031, **annual rent exposed**, certificates expiring before 2031, buildings needing confirmation.
- [ ] Main visual: a **2027-2031 timeline** with one row per building, showing lease end, EPC expiry and the 2031 line. This is the screenshot for LinkedIn and emails.
- [ ] Priority list with the reason in words, e.g. "Band D, lease ends 2028, £420k rent". Sort by status, then lease end, then rent. No hidden score.
- [ ] Budget panel: the user enters low and high £/m². Until then it says "Enter your surveyor's rate".
- *Done when:* a visitor can answer "how many, how much rent, which first?" without scrolling on a laptop.

**B4. The paid report** (`lib/reportPdf.ts`)
- [ ] Report settings: client name, prepared by, logo and accent colour, all kept in the browser.
- [ ] Pages: cover; executive summary; exposure table; timeline; priority list; one block per exposed building (band, area, dates, recommendations by payback type, register link); unmatched items and questions to resolve; method, sources and limitations.
- [ ] Every figure in the PDF comes from the same functions as the dashboard.
- [ ] Publish the finished sample as `sample-report.pdf`, linked from the header.
- *Done when:* the 24-building sample report has no clipped text, orphaned headings or empty pages, and reads well when printed in black and white.

**GATE 2 (Tuesday, 16:00):** upload, dashboard and report work end to end. After this point, only fixes and launch work.

### Block C: Tuesday evening

**C1. Verify**
- [ ] Check 20 random large certificates outside the four demo areas against the public register: band, area, date and expiry.
- [ ] Recalculate the sample's KPIs independently in Python and compare them with the screen and the PDF.
- [ ] Test: blank rent, expired EPC, exactly 1,000 m², duplicate rows, unknown postcode, Welsh postcode, 500 rows.
- [ ] Check at 375 px and on a laptop, using only the keyboard for the main flow.
- [ ] Search the build for street addresses and for the banned words in section 3.

**C2. Launch**
- [ ] Add a short panel: what you get, how it works, who it is for, limitations, and one button: "Request a sample for one of your buildings" (email link, no backend).
- [ ] Update the README, screenshot, footer and data attributions. Remove "client-acquisition demo" and "fictional working name" from public text.
- [ ] Merge to `main`, then check the live site in a private window and download the live PDF.

**GATE 3 (Tuesday, 21:00):** live, verified and ready to send.

### If time runs short, cut in this order

1. Logo and accent colour settings (keep client name)
2. Budget panel
3. Map improvements
4. Launch panel (keep the email button)

**Never cut:** certificate confirmation, the regulatory wording, the PDF report or the verification step.

### Not in this build

Logins, payments, a database, AI-written advice, national flood data, retrofit cost modelling, Scotland, buildings under 1,000 m² nationally.

---

## 5. From Wednesday: get it in front of buyers

1. Choose 10 surveyors or small commercial property consultancies that publish portfolios or case studies.
2. For each, prepare a one-page sample on **one building they publicly name**, confirmed on the EPC register.
3. Email the finding first and offer the white-label version second. State facts only: "The register shows band D and 2,400 m²", never "your building will be illegal".
4. Record replies in the existing outreach sheet. If 40 personalised emails bring no conversation, change the buyer or offer before building more.

**Be clear about the role:** this is data screening. It is not an energy assessment, legal advice or a valuation. For upgrade specifications, work with an accredited non-domestic energy assessor. Get a short written scope and look into professional indemnity cover before the first paid report.

---

## 6. Prompts for Claude Code

**Tonight**

> Read CLAUDE.md, ARCHITECTURE.md and PLAN-V2.md. We are on branch v2. PLAN-V2.md wins where they conflict. Do A1, then A2. First inspect the raw non-domestic headers and payback_type values and show me what you find. Do not change any figure to make a test pass. Commit after each task, tick its box, and stop at Gate 1 with the four-area reconciliation table and the count of large certificates that have no UPRN.

**Tuesday morning**

> Continue PLAN-V2.md with B1 to B4 in order. Write the exposure tests before the exposure logic. After each task run lint, typecheck, tests and build, commit, and show me a screenshot of any changed screen. Stop at Gate 2 and give me the sample PDF.

**Tuesday evening**

> Run C1 from PLAN-V2.md as a sceptical reviewer who did not write this code. List every problem with evidence before fixing anything. Then fix them, repeat the checks, and complete C2. Ask me before merging to main.
