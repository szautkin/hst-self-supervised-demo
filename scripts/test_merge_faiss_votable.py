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

from build_merge_fixtures import IDS, main as build_fixtures  # noqa: E402
from merge_faiss_votable_to_sqlite import (  # noqa: E402
    SQLITE_VOTABLE_NAMES,
    VOTABLE_COLUMNS,
    merge,
)

TESTDATA = _SCRIPTS / "testdata"
FAISS = TESTDATA / "faiss_mini.parquet"
VOTABLE = TESTDATA / "votable_mini.xml"


@pytest.fixture(scope="module")
def merged_db(tmp_path_factory: pytest.TempPathFactory) -> Path:
    build_fixtures()
    db_path = tmp_path_factory.mktemp("merge") / "test.sqlite"
    report = merge(
        FAISS,
        VOTABLE,
        db_path,
        force=True,
        hit_rate_guard=False,
        progress_every=0,
    )
    assert report["matched"] == 4
    return db_path


def test_schema_has_full_votable_columns(merged_db: Path) -> None:
    con = sqlite3.connect(merged_db)
    cols = [r[1] for r in con.execute("PRAGMA table_info(labeled_observations)").fetchall()]
    con.close()
    assert "cluster_label" in cols
    for name in SQLITE_VOTABLE_NAMES:
        assert name in cols
    assert len(cols) == 1 + len(VOTABLE_COLUMNS)


def test_inner_join_keeps_only_faiss_hits(merged_db: Path) -> None:
    con = sqlite3.connect(merged_db)
    n = con.execute("SELECT COUNT(*) FROM labeled_observations").fetchone()[0]
    pubs = {
        r[0]
        for r in con.execute("SELECT publisher_id FROM labeled_observations").fetchall()
    }
    con.close()
    assert n == 4
    assert "ivo://cadc.nrc.ca/mirror/HST?other/PRODUCT" not in pubs
    for pid, _ in IDS:
        assert pid in pubs


def test_cluster_label_copied_from_faiss(merged_db: Path) -> None:
    con = sqlite3.connect(merged_db)
    for pid, label in IDS:
        got = con.execute(
            "SELECT cluster_label FROM labeled_observations WHERE publisher_id=?",
            (pid,),
        ).fetchone()[0]
        assert got == label
    con.close()


def test_cluster_menu_built(merged_db: Path) -> None:
    con = sqlite3.connect(merged_db)
    rows = con.execute(
        "SELECT cluster_label, sample_publisher_id, sample_image_path, member_count "
        "FROM cluster_menu ORDER BY cluster_label"
    ).fetchall()
    con.close()
    assert len(rows) == 3  # 26, 61, 3
    for _lab, sample_id, path, count in rows:
        assert path == ""
        assert sample_id
        assert count > 0
    by_label = {r[0]: r for r in rows}
    assert by_label["26"][3] == 2
    assert by_label["61"][3] == 1
    assert by_label["3"][3] == 1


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
    menu = {
        r[0]: r[1]
        for r in con.execute(
            "SELECT cluster_label, member_count FROM cluster_menu"
        ).fetchall()
    }
    con.close()
    assert set(lo) == cpi
    for lab, n in menu.items():
        assert sum(1 for c, _ in cpi if c == lab) == n


def test_publisher_id_is_pk(merged_db: Path) -> None:
    """Duplicate fixture row upserts — still one row for fixture_a."""
    con = sqlite3.connect(merged_db)
    n = con.execute(
        "SELECT COUNT(*) FROM labeled_observations WHERE publisher_id=?",
        (IDS[0][0],),
    ).fetchone()[0]
    intent = con.execute(
        "SELECT intent FROM labeled_observations WHERE publisher_id=?",
        (IDS[0][0],),
    ).fetchone()[0]
    con.close()
    assert n == 1
    assert intent == "science"  # last upsert wins


def test_empty_cells_become_null(merged_db: Path) -> None:
    con = sqlite3.connect(merged_db)
    band = con.execute(
        "SELECT band FROM labeled_observations WHERE publisher_id=?",
        (IDS[1][0],),
    ).fetchone()[0]
    con.close()
    assert band is None


def test_hit_rate_guard(tmp_path: Path) -> None:
    build_fixtures()
    # FAISS with ids that never appear in votable
    import pyarrow as pa
    import pyarrow.parquet as pq

    bad = tmp_path / "bad_faiss.parquet"
    pq.write_table(
        pa.table(
            {
                "publisher_id": ["ivo://never-match"],
                "cluster_label": [1],
            }
        ),
        bad,
    )
    db_path = tmp_path / "bad.sqlite"
    with pytest.raises(RuntimeError, match="Hit-rate guard"):
        merge(
            bad,
            VOTABLE,
            db_path,
            force=True,
            hit_rate_guard=True,
            hit_rate_window=3,
            min_hit_rate=0.5,
            progress_every=0,
        )
