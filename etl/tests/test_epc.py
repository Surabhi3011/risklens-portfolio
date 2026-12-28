import pandas as pd
import pytest

from risklens_etl.scoring import expiry_date
from risklens_etl.epc import (
    WITHHELD_TEXT,
    forbidden_columns,
    is_expired,
    latest_large,
    latest_per_key,
    most_common_label,
    normalise_band,
    normalise_tenure,
    parse_cost,
    recs_by_certificate,
)


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("£100 - £350", (100.0, 350.0, 225.0)),
        ("£800 - £1,200", (800.0, 1200.0, 1000.0)),
        ("£4,000  -  £14,000", (4000.0, 14000.0, 9000.0)),
        ("Â£100 - Â£350", (100.0, 350.0, 225.0)),
        ("?50 - ?100", (50.0, 100.0, 75.0)),
        ("£500", (500.0, 500.0, 500.0)),
        ("200", (200.0, 200.0, 200.0)),
        ("£10.50 - £20.50", (10.5, 20.5, 15.5)),
        ("-£45", (45.0, 45.0, 45.0)),
        (None, (None, None, None)),
        (float("nan"), (None, None, None)),
        ("Not applicable", (None, None, None)),
    ],
)
def test_parse_cost(text: object, expected: tuple[float | None, ...]) -> None:
    assert parse_cost(text) == expected


def test_normalise_band() -> None:
    aliases = {"A+": "A"}
    assert normalise_band("c", aliases) == "C"
    assert normalise_band("A+", aliases) == "A"
    assert normalise_band("INVALID!", aliases) is None
    assert normalise_band(None, aliases) is None


def test_normalise_tenure() -> None:
    assert normalise_tenure("Rented (private)") == "rented (private)"
    assert normalise_tenure("Unknown") is None
    assert normalise_tenure(float("nan")) is None


def test_is_expired_boundary() -> None:
    as_of = pd.Timestamp("2026-11-09")
    dates = pd.Series(pd.to_datetime(["2016-11-09", "2016-11-10", "2020-01-01", None]))
    assert is_expired(dates, as_of).tolist() == [True, False, False, True]


@pytest.mark.parametrize(("lodged", "expiry"), [  # checked against the EPC register, 28 December 2026
    ("2010-07-05", "2020-07-04"), ("2016-02-29", "2026-02-28"), ("2016-03-01", "2026-02-28"), ("2018-03-01", "2028-02-29"),
])
def test_expiry_matches_the_register(lodged: str, expiry: str) -> None:
    assert expiry_date(lodged, 10) == expiry
    last_day = pd.Timestamp(expiry)
    dates = pd.Series([pd.Timestamp(lodged)])
    assert [is_expired(dates, last_day + pd.Timedelta(days=n)).item() for n in (0, 1)] == [False, True]


def test_withhold_recommendation_named_in_config() -> None:
    recs = pd.DataFrame({"lmk_key": ["a", "a"], "improvement_item": ["1", "2"], "summary": ["Fit LEDs", "Big Hall is cold"],
                         "payback_type": ["SHORT", "SHORT"]})
    out = recs_by_certificate(recs, {"SHORT": "short"}, {"a": 2})
    assert [r["text"] for r in out["a"]] == ["Fit LEDs", WITHHELD_TEXT]


def test_latest_per_key_keeps_newest_and_drops_null_keys() -> None:
    df = pd.DataFrame(
        {
            "lmk_key": ["a", "b", "c", "d"],
            "uprn": ["1", "1", "2", None],
            "lodgement_date": pd.to_datetime(["2015-01-01", "2020-01-01", "2019-01-01", "2024-01-01"]),
        }
    )
    out = latest_per_key(df, ["uprn"])
    assert sorted(out["lmk_key"]) == ["b", "c"]


def test_forbidden_columns() -> None:
    cols = ["uprn", "postcode", "ADDRESS1", "posttown", "band_current"]
    assert forbidden_columns(cols, ["address", "posttown"]) == ["ADDRESS1", "posttown"]


def test_latest_large_does_not_revive_a_superseded_large_certificate() -> None:
    certs = pd.DataFrame({
        "uprn": ["1", "1", "2", "3", None],
        "lmk_key": ["old-large", "new-small", "exactly", "over", "no-uprn"],
        "lodgement_date": pd.to_datetime(["2015-01-01", "2024-01-01", "2024-01-01", "2024-01-01", "2024-01-01"]),
        "floor_area_m2": [5000.0, 400.0, 1000.0, 1000.1, 5000.0],
    })
    assert latest_large(certs, 1000)["lmk_key"].tolist() == ["over"]


def test_most_common_label_ignores_stray_labels() -> None:
    df = pd.DataFrame({"c": ["E1", "E1", "E1", "E2"], "n": ["Reading", "Reading", "Wokingham", None]})
    assert most_common_label(df, "c", "n").to_dict() == {"E1": "Reading"}


def test_recs_by_certificate_orders_items_and_rejects_unknown_payback() -> None:
    recs = pd.DataFrame({
        "lmk_key": ["a", "a", "a", "b"], "improvement_item": ["10", "3", "2", "1"],
        "summary": ["Ten ", "Insert Recommendation here", None, "Boiler at 45-57 London Road only"], "payback_type": ["LONG", "OTHER", "OTHER", "LONG"],
    })
    mapping = {"LONG": "long", "OTHER": "other"}
    assert recs_by_certificate(recs, mapping)["a"] == [
        {"item": 2, "text": "", "payback_type": "other"},
        {"item": 10, "text": "Ten", "payback_type": "long"},
    ]
    assert recs_by_certificate(recs, mapping)["b"][0]["text"] == WITHHELD_TEXT
    with pytest.raises(ValueError, match="payback_type"):
        recs_by_certificate(recs, {"LONG": "long"})
