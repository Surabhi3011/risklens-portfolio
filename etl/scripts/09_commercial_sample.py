"""Step 9: the commercial sample portfolio, "Northgate Estates (sample)".

Inputs:  data/processed/commercial_large.parquet, epc_latest.parquet, recs.parquet
Output:  data/processed/commercial_sample.json (24 buildings, in the front end's CommercialAsset shape)

The certificates are real. The owner, building names, rents, lease ends and building areas are MADE UP from a fixed
seed, and the site, CSV and PDF label them "Illustrative" (PLAN-V2.md rule 6). No real rent data is used or implied.
"""

from __future__ import annotations

import json
import logging
import random
from pathlib import Path
from typing import Any

import pandas as pd
import yaml

from risklens_etl.checks import check_file
from risklens_etl.epc import is_expired, recs_by_certificate

ROOT = Path(__file__).resolve().parents[2]
CONFIG = ROOT / "etl" / "config"
PROCESSED = ROOT / "data" / "processed"
OUT = PROCESSED / "commercial_sample.json"
SEED = 2031

# Made-up rent per m2 by type, only to give the illustrative rents a believable spread. Not market data.
TYPES = {  # name: (property_type pattern, illustrative low, high)
    "Offices": (r"Office", 140, 280),
    "Warehouse": (r"Storage or Distribution|Warehouse", 60, 110),
    "Retail": (r"Retail", 110, 240),
    "Industrial unit": (r"General Industrial", 50, 100),
    "Hotel": (r"Hotel", 90, 170),
}
CERT_FIELDS = ["certificate_number", "uprn", "postcode", "la_name", "band_current", "score_current",
               "floor_area_m2", "lodgement_date", "property_type", "recs"]

log = logging.getLogger("09_commercial_sample")


def certificate(row: pd.Series) -> dict[str, Any]:
    cert = {k: row[k] for k in CERT_FIELDS}
    cert["recs"] = [dict(r) for r in row["recs"]]
    return cert


def small_certificates(cfg: dict[str, Any], names: dict[str, str]) -> pd.DataFrame:
    """Certificates of 1,000 m2 or less: only the demo areas have them."""
    df = pd.read_parquet(PROCESSED / "epc_latest.parquet")
    df = df[(df["use"] == "commercial") & df["floor_area_m2"].between(500, 1000) & ~df["epc_expired"]]
    recs = pd.read_parquet(PROCESSED / "recs.parquet")
    by_cert = recs_by_certificate(recs[recs["lmk_key"].isin(df["lmk_key"])], cfg["non_domestic"]["payback_types"])
    return df.assign(
        certificate_number=df["lmk_key"], la_name=df["la_code"].map(names),
        lodgement_date=df["lodgement_date"].dt.strftime("%Y-%m-%d"),
        recs=[by_cert.get(k, []) for k in df["lmk_key"]],
    )


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    cfg = yaml.safe_load((CONFIG / "epc_columns.yaml").read_text(encoding="utf-8"))
    areas = yaml.safe_load((CONFIG / "areas.yaml").read_text(encoding="utf-8"))["areas"]
    as_of = pd.Timestamp(json.loads((ROOT / "web/public/config/rules.json").read_text(encoding="utf-8"))["as_of"])
    rng = random.Random(SEED)

    large = pd.read_parquet(PROCESSED / "commercial_large.parquet")
    at_postcode = large.groupby("postcode").size()
    expired = is_expired(pd.to_datetime(large["lodgement_date"]), as_of)
    pool = large[large["la_name"].notna() & large["postcode"].notna() & (large["recs"].str.len() > 0)
                 & (large["floor_area_m2"] <= 9000)]
    valid, old = pool[~expired[pool.index]], pool[expired[pool.index]]
    small = small_certificates(cfg, {a["la_code"]: a["la_name"] for a in areas})
    small = small[small["band_current"].isin(list("CDE")) & (small["recs"].str.len() > 0)]
    # A certificate lodged by 1 January 2021 expires before 2031.
    early = valid["lodgement_date"] <= "2021-01-01"
    cde = valid["band_current"].isin(list("CDE"))

    picks: list[tuple[pd.Series, str, str]] = []  # certificate, building name, kind
    used: set[str] = set()

    def take(df: pd.DataFrame, n: int, kind: str) -> None:
        """Pick n certificates, cycling through the building types and never repeating a local authority."""
        for _ in range(n):
            for name in rng.sample(list(TYPES), len(TYPES)):
                match = df[df["property_type"].str.contains(TYPES[name][0], regex=True) & ~df["la_name"].isin(used)]
                if len(match):
                    row = match.sort_values("certificate_number").iloc[rng.randrange(len(match))]
                    used.add(row["la_name"])
                    picks.append((row, name, kind))
                    break
            else:
                raise RuntimeError(f"no certificate left for {kind}")

    take(small, 2, "check_size")  # first: only four areas have small certificates
    take(small, 1, "below_threshold")
    take(valid[cde & early], 4, "exposed")
    take(valid[cde & ~early], 6, "exposed")
    take(valid[valid["band_current"].isin(["F", "G"])], 2, "below_minimum")
    take(old, 2, "expired")
    take(valid[valid["band_current"].isin(["A", "B"])], 4, "meets_b")
    take(valid[valid["postcode"].map(at_postcode).between(2, 4)], 2, "unmatched")
    take(valid[cde & ~early], 1, "owner_occupied")
    rng.shuffle(picks)

    assets: list[dict[str, Any]] = []
    for i, (row, name, kind) in enumerate(picks):
        _, low, high = TYPES[name]
        building = {"check_size": 2600 if i % 2 else None, "below_threshold": 1000}.get(kind)
        rent = round((building or row["floor_area_m2"]) * rng.uniform(low, high) / 5000) * 5000
        lease = f"{rng.choice([2027, 2028, 2028, 2029, 2029, 2030, 2030, 2032, 2034])}-{rng.choice(['03-24', '06-23', '09-28', '12-24'])}"
        unmatched = kind == "unmatched"
        candidates = large[large["postcode"] == row["postcode"]].sort_values(["lodgement_date", "certificate_number"], ascending=[False, True])
        owner = kind == "owner_occupied"
        assets.append({
            "asset_id": f"NG-{i + 1:02d}",
            "asset_name": f"{name}, {row['la_name']}",
            "uprn": None if unmatched else row["uprn"],
            "postcode": row["postcode"],
            "tenure": "owner_occupied" if owner else "rented",
            "building_area_m2": building,
            "annual_rent_gbp": None if owner else rent,
            "lease_end": None if owner else lease,
            "certificate": None if unmatched else certificate(row),
            "candidates": [certificate(c) for _, c in candidates.iterrows()] if unmatched else [],
            "none_match": False,
        })

    OUT.write_text(json.dumps(assets, ensure_ascii=False, indent=1, allow_nan=False, default=lambda n: n.item()), encoding="utf-8")
    problems = check_file(OUT)
    if problems:
        raise SystemExit("\n".join(problems))
    log.info("wrote %s: %d buildings in %d local authorities, %.0f KB",
             OUT.name, len(assets), len({p[0]["la_name"] for p in picks}), OUT.stat().st_size / 1000)
    for (row, name, kind), a in zip(picks, assets):
        print(f"{a['asset_id']} {kind:16s} {row['band_current']} {row['floor_area_m2']:7.0f} m2 {row['lodgement_date']} "
              f"{a['asset_name']:45s} rent {a['annual_rent_gbp']} lease {a['lease_end']} cands {len(a['candidates'])}")


if __name__ == "__main__":
    main()
