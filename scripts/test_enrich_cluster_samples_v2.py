#!/usr/bin/env python3
"""Unit tests for enrich_cluster_samples_v2 with mocked DataLink."""

from __future__ import annotations

import sqlite3
import sys
from pathlib import Path
from unittest.mock import patch

import pytest

_SCRIPTS = Path(__file__).resolve().parent
_ROOT = _SCRIPTS.parents[0]
_DEPS = _ROOT / ".python_deps"
if _DEPS.is_dir():
    sys.path.insert(0, str(_DEPS))
sys.path.insert(0, str(_SCRIPTS))

from build_map2_merge_fixtures import main as build_fixtures  # noqa: E402
from enrich_cluster_sample_images import enrich  # noqa: E402
from enrich_cluster_samples_v2 import DEFAULT_DB, DEFAULT_STORAGE, main as enrich_main  # noqa: E402
from merge_map2_votable_to_sqlite import merge_map2  # noqa: E402

TESTDATA = _SCRIPTS / "testdata_v2"


@pytest.fixture()
def db_with_menu(tmp_path: Path) -> Path:
    build_fixtures()
    db_path = tmp_path / "t.sqlite"
    merge_map2(
        TESTDATA / "map2_mini.parquet",
        TESTDATA / "votable_mini.xml",
        db_path,
        force=True,
        hit_rate_guard=False,
        progress_every=0,
    )
    return db_path


def test_v2_defaults_not_v1() -> None:
    assert "data_source_v2" in DEFAULT_DB.parts
    assert "data_source_v2" in DEFAULT_STORAGE.parts
    assert DEFAULT_DB != _ROOT / "data_source" / "hst_cluster.sqlite"
    assert DEFAULT_STORAGE != _ROOT / "data_source" / "cluster_samples"


def test_enrich_updates_sample_image_path(db_with_menu: Path, tmp_path: Path) -> None:
    storage = tmp_path / "samples_v2"

    def fake_fetch(_publisher_id: str, timeout: float = 60.0) -> str:
        return "https://example.test/thumb.jpg"

    def fake_download(url: str, dest: Path, timeout: float = 60.0) -> None:
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(b"fake-image-bytes")

    with (
        patch("enrich_cluster_sample_images.fetch_datalink_image_url", side_effect=fake_fetch),
        patch("enrich_cluster_sample_images.download", side_effect=fake_download),
    ):
        report = enrich(db_with_menu, storage, sleep_s=0)

    assert report["updated"] >= 1
    con = sqlite3.connect(db_with_menu)
    rows = con.execute(
        "SELECT cluster_label, sample_image_path FROM cluster_menu ORDER BY cluster_label"
    ).fetchall()
    con.close()
    filled = [r for r in rows if r[1]]
    assert len(filled) == report["updated"]
    for _lab, path in filled:
        assert (storage / path).is_file()
        assert not str(storage).endswith("data_source/cluster_samples")


def test_enrich_failure_leaves_path_empty(db_with_menu: Path, tmp_path: Path) -> None:
    storage = tmp_path / "samples_v2"

    with patch(
        "enrich_cluster_sample_images.fetch_datalink_image_url",
        side_effect=TimeoutError("boom"),
    ):
        report = enrich(db_with_menu, storage, limit_clusters=1, sleep_s=0)

    assert report["failed"] >= 1
    con = sqlite3.connect(db_with_menu)
    paths = [r[0] for r in con.execute("SELECT sample_image_path FROM cluster_menu").fetchall()]
    con.close()
    assert all(p == "" for p in paths)


def test_cli_refuses_v1_db(tmp_path: Path) -> None:
    v1_db = _ROOT / "data_source" / "hst_cluster.sqlite"
    storage = tmp_path / "ok_samples"
    storage.mkdir()
    with pytest.raises(SystemExit, match="Refusing to enrich v1"):
        enrich_main(["--db", str(v1_db), "--storage", str(storage)])


def test_cli_refuses_v1_storage(db_with_menu: Path) -> None:
    v1_samples = _ROOT / "data_source" / "cluster_samples"
    with pytest.raises(SystemExit, match="Refusing to write v1 samples"):
        enrich_main(["--db", str(db_with_menu), "--storage", str(v1_samples)])
