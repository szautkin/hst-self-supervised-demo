#!/usr/bin/env python3
"""Merge map2 publisher-cluster parquet + HST VOTable into data_source_v2 SQLite.

v2 only — never writes to data_source/ (v1). Gallery samples are filled later by
enrich_cluster_samples_v2.py (DataLink by sample_publisher_id).

Collections:
  - labeled_observations: full VOTable row + cluster_label (TEXT)
  - cluster_menu: sample_publisher_id set; sample_image_path empty until enrich
  - cluster_publisher_ids / publisher_cluster
  - map2_meta: drz_id + cluster_canvas_path provenance
"""

from __future__ import annotations

import argparse
import sqlite3
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

_ROOT = Path(__file__).resolve().parents[1]
_DEPS = _ROOT / ".python_deps"
if _DEPS.is_dir():
    sys.path.insert(0, str(_DEPS))

_SCRIPTS = Path(__file__).resolve().parent
if str(_SCRIPTS) not in sys.path:
    sys.path.insert(0, str(_SCRIPTS))

import pyarrow.parquet as pq  # noqa: E402

from merge_faiss_votable_to_sqlite import (  # noqa: E402
    SQLITE_VOTABLE_NAMES,
    VOTABLE_COLUMNS,
    coerce_value,
    create_schema,
    extract_last_td_text_bytes,
    extract_td_texts_from_tr_inner,
    iter_votable_rows,
    parse_field_labels,
)

DEFAULT_DB = _ROOT / "data_source_v2" / "hst_cluster.sqlite"
DEFAULT_MAP2 = _ROOT / "data" / "map2_publisher_cluster.parquet"
DEFAULT_VOTABLE = _ROOT / "data" / "result_m5dfi4y08qob4alm.xml"


@dataclass(frozen=True)
class Map2Entry:
    cluster_label: str
    drz_id: str | None
    cluster_canvas_path: str | None


def _label_to_text(label: Any) -> str:
    if isinstance(label, bool):
        return str(label)
    if isinstance(label, int):
        return str(label)
    if isinstance(label, float) and label == int(label):
        return str(int(label))
    text = str(label).strip()
    try:
        return str(int(text))
    except ValueError:
        return text


def load_map2(parquet_path: Path) -> dict[str, Map2Entry]:
    table = pq.read_table(
        parquet_path,
        columns=["publisher_id", "cluster_label", "drz_id", "cluster_canvas_path"],
    )
    publisher_ids = table.column("publisher_id").to_pylist()
    labels = table.column("cluster_label").to_pylist()
    drz_ids = table.column("drz_id").to_pylist()
    canvases = table.column("cluster_canvas_path").to_pylist()
    out: dict[str, Map2Entry] = {}
    for pid, label, drz, canvas in zip(publisher_ids, labels, drz_ids, canvases):
        if pid is None or label is None:
            continue
        out[str(pid)] = Map2Entry(
            cluster_label=_label_to_text(label),
            drz_id=None if drz is None else str(drz),
            cluster_canvas_path=None if canvas is None else str(canvas),
        )
    return out


def ensure_map2_meta(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS map2_meta (
          publisher_id TEXT PRIMARY KEY,
          drz_id TEXT,
          cluster_canvas_path TEXT
        )
        """
    )
    conn.commit()


def merge_map2(
    map2_path: Path,
    votable_path: Path,
    db_path: Path,
    *,
    force: bool = False,
    hit_rate_guard: bool = True,
    hit_rate_window: int = 50_000,
    min_hit_rate: float = 0.0001,
    progress_every: int = 25_000,
) -> dict[str, Any]:
    if not map2_path.is_file():
        raise FileNotFoundError(map2_path)
    if not votable_path.is_file():
        raise FileNotFoundError(votable_path)

    # Safety: never target v1 data_source by accident when using defaults helper
    if "data_source" in db_path.parts and "data_source_v2" not in db_path.parts:
        if db_path.resolve() == (_ROOT / "data_source" / "hst_cluster.sqlite").resolve():
            raise RuntimeError(
                f"Refusing to write v1 DB path {db_path}. Use data_source_v2/."
            )

    db_path.parent.mkdir(parents=True, exist_ok=True)
    if db_path.exists() and force:
        db_path.unlink()

    map2 = load_map2(map2_path)
    map2_ids = set(map2.keys())
    map2_count = len(map2)
    print(f"[merge:v2] loaded map2 ids={map2_count}", flush=True)

    field_labels = parse_field_labels(votable_path)
    print(f"[merge:v2] VOTable fields={len(field_labels)}", flush=True)
    expected_labels = [c[2] for c in VOTABLE_COLUMNS]
    if len(field_labels) < len(expected_labels):
        raise RuntimeError(
            f"VOTable has {len(field_labels)} FIELD(s); expected {len(expected_labels)}"
        )
    label_to_idx = {lab: i for i, lab in enumerate(field_labels)}
    col_indices: list[int] = []
    for _, _, lab in VOTABLE_COLUMNS:
        if lab not in label_to_idx:
            raise RuntimeError(f"Missing VOTable FIELD: {lab!r}")
        col_indices.append(label_to_idx[lab])
    publisher_field_idx = label_to_idx["Publisher ID"]

    conn = sqlite3.connect(str(db_path))
    create_schema(conn)
    ensure_map2_meta(conn)

    insert_cols = ["cluster_label"] + SQLITE_VOTABLE_NAMES
    placeholders = ",".join("?" for _ in insert_cols)
    cur = conn.cursor()
    insert_obs_sql = (
        f"INSERT OR REPLACE INTO labeled_observations ({','.join(insert_cols)}) "
        f"VALUES ({placeholders})"
    )
    insert_cpi = (
        "INSERT OR REPLACE INTO cluster_publisher_ids (cluster_label, publisher_id) "
        "VALUES (?, ?)"
    )
    insert_meta = (
        "INSERT OR REPLACE INTO map2_meta (publisher_id, drz_id, cluster_canvas_path) "
        "VALUES (?, ?, ?)"
    )

    scanned = 0
    matched = 0
    batch: list[tuple[Any, ...]] = []
    cpi_batch: list[tuple[str, str]] = []
    meta_batch: list[tuple[str, str | None, str | None]] = []
    batch_size = 1000
    flushes = 0
    t0 = time.time()

    def flush() -> None:
        nonlocal batch, cpi_batch, meta_batch, flushes
        if batch:
            cur.executemany(insert_obs_sql, batch)
            batch = []
        if cpi_batch:
            cur.executemany(insert_cpi, cpi_batch)
            cpi_batch = []
        if meta_batch:
            cur.executemany(insert_meta, meta_batch)
            meta_batch = []
        flushes += 1
        if flushes % 5 == 0:
            conn.commit()

    for tr_inner in iter_votable_rows(votable_path):
        scanned += 1
        publisher_id = extract_last_td_text_bytes(tr_inner)
        if not publisher_id:
            continue
        if publisher_id not in map2_ids:
            if hit_rate_guard and scanned == hit_rate_window and matched == 0:
                flush()
                conn.close()
                raise RuntimeError(
                    f"Hit-rate guard: 0 matches in first {hit_rate_window} VOTable rows "
                    f"(map2 ids={map2_count}). Check publisher_id format."
                )
            if (
                hit_rate_guard
                and scanned == hit_rate_window
                and matched / max(scanned, 1) < min_hit_rate
            ):
                flush()
                conn.close()
                raise RuntimeError(
                    f"Hit-rate guard: only {matched}/{scanned} matches "
                    f"(<{min_hit_rate}). Aborting."
                )
            continue

        tr_text = tr_inner.decode("utf-8", errors="replace")
        cells = extract_td_texts_from_tr_inner(tr_text)
        if publisher_field_idx >= len(cells):
            continue
        cell_pub = cells[publisher_field_idx]
        if cell_pub:
            publisher_id = str(cell_pub)

        entry = map2[publisher_id]
        cluster_label = entry.cluster_label
        values: list[Any] = [cluster_label]
        for sqlite_name, idx in zip(SQLITE_VOTABLE_NAMES, col_indices):
            raw = cells[idx] if idx < len(cells) else None
            values.append(coerce_value(sqlite_name, raw if raw is None else str(raw)))
        values[-1] = publisher_id

        batch.append(tuple(values))
        cpi_batch.append((cluster_label, publisher_id))
        meta_batch.append((publisher_id, entry.drz_id, entry.cluster_canvas_path))
        matched += 1

        if len(batch) >= batch_size:
            flush()

        if progress_every and scanned % progress_every == 0:
            elapsed = time.time() - t0
            print(
                f"[merge:v2] scanned={scanned:,} matched={matched:,} "
                f"elapsed={elapsed:.1f}s",
                flush=True,
            )

    flush()

    cur.execute("DELETE FROM cluster_menu")
    cur.execute("DELETE FROM publisher_cluster")
    cur.execute(
        """
        INSERT INTO publisher_cluster (publisher_id, cluster_label)
        SELECT publisher_id, cluster_label FROM labeled_observations
        """
    )
    rows = cur.execute(
        """
        SELECT cluster_label, COUNT(*) AS n, MIN(publisher_id) AS sample_id
        FROM cluster_publisher_ids
        GROUP BY cluster_label
        ORDER BY cluster_label
        """
    ).fetchall()
    cur.executemany(
        """
        INSERT INTO cluster_menu (cluster_label, sample_publisher_id, sample_image_path, member_count)
        VALUES (?, ?, '', ?)
        """,
        [(lab, sample_id, n) for lab, n, sample_id in rows],
    )

    cur.execute("SELECT COUNT(*) FROM labeled_observations")
    lo_count = int(cur.fetchone()[0])
    unmatched_map2 = map2_count - lo_count

    now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    state = {
        "hst_sync_complete": "1",
        "merge_source": f"map2={map2_path.name};votable={votable_path.name}",
        "merge_timestamp": now,
        "source": "map2_v2",
        "map2_count": str(map2_count),
        "votable_scanned": str(scanned),
        "matched_count": str(lo_count),
        "cluster_count": str(len(rows)),
        "unmatched_map2": str(unmatched_map2),
    }
    for k, v in state.items():
        cur.execute(
            "INSERT OR REPLACE INTO sync_state (key, value) VALUES (?, ?)",
            (k, v),
        )
    conn.commit()

    report = {
        "map2_count": map2_count,
        "votable_scanned": scanned,
        "matched": lo_count,
        "unmatched_map2": unmatched_map2,
        "cluster_count": len(rows),
        "cluster_publisher_ids": cur.execute(
            "SELECT COUNT(*) FROM cluster_publisher_ids"
        ).fetchone()[0],
        "map2_meta": cur.execute("SELECT COUNT(*) FROM map2_meta").fetchone()[0],
        "db_path": str(db_path),
        "elapsed_sec": round(time.time() - t0, 2),
    }
    conn.close()

    log_path = db_path.parent / "merge_report.log"
    try:
        log_path.write_text(
            "\n".join(f"{k}={v}" for k, v in report.items()) + "\n",
            encoding="utf-8",
        )
    except OSError:
        pass

    if unmatched_map2 > 0:
        print(
            f"[merge:v2] warning: {unmatched_map2} map2 publisher_id(s) not found in VOTable",
            flush=True,
        )
    return report


def default_db_path() -> Path:
    return DEFAULT_DB


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--map2", type=Path, default=DEFAULT_MAP2)
    parser.add_argument("--votable", type=Path, default=DEFAULT_VOTABLE)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--force", action="store_true", help="Replace existing sqlite")
    parser.add_argument("--no-hit-rate-guard", action="store_true")
    args = parser.parse_args(argv)

    report = merge_map2(
        args.map2,
        args.votable,
        args.db,
        force=args.force,
        hit_rate_guard=not args.no_hit_rate_guard,
    )
    print("[merge:v2] done", report)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
