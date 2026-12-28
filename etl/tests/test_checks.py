from pathlib import Path

import pandas as pd

from risklens_etl.checks import address_like, check_file


def test_address_like_catches_street_addresses() -> None:
    assert address_like("5, Ackland Close") == ["5, Ackland Close"]
    assert address_like("Flat 2, 14 Queens Gate Terrace") == ["14 Queens Gate Terrace"]


def test_address_like_ignores_recommendation_text() -> None:
    for text in ["Increase loft insulation to 270 mm", "Floor insulation", "Solar water heating",
                 "Replace boiler with new condensing boiler", "YO30 5NJ", "RL-0001"]:
        assert address_like(text) == []


def test_address_inside_nested_parquet_column_is_found(tmp_path: Path) -> None:
    path = tmp_path / "nested.parquet"
    rows = [[{"item": i, "text": "Fit LEDs"} for i in range(40)] + [{"item": 41, "text": "See 57 London Road"}], []]
    pd.DataFrame({"recs": rows}).to_parquet(path)
    assert any("57 London Road" in p for p in check_file(path))
