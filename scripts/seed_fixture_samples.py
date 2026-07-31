#!/usr/bin/env python3
"""Set cluster_menu.sample_image_path and write tiny JPEG placeholders for Jest fixtures."""

from __future__ import annotations

import sqlite3
import sys
from pathlib import Path

MINI_JPEG = bytes([0xFF, 0xD8, 0xFF, 0xD9])


def main() -> int:
    root = Path(__file__).resolve().parents[1]
    db_path = root / "tests" / "fixtures" / "hst_cluster.sqlite"
    samples_dir = root / "tests" / "fixtures" / "cluster_samples"
    if not db_path.exists():
        print(f"missing fixture db: {db_path}", file=sys.stderr)
        return 1

    samples_dir.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(db_path)
    try:
        con.execute("UPDATE cluster_menu SET sample_image_path = cluster_label || '.jpg'")
        con.commit()
        for (label,) in con.execute("SELECT cluster_label FROM cluster_menu"):
            (samples_dir / f"{label}.jpg").write_bytes(MINI_JPEG)
    finally:
        con.close()

    print(f"seeded sample paths in {db_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
