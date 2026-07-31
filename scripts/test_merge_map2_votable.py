#!/usr/bin/env python3
"""Tests for map2 + VOTable → data_source_v2 merge."""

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

from build_map2_merge_fixtures import IDS, main as build_fixtures  # noqa: E402
from merge_faiss_votable_to_sqlite import SQLITE_VOTABLE_NAMES, VOTABLE_COLUMNS  # noqa: E402
from merge_map2_votable_to_sqlite import (  # noqa: E402
    DEFAULT_DB,
    default_db_path,
    merge_map2,
)

TESTDATA = _SCRIPTS / "testdata_v2"
MAP2 = TESTDATA / "map2_mini.parquet"
VOTABLE = TESTDATA / "votable_mini.xml"


@pytest.fixture(scope="module")
def merged_db(tmp_path_factory: pytest.TempPathFactory) -> Path:
    build_fixtures()
    db_path = tmp_path_factory.mktemp("merge_v2") / "test.sqlite"
    report = merge_map2(
        MAP2,
        VOTABLE,
        db_path,
        force=True,
        hit_rate_guard=False,
        progress_every=0,
    )
    assert report["matched"] == 4
    return db_path


def test_default_db_is_data_source_v2() -> None:
    path = default_db_path()
    assert path == DEFAULT_DB
    assert "data_source_v2" in path.parts
    assert path.name == "hst_cluster.sqlite"
    # Must not be the v1 path
    assert path != _ROOT / "data_source" / "hst_cluster.sqlite"


def test_schema_has_full_votable_columns(merged_db: Path) -> None:
    con = sqlite3.connect(merged_db)
    cols = [r[1] for r in con.execute("PRAGMA table_info(labeled_observations)").fetchall()]
    tables = {
        r[0]
        for r in con.execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        ).fetchall()
    }
    con.close()
    assert "cluster_label" in cols
    for name in SQLITE_VOTABLE_NAMES:
        assert name in cols
    assert len(cols) == 1 + len(VOTABLE_COLUMNS)
    assert "map2_meta" in tables


def test_inner_join_keeps_only_map2_hits(merged_db: Path) -> None:
    con = sqlite3.connect(merged_db)
    n = con.execute("SELECT COUNT(*) FROM labeled_observations").fetchone()[0]
    pubs = {
        r[0]
        for r in con.execute("SELECT publisher_id FROM labeled_observations").fetchall()
    }
    con.close()
    assert n == 4
    assert "ivo://cadc.nrc.ca/mirror/HST?other/PRODUCT" not in pubs
    for pid, _, _ in IDS:
        assert pid in pubs


def test_cluster_label_from_map2_as_text(merged_db: Path) -> None:
    con = sqlite3.connect(merged_db)
    for pid, label, _ in IDS:
        got = con.execute(
            "SELECT cluster_label FROM labeled_observations WHERE publisher_id=?",
            (pid,),
        ).fetchone()[0]
        assert got == str(label)
    con.close()


def test_cluster_menu_sample_path_empty_until_enrich(merged_db: Path) -> None:
    con = sqlite3.connect(merged_db)
    rows = con.execute(
        "SELECT cluster_label, sample_publisher_id, sample_image_path, member_count "
        "FROM cluster_menu ORDER BY cluster_label"
    ).fetchall()
    con.close()
    assert len(rows) == 3  # 0, 1, 26
    for lab, sample_id, path, count in rows:
        assert path == ""
        assert sample_id
        assert count > 0
    by_label = {r[0]: r for r in rows}
    assert by_label["0"][3] == 2
    assert by_label["1"][3] == 1
    assert by_label["26"][3] == 1


def test_map2_meta_provenance(merged_db: Path) -> None:
    con = sqlite3.connect(merged_db)
    for pid, _label, drz in IDS:
        row = con.execute(
            "SELECT drz_id, cluster_canvas_path FROM map2_meta WHERE publisher_id=?",
            (pid,),
        ).fetchone()
        assert row is not None
        assert row[0] == drz
        assert row[1] and "cluster_canvases" in row[1]
    con.close()


def test_cluster_publisher_id_sets(merged_db: Path) -> None:
    con = sqlite3.connect(merged_db)
    lo = con.execute(
        "SELECT cluster_label, publisher_id FROM labeled_observations"
    ).fetchall()
    cpi = set(
        con.execute(
            "SELECT cluster_label, publisher_id FROM cluster_publisher_ids"
        ).fetchall()
    )
    con.close()
    assert set(lo) == cpi


def test_refuses_v1_db_path(tmp_path: Path) -> None:
    build_fixtures()
    v1_like = _ROOT / "data_source" / "hst_cluster.sqlite"
    # Only assert guard when that exact resolve path is targeted; use force path check
    # by calling merge_map2 with the v1 default path if it would be written — skip if
    # we shouldn't touch real v1 file. Use a path that resolves the same way:
    from merge_map2_votable_to_sqlite import merge_map2 as m

    # Simulate by checking the guard with the real v1 path without force delete if missing
    # Use tmp that we rename conceptually — call with Path that equals v1 resolve only
    # when file doesn't exist yet under a fake structure is hard. Unit-test the condition:
    import merge_map2_votable_to_sqlite as mod

    assert mod.DEFAULT_DB.parts[-2] == "data_source_v2"
    with pytest.raises(RuntimeError, match="Refusing to write v1"):
        m(
            MAP2,
            VOTABLE,
            v1_like,
            force=False,
            hit_rate_guard=False,
            progress_every=0,
        )
