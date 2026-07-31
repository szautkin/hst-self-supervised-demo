#!/usr/bin/env python3
"""Build low-cardinality column value collections in data_source_v2 SQLite.

Scans labeled_observations and materializes distinct value sets for columns whose
cardinality is in 1..max_distinct (default 10). The API reads these tables to
populate filter dropdowns — no live DISTINCT on every request.

Usage:
  python3 scripts/build_column_value_collections.py [--db PATH] [--max-distinct 10] [--force]
"""

from __future__ import annotations

import argparse
import re
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = _ROOT / "data_source_v2" / "hst_cluster.sqlite"

# Never materialize as filter collections (IDs, continuous, blobs, funnel).
SKIP_COLUMNS = frozenset(
    {
        "publisher_id",
        "preview",
        "downloadable",
        "shape",
        "plane_id",
        "obs_id",
        "product_id",
        "cluster_label",
        "proposal_title",
        "ra",
        "dec",
        "start_date",
        "end_date",
        "int_time",
        "min_wavelength",
        "max_wavelength",
        "field_of_view",
        "pixel_scale",
        "resolving_power",
        "iq",
        "tau",
        "rest_frame_energy",
        "sequence_number",
        "data_release",
        "meta_release",
        "prov_last_executed",
        "prov_inputs",
        "prov_reference",
        "prov_version",
        "prov_project",
        "prov_producer",
        "prov_run_id",
    }
)

SKIP_SUFFIXES = ("_keywords",)
SKIP_PREFIXES = ("prov_",)

# Always materialize even when distinct count exceeds max_distinct (bandpass, etc.).
DEFAULT_ALWAYS_COLUMNS = frozenset({"filter"})

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS column_value_collection_meta (
  column_name TEXT PRIMARY KEY,
  distinct_count INTEGER NOT NULL,
  max_distinct INTEGER NOT NULL,
  built_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS column_value_collections (
  column_name TEXT NOT NULL,
  value TEXT NOT NULL,
  value_count INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (column_name, value)
);

CREATE INDEX IF NOT EXISTS idx_cvc_column
  ON column_value_collections(column_name, sort_order);

CREATE TABLE IF NOT EXISTS sync_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
"""


def default_db_path() -> Path:
    return DEFAULT_DB


def _is_skipped(column: str) -> bool:
    if column in SKIP_COLUMNS:
        return True
    if any(column.endswith(sfx) for sfx in SKIP_SUFFIXES):
        return True
    if any(column.startswith(pfx) for pfx in SKIP_PREFIXES):
        return True
    return False


def _quote_ident(name: str) -> str:
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", name):
        raise ValueError(f"unsafe column name: {name!r}")
    return f'"{name}"'


def _value_sort_key(value: str) -> tuple[int, float | str]:
    try:
        return (0, float(value))
    except ValueError:
        return (1, value.casefold())


def list_candidate_columns(con: sqlite3.Connection) -> list[str]:
    rows = con.execute("PRAGMA table_info(labeled_observations)").fetchall()
    cols = [str(r[1]) for r in rows]
    return [c for c in cols if not _is_skipped(c)]


def distinct_stats(
    con: sqlite3.Connection, column: str
) -> tuple[int, list[tuple[str, int]]]:
    ident = _quote_ident(column)
    # Non-null, non-blank text forms only.
    count_sql = f"""
      SELECT COUNT(DISTINCT TRIM(CAST({ident} AS TEXT)))
      FROM labeled_observations
      WHERE {ident} IS NOT NULL
        AND TRIM(CAST({ident} AS TEXT)) != ''
    """
    distinct_count = int(con.execute(count_sql).fetchone()[0])
    value_sql = f"""
      SELECT TRIM(CAST({ident} AS TEXT)) AS v, COUNT(*) AS c
      FROM labeled_observations
      WHERE {ident} IS NOT NULL
        AND TRIM(CAST({ident} AS TEXT)) != ''
      GROUP BY v
    """
    values = [(str(r[0]), int(r[1])) for r in con.execute(value_sql).fetchall()]
    values.sort(key=lambda pair: _value_sort_key(pair[0]))
    return distinct_count, values


def ensure_schema(con: sqlite3.Connection) -> None:
    con.executescript(SCHEMA_SQL)


def build_collections(
    db_path: Path,
    *,
    max_distinct: int = 10,
    force: bool = False,
    always: frozenset[str] | set[str] | None = None,
) -> dict[str, Any]:
    if max_distinct < 1:
        raise ValueError("max_distinct must be >= 1")
    if not db_path.is_file():
        raise FileNotFoundError(f"DB not found: {db_path}")

    always_cols = frozenset(always) if always is not None else DEFAULT_ALWAYS_COLUMNS
    # Always columns must not be in the hard skip list.
    always_cols = frozenset(c for c in always_cols if not _is_skipped(c))

    built_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    con = sqlite3.connect(db_path)
    try:
        ensure_schema(con)
        labeled = con.execute("SELECT COUNT(*) FROM labeled_observations").fetchone()[0]
        if labeled == 0:
            raise RuntimeError(f"labeled_observations is empty in {db_path}")

        existing = con.execute(
            "SELECT COUNT(*) FROM column_value_collection_meta"
        ).fetchone()[0]
        if existing > 0 and not force:
            raise RuntimeError(
                "column_value_collections already present; pass --force to rebuild"
            )

        candidates = list_candidate_columns(con)
        # Ensure always columns are considered even if somehow filtered earlier.
        for col in sorted(always_cols):
            if col not in candidates:
                candidates.append(col)

        kept: dict[str, int] = {}
        skipped_high: dict[str, int] = {}
        forced: list[str] = []

        with con:
            con.execute("DELETE FROM column_value_collections")
            con.execute("DELETE FROM column_value_collection_meta")

            for column in candidates:
                distinct_count, values = distinct_stats(con, column)
                force_keep = column in always_cols
                if distinct_count < 1:
                    continue
                if distinct_count > max_distinct and not force_keep:
                    skipped_high[column] = distinct_count
                    continue
                if force_keep and distinct_count > max_distinct:
                    forced.append(column)

                con.execute(
                    """
                    INSERT INTO column_value_collection_meta
                      (column_name, distinct_count, max_distinct, built_at)
                    VALUES (?, ?, ?, ?)
                    """,
                    (column, distinct_count, max_distinct, built_at),
                )
                for sort_order, (value, count) in enumerate(values):
                    con.execute(
                        """
                        INSERT INTO column_value_collections
                          (column_name, value, value_count, sort_order)
                        VALUES (?, ?, ?, ?)
                        """,
                        (column, value, count, sort_order),
                    )
                kept[column] = distinct_count

            con.execute(
                """
                INSERT OR REPLACE INTO sync_state (key, value)
                VALUES ('column_value_collections_built_at', ?)
                """,
                (built_at,),
            )
            con.execute(
                """
                INSERT OR REPLACE INTO sync_state (key, value)
                VALUES ('column_value_collections_max_distinct', ?)
                """,
                (str(max_distinct),),
            )

        return {
            "db": str(db_path),
            "built_at": built_at,
            "max_distinct": max_distinct,
            "labeled_rows": labeled,
            "collections": kept,
            "skipped_high_cardinality": skipped_high,
            "always_forced": forced,
        }
    finally:
        con.close()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--db",
        type=Path,
        default=default_db_path(),
        help=f"SQLite path (default: {DEFAULT_DB})",
    )
    parser.add_argument(
        "--max-distinct",
        type=int,
        default=10,
        help="Max distinct values for a column to become a collection (default: 10)",
    )
    parser.add_argument(
        "--always",
        action="append",
        default=[],
        help=(
            "Column to always include as a collection even above max-distinct "
            "(repeatable). Default always includes: filter"
        ),
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Rebuild collections even if already present",
    )
    args = parser.parse_args(argv)

    always = set(DEFAULT_ALWAYS_COLUMNS)
    always.update(args.always)

    try:
        report = build_collections(
            args.db,
            max_distinct=args.max_distinct,
            force=args.force,
            always=always,
        )
    except Exception as exc:  # noqa: BLE001 — CLI surface
        print(f"error: {exc}", file=sys.stderr)
        return 1

    print(f"db={report['db']}")
    print(f"built_at={report['built_at']}")
    print(f"max_distinct={report['max_distinct']}")
    print(f"labeled_rows={report['labeled_rows']}")
    print(f"collections={len(report['collections'])}")
    for name, n in sorted(report["collections"].items(), key=lambda x: x[0]):
        mark = " (always)" if name in report["always_forced"] else ""
        print(f"  {name}: {n}{mark}")
    if report["skipped_high_cardinality"]:
        print("skipped_high_cardinality:")
        for name, n in sorted(
            report["skipped_high_cardinality"].items(), key=lambda x: x[0]
        ):
            print(f"  {name}: {n}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
