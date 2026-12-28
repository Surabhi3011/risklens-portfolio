"""Step 8: large non-domestic certificates (over 1,000 m2) for all of England and Wales.

Inputs:  data/raw/epc/non_domestic/non-domestic-csv.zip, OS Open UPRN zip
Outputs: data/processed/commercial_large.parquet          (latest certificate per UPRN, no address columns)
         data/processed/commercial_large_no_uprn.parquet  (still-valid certificates without a UPRN)

The latest certificate per UPRN is chosen BEFORE the floor-area filter, so a superseded large certificate
can't reappear when a newer one records a smaller area. Certificates without a UPRN can't be de-duplicated that way, so they are
kept apart, for postcode search only: a building may appear more than once. Idempotent: outputs are overwritten.
"""

from __future__ import annotations

import json
import logging
import zipfile
from pathlib import Path
from typing import Any

import pandas as pd
import yaml

from risklens_etl.checks import check_file
from risklens_etl.epc import (
    WITHHELD_TEXT,
    clean_common_fields,
    is_expired,
    latest_large,
    most_common_label,
    read_mapped,
    recs_by_certificate,
    zip_members,
)

ROOT = Path(__file__).resolve().parents[2]
CONFIG = ROOT / "etl" / "config"
OUT = ROOT / "data" / "processed" / "commercial_large.parquet"
OUT_NO_UPRN = OUT.with_name("commercial_large_no_uprn.parquet")
RULES = ROOT / "web" / "public" / "config" / "rules.json"
MAX_BYTES = 6_000_000
CHUNK = 2_000_000

COLUMNS = ["certificate_number", "uprn", "postcode", "la_code", "la_name", "band_current", "score_current",
           "floor_area_m2", "lodgement_date", "property_type", "lat", "lon", "recs"]
COLUMNS_NO_UPRN = [c for c in COLUMNS if c not in ("uprn", "lat", "lon")]

log = logging.getLogger("08_national_commercial")


def load_certificates(zf: zipfile.ZipFile, nd: dict[str, Any], aliases: dict[str, str]) -> pd.DataFrame:
    columns = nd["certificates"]["columns"] | nd["national_columns"]
    parts = []
    for member in zip_members(zf, nd["certificates"]["member_prefix"]):
        with zf.open(member) as fh:
            parts.append(read_mapped(fh, columns))
    certs = pd.concat(parts, ignore_index=True)
    log.info("non-domestic certificates read: %d", len(certs))
    clean_common_fields(certs, aliases)
    outside = certs["la_code"].notna() & ~certs["la_code"].str.startswith(("E", "W"), na=False)
    log.info("dropped outside England and Wales: %d; kept with no LA code: %d", outside.sum(), certs["la_code"].isna().sum())
    certs = certs[~outside].copy()
    # A handful of rows carry a neighbouring authority's label, so use the most common label per code.
    certs["la_name"] = certs["la_code"].map(most_common_label(certs, "la_code", "la_name"))
    return certs


def load_recs(zf: zipfile.ZipFile, nd: dict[str, Any], keep: set[str]) -> pd.Series:
    """Return one list of recommendations per certificate number."""
    parts = []
    for member in zip_members(zf, nd["recommendations"]["member_prefix"]):
        with zf.open(member) as fh:
            part = read_mapped(fh, nd["recommendations"]["columns"])
        parts.append(part[part["lmk_key"].isin(keep)])
    recs = pd.concat(parts, ignore_index=True)
    log.info("recommendations for large certificates: %d; raw payback_type values: %s",
             len(recs), recs["payback_type"].value_counts(dropna=False).to_dict())
    out = recs_by_certificate(recs, nd["payback_types"], nd["withhold_recommendations"])
    log.info("recommendation texts withheld because they could identify a person or address: %d",
             sum(r["text"] == WITHHELD_TEXT for rows in out for r in rows))
    return out


def load_coordinates(cfg: dict[str, str], uprns: pd.Series) -> pd.DataFrame:
    wanted = set(uprns.astype("int64"))
    with zipfile.ZipFile(ROOT / cfg["zip_path"]) as zf, zf.open(cfg["member"]) as fh:
        reader = pd.read_csv(fh, usecols=["UPRN", "LATITUDE", "LONGITUDE"], encoding="utf-8-sig", chunksize=CHUNK)
        found = pd.concat([c[c["UPRN"].isin(wanted)] for c in reader], ignore_index=True)
    found["uprn"] = found["UPRN"].astype(str)
    return found.rename(columns={"LATITUDE": "lat", "LONGITUDE": "lon"})[["uprn", "lat", "lon"]].drop_duplicates("uprn")


def write(df: pd.DataFrame, path: Path, columns: list[str]) -> None:
    """Write one published file, then fail the run if it is over budget or contains an address."""
    out = df.rename(columns={"lmk_key": "certificate_number"})[columns]
    out = out.assign(lodgement_date=out["lodgement_date"].dt.strftime("%Y-%m-%d"))
    out = out.sort_values(["la_code", "postcode", "uprn" if "uprn" in columns else "certificate_number"])
    # recs is a native list of structs, not JSON text: with zstd level 19 that roughly halves the file.
    out.to_parquet(path, index=False, compression="zstd", compression_level=19)
    size = path.stat().st_size
    print(f"{path.name}: {len(out)} rows, {size / 1e6:.2f} MB (budget {MAX_BYTES / 1e6:.0f} MB)")
    problems = check_file(path)
    if size >= MAX_BYTES:
        problems.append(f"{path.name} is {size} bytes, budget {MAX_BYTES}")
    if problems:
        raise SystemExit("\n".join(problems))


def report(out: pd.DataFrame, no_uprn: pd.DataFrame, rules: dict[str, Any], demo: dict[str, str]) -> None:
    as_of = pd.Timestamp(rules["as_of"])
    valid = ~is_expired(out["lodgement_date"], as_of)
    counts = pd.DataFrame({
        "la_code": out["la_code"], "on_record": 1, "valid": valid,
        "valid_below_b": valid & out["band_current"].isin(list("CDEFG")), "expired": ~valid,
    })
    print("\nLarge certificates in the demo areas (compare with PLAN-V2.md section 1):")
    table = counts.groupby("la_code").sum().reindex(list(demo)).rename(index=demo)
    table.loc["Total"] = table.sum()
    print(table.to_string())
    print("\nEngland and Wales:", counts.drop(columns="la_code").sum().to_dict())

    nu_valid = ~is_expired(no_uprn["lodgement_date"], as_of)
    print(f"Large certificates with no UPRN (not in commercial_large, can't be de-duplicated): {len(no_uprn)}, of which "
          f"{nu_valid.sum()} still valid; in the demo areas: "
          f"{no_uprn['la_code'].map(demo).value_counts().to_dict()}")


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    cfg = yaml.safe_load((CONFIG / "epc_columns.yaml").read_text(encoding="utf-8"))
    sources = yaml.safe_load((CONFIG / "sources.yaml").read_text(encoding="utf-8"))
    areas = yaml.safe_load((CONFIG / "areas.yaml").read_text(encoding="utf-8"))["areas"]
    rules = json.loads(RULES.read_text(encoding="utf-8"))
    over_m2 = next(r["floor_area_over_m2"] for r in rules["rules"] if "floor_area_over_m2" in r)
    nd = cfg["non_domestic"]

    with zipfile.ZipFile(ROOT / nd["zip_path"]) as zf:
        certs = load_certificates(zf, nd, cfg["band_aliases"])
        no_uprn = certs[certs["uprn"].isna() & (certs["floor_area_m2"] > over_m2)]
        no_uprn_valid = no_uprn[~is_expired(no_uprn["lodgement_date"], pd.Timestamp(rules["as_of"]))].copy()
        large = latest_large(certs, over_m2)
        log.info("latest certificate per UPRN, over %s m2: %d", over_m2, len(large))
        recs = load_recs(zf, nd, set(large["lmk_key"]) | set(no_uprn_valid["lmk_key"]))
        for df in (large, no_uprn_valid):
            df["recs"] = [recs.get(key, []) for key in df["lmk_key"]]

    out = large.merge(load_coordinates(sources["os_open_uprn"], large["uprn"]), on="uprn", how="left", validate="1:1")
    log.info("UPRNs not found in OS Open UPRN (no coordinates): %d; no band: %d; no recommendations: %d",
             out["lat"].isna().sum(), out["band_current"].isna().sum(), (out["recs"].str.len() == 0).sum())
    report(out, no_uprn, rules, {a["la_code"]: a["la_name"] for a in areas})
    print()
    write(out, OUT, COLUMNS)
    write(no_uprn_valid, OUT_NO_UPRN, COLUMNS_NO_UPRN)


if __name__ == "__main__":
    main()
