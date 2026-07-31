#!/usr/bin/env python3
"""Fetch DataLink previews for map2 v2 cluster_menu into data_source_v2/cluster_samples.

Defaults point at data_source_v2 only — never v1 data_source/.
Reuses DataLink helpers from enrich_cluster_sample_images.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[1]
_DEPS = _ROOT / ".python_deps"
if _DEPS.is_dir():
    sys.path.insert(0, str(_DEPS))

_SCRIPTS = Path(__file__).resolve().parent
if str(_SCRIPTS) not in sys.path:
    sys.path.insert(0, str(_SCRIPTS))

from enrich_cluster_sample_images import enrich  # noqa: E402

DEFAULT_DB = _ROOT / "data_source_v2" / "hst_cluster.sqlite"
DEFAULT_STORAGE = _ROOT / "data_source_v2" / "cluster_samples"


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--db", type=Path, default=DEFAULT_DB)
    p.add_argument("--storage", type=Path, default=DEFAULT_STORAGE)
    p.add_argument("--limit-clusters", type=int, default=None)
    p.add_argument("--sleep", type=float, default=0.25)
    args = p.parse_args(argv)

    if not args.db.is_file():
        raise SystemExit(f"DB not found: {args.db}")

    # Refuse accidental v1 targets when caller passes explicit paths that match v1 defaults
    v1_db = (_ROOT / "data_source" / "hst_cluster.sqlite").resolve()
    v1_samples = (_ROOT / "data_source" / "cluster_samples").resolve()
    if args.db.resolve() == v1_db:
        raise SystemExit(f"Refusing to enrich v1 DB: {args.db}")
    if args.storage.resolve() == v1_samples:
        raise SystemExit(f"Refusing to write v1 samples dir: {args.storage}")

    report = enrich(
        args.db,
        args.storage,
        limit_clusters=args.limit_clusters,
        sleep_s=args.sleep,
    )
    log_path = args.db.parent / "enrich_samples.log"
    try:
        log_path.write_text(
            "\n".join(f"{k}={v}" for k, v in report.items()) + "\n",
            encoding="utf-8",
        )
    except OSError:
        pass
    print("[enrich:v2] done", report)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
