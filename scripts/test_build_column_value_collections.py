#!/usr/bin/env python3
"""Tests for column value collection builder (v2 vocab)."""

from __future__ import annotations

import sqlite3
import sys
from pathlib import Path

import pytest

_SCRIPTS = Path(__file__).resolve().parent
_ROOT = _SCRIPTS.parents[0]
_DEPS = _ROOT / ".python_deps"
if _DEPS.is_dir():
    sys.path.insert(0, str(_DEPS))
sys.path.insert(0, str(_SCRIPTS))

from build_column_value_collections import (  # noqa: E402
    DEFAULT_DB,
    build_collections,
    default_db_path,
)
from build_map2_merge_fixtures import main as build_fixtures  # noqa: E402
from merge_map2_votable_to_sqlite import merge_map2  # noqa: E402

TESTDATA = _SCRIPTS / "testdata_v2"
MAP2 = TESTDATA / "map2_mini.parquet"
VOTABLE = TESTDATA / "votable_mini.xml"


@pytest.fixture(scope="module")
def merged_db(tmp_path_factory: pytest.TempPathFactory) -> Path:
    build_fixtures()
    db_path = tmp_path_factory.mktemp("vocab") / "test.sqlite"
    merge_map2(
        MAP2,
        VOTABLE,
        db_path,
        force=True,
        hit_rate_guard=False,
        progress_every=0,
    )
    return db_path


def test_default_db_is_data_source_v2() -> None:
    path = default_db_path()
    assert path == DEFAULT_DB
    assert "data_source_v2" in path.parts


def test_build_collections_writes_meta_and_values(merged_db: Path) -> None:
    report = build_collections(merged_db, max_distinct=10, force=True)
    assert report["max_distinct"] == 10
    assert len(report["collections"]) >= 1

    con = sqlite3.connect(merged_db)
    meta = {
        r[0]: r[1]
        for r in con.execute(
            "SELECT column_name, distinct_count FROM column_value_collection_meta"
        )
    }
    assert meta == report["collections"]

    # instrument should be low-cardinality in fixtures
    if "instrument" in meta:
        values = [
            r[0]
            for r in con.execute(
                """
                SELECT value FROM column_value_collections
                WHERE column_name='instrument'
                ORDER BY sort_order
                """
            )
        ]
        assert len(values) == meta["instrument"]
        assert all(v.strip() for v in values)

    # High-cardinality / skipped columns must not appear
    assert "publisher_id" not in meta
    assert "cluster_label" not in meta
    assert "ra" not in meta

    built = con.execute(
        "SELECT value FROM sync_state WHERE key='column_value_collections_built_at'"
    ).fetchone()
    con.close()
    assert built and built[0]


def test_force_required_on_second_build(merged_db: Path) -> None:
    build_collections(merged_db, max_distinct=10, force=True)
    with pytest.raises(RuntimeError, match="--force"):
        build_collections(merged_db, max_distinct=10, force=False)
    build_collections(merged_db, max_distinct=10, force=True)


def test_high_cardinality_skipped(merged_db: Path) -> None:
    report = build_collections(merged_db, max_distinct=1, force=True, always=set())
    for _name, n in report["collections"].items():
        assert n == 1
    for _name, n in report["skipped_high_cardinality"].items():
        assert n > 1


def test_filter_always_included_above_threshold(merged_db: Path) -> None:
    report = build_collections(merged_db, max_distinct=1, force=True, always={"filter"})
    assert "filter" in report["collections"]
    assert report["collections"]["filter"] >= 1
    if report["collections"]["filter"] > 1:
        assert "filter" in report["always_forced"]
