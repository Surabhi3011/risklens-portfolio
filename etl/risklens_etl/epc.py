"""Pure helpers for loading EPC certificates and recommendations."""

from __future__ import annotations

import re
import zipfile
from collections.abc import Iterable, Mapping
from typing import Any

import pandas as pd

from risklens_etl.checks import identifying_text

VALID_BANDS = frozenset("ABCDEFG")
EPC_VALIDITY_YEARS = 10
PLACEHOLDER_TEXT = "Insert Recommendation here"  # template text left in by the assessor, not a recommendation
WITHHELD_TEXT = "[Text withheld: it could identify a person or address]"

# Numbers like 1,200 or 350.50. Currency symbols vary and are often mojibake (Â£, ?, ￡), so they're ignored.
_NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")


def read_mapped(source: Any, mapping: dict[str, str]) -> pd.DataFrame:
    """Read only the mapped raw columns from a CSV path or file object, then rename them to internal names."""
    df = pd.read_csv(source, usecols=list(mapping.values()), dtype=str, encoding="utf-8-sig")
    return df.rename(columns={raw: internal for internal, raw in mapping.items()})


def zip_members(zf: zipfile.ZipFile, prefix: str) -> list[str]:
    return sorted(n for n in zf.namelist() if n.startswith(prefix) and n.endswith(".csv"))


def clean_common_fields(certs: pd.DataFrame, aliases: Mapping[str, str]) -> None:
    """Normalise, in place, the certificate fields shared by the domestic and non-domestic files."""
    certs["uprn"] = certs["uprn"].str.strip().where(lambda s: s.str.fullmatch(r"\d+", na=False))
    certs["postcode"] = certs["postcode"].str.strip().str.upper()
    certs["band_current"] = certs["band_current"].map(lambda v: normalise_band(v, aliases))
    certs["score_current"] = pd.to_numeric(certs["score_current"], errors="coerce")
    certs["floor_area_m2"] = pd.to_numeric(certs["floor_area_m2"], errors="coerce")
    certs["lodgement_date"] = pd.to_datetime(certs["lodgement_date"], errors="coerce")


def parse_cost(text: object) -> tuple[float | None, float | None, float | None]:
    """Parse an EPC indicative cost string into (low, high, mid).

    "£100 - £350" -> (100, 350, 225); "£500" -> (500, 500, 500); blank or no number -> (None, None, None).
    """
    if not isinstance(text, str):
        return (None, None, None)
    nums = [float(m.replace(",", "")) for m in _NUMBER.findall(text)]
    if not nums:
        return (None, None, None)
    low, high = (nums[0], nums[0]) if len(nums) == 1 else (min(nums[:2]), max(nums[:2]))
    return (low, high, (low + high) / 2)


def normalise_band(value: object, aliases: Mapping[str, str]) -> str | None:
    """Return a band A-G, applying aliases such as A+ -> A. Anything else becomes None."""
    if not isinstance(value, str):
        return None
    band = aliases.get(value.strip().upper(), value.strip().upper())
    return band if band in VALID_BANDS else None


def normalise_tenure(value: object) -> str | None:
    """Lower-case the EPC tenure text. Blank and 'unknown' become None."""
    if not isinstance(value, str):
        return None
    t = value.strip().lower()
    return None if t in ("", "unknown", "not defined", "no data!") else t


def is_expired(lodgement: pd.Series, as_of: pd.Timestamp) -> pd.Series:
    """True when the last valid day is before as_of (scoring.expiry_date, vectorised). A missing date counts as expired."""
    month_start = lodgement - pd.to_timedelta(lodgement.dt.day - 1, unit="D")
    expiry = month_start + pd.DateOffset(years=EPC_VALIDITY_YEARS) + pd.to_timedelta(lodgement.dt.day - 2, unit="D")
    return lodgement.isna() | (expiry < as_of)


def latest_per_key(df: pd.DataFrame, keys: list[str]) -> pd.DataFrame:
    """Keep the latest certificate per key by lodgement_date, ties broken by lmk_key. Rows with null keys are dropped."""
    out = df.dropna(subset=keys).sort_values(["lodgement_date", "lmk_key"])
    return out.drop_duplicates(subset=keys, keep="last").reset_index(drop=True)


def forbidden_columns(columns: Iterable[str], patterns: Iterable[str]) -> list[str]:
    """Return columns whose name contains any forbidden pattern (case-insensitive)."""
    pats = [p.lower() for p in patterns]
    return [c for c in columns if any(p in c.lower() for p in pats)]


def latest_large(certs: pd.DataFrame, over_m2: float) -> pd.DataFrame:
    """Latest certificate per UPRN, then only those over the area. The order matters: see 08_national_commercial.py."""
    latest = latest_per_key(certs, ["uprn"])
    return latest[latest["floor_area_m2"] > over_m2].reset_index(drop=True)


def most_common_label(df: pd.DataFrame, code: str, label: str) -> pd.Series:
    """Most frequent label for each code (ties broken alphabetically), indexed by code."""
    return df.groupby(code)[label].agg(lambda s: s.mode().iloc[0] if s.notna().any() else None).dropna()


def withhold_identifying(text: pd.Series) -> pd.Series:
    """Assessors sometimes type an address, phone number or email into the free text. Replace any such text."""
    return text.mask(text.map(lambda t: isinstance(t, str) and bool(identifying_text(t))), WITHHELD_TEXT)


def recs_by_certificate(recs: pd.DataFrame, payback_types: Mapping[str, str],
                        withhold: Mapping[str, int] | None = None) -> pd.Series:
    """One list of {item, text, payback_type} per lmk_key, ordered by item. Unknown payback values raise.

    withhold: certificate -> item whose text names the building (found by hand, see epc_columns.yaml).
    """
    unknown = set(recs["payback_type"].unique()) - set(payback_types)
    if unknown:
        raise ValueError(f"unknown payback_type values: {unknown}")
    text = recs["summary"].fillna("").str.strip()
    recs, text = recs[text != PLACEHOLDER_TEXT], text[text != PLACEHOLDER_TEXT]
    df = pd.DataFrame({
        "lmk_key": recs["lmk_key"],
        "item": pd.to_numeric(recs["improvement_item"]).astype(int),
        "text": withhold_identifying(text),
        "payback_type": recs["payback_type"].map(payback_types),
    }).sort_values(["lmk_key", "item"])
    df.loc[df["lmk_key"].map(withhold or {}) == df["item"], "text"] = WITHHELD_TEXT
    rows: dict[str, list[dict[str, Any]]] = {}
    for key, item, txt, payback in df.itertuples(index=False):
        rows.setdefault(key, []).append({"item": item, "text": txt, "payback_type": payback})
    return pd.Series(rows, dtype=object)
