#!/usr/bin/env python3
"""Unit tests for enrich_cluster_sample_images with mocked DataLink."""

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

from enrich_cluster_sample_images import enrich  # noqa: E402
from merge_faiss_votable_to_sqlite import merge  # noqa: E402
from build_merge_fixtures import main as build_fixtures  # noqa: E402

TESTDATA = _SCRIPTS / "testdata"


@pytest.fixture()
def db_with_menu(tmp_path: Path) -> Path:
    build_fixtures()
    db_path = tmp_path / "t.sqlite"
    merge(
        TESTDATA / "faiss_mini.parquet",
        TESTDATA / "votable_mini.xml",
        db_path,
        force=True,
        hit_rate_guard=False,
        progress_every=0,
    )
    return db_path


def test_enrich_updates_sample_image_path(db_with_menu: Path, tmp_path: Path) -> None:
    storage = tmp_path / "samples"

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


def test_enrich_failure_leaves_path_empty(db_with_menu: Path, tmp_path: Path) -> None:
    storage = tmp_path / "samples"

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
