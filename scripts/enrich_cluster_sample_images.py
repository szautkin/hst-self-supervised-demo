#!/usr/bin/env python3
"""Fetch DataLink preview/thumbs for cluster sample publisher IDs and store locally.

Updates cluster_menu.sample_image_path. Use --limit-clusters for smoke runs.
"""

from __future__ import annotations

import argparse
import re
import sqlite3
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[1]
_DEPS = _ROOT / ".python_deps"
if _DEPS.is_dir():
    sys.path.insert(0, str(_DEPS))

DATALINK_URL = "https://ws.cadc-ccda.hia-iha.nrc-cnrc.gc.ca/caom2ops/datalink"


def decode_xml(text: str) -> str:
    return (
        text.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", '"')
        .replace("&apos;", "'")
        .strip()
    )


def extract_tds(tr_xml: str) -> list[str]:
    normalized = re.sub(r"<TD\s*/>", "<TD></TD>", tr_xml)
    return [decode_xml(m.group(1)) for m in re.finditer(r"<TD[^>]*>([\s\S]*?)</TD>", normalized)]


def is_image(url: str, content_type: str | None) -> bool:
    if content_type and content_type.lower().startswith("image/"):
        return True
    return bool(re.search(r"\.(png|jpg|jpeg|webp|gif)(\?|$)", url, re.I))


def fetch_datalink_image_url(publisher_id: str, timeout: float = 60.0) -> str | None:
    params = urllib.parse.urlencode({"ID": publisher_id})
    req = urllib.request.Request(f"{DATALINK_URL}?{params}")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        xml = resp.read().decode("utf-8", errors="replace")

    thumb = None
    preview = None
    first = None
    for m in re.finditer(r"<TR>([\s\S]*?)</TR>", xml):
        cells = extract_tds(m.group(1))
        if len(cells) < 8:
            continue
        access_url = cells[1] if len(cells) > 1 else ""
        semantics = cells[3] if len(cells) > 3 else ""
        content_type = cells[7] if len(cells) > 7 else None
        if not access_url or not is_image(access_url, content_type):
            continue
        if first is None:
            first = access_url
        if semantics == "#thumbnail":
            thumb = access_url
        elif semantics == "#preview" and preview is None:
            preview = access_url
    return thumb or preview or first


def download(url: str, dest: Path, timeout: float = 60.0) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = resp.read()
    dest.write_bytes(data)


def enrich(
    db_path: Path,
    storage_dir: Path,
    *,
    limit_clusters: int | None = None,
    sleep_s: float = 0.2,
    one_per_cluster: bool = True,
) -> dict[str, int]:
    conn = sqlite3.connect(str(db_path))
    cur = conn.cursor()
    rows = cur.execute(
        """
        SELECT cluster_label, sample_publisher_id, sample_image_path
        FROM cluster_menu
        ORDER BY cluster_label
        """
    ).fetchall()
    if limit_clusters is not None:
        rows = rows[:limit_clusters]

    attempted = 0
    updated = 0
    failed = 0

    for cluster_label, sample_publisher_id, existing_path in rows:
        if existing_path:
            continue
        publisher_id = sample_publisher_id
        if not publisher_id:
            if one_per_cluster:
                got = cur.execute(
                    """
                    SELECT publisher_id FROM cluster_publisher_ids
                    WHERE cluster_label=? ORDER BY publisher_id LIMIT 1
                    """,
                    (cluster_label,),
                ).fetchone()
                publisher_id = got[0] if got else None
        if not publisher_id:
            failed += 1
            continue

        attempted += 1
        try:
            image_url = fetch_datalink_image_url(publisher_id)
            if not image_url:
                failed += 1
                continue
            # Prefer extension from URL
            ext = ".jpg"
            m = re.search(r"\.(png|jpg|jpeg|webp|gif)(\?|$)", image_url, re.I)
            if m:
                ext = "." + m.group(1).lower().replace("jpeg", "jpg")
            rel = f"{cluster_label}{ext}"
            dest = storage_dir / rel
            download(image_url, dest)
            cur.execute(
                "UPDATE cluster_menu SET sample_image_path=?, sample_publisher_id=? WHERE cluster_label=?",
                (rel, publisher_id, cluster_label),
            )
            conn.commit()
            updated += 1
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError) as exc:
            print(f"[enrich] fail cluster={cluster_label}: {exc}", flush=True)
            failed += 1
        time.sleep(sleep_s)

    conn.close()
    return {"attempted": attempted, "updated": updated, "failed": failed}


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--db", type=Path, default=_ROOT / "data_source" / "hst_cluster.sqlite")
    p.add_argument(
        "--storage",
        type=Path,
        default=_ROOT / "data_source" / "cluster_samples",
    )
    p.add_argument("--limit-clusters", type=int, default=None)
    p.add_argument("--sleep", type=float, default=0.25)
    args = p.parse_args(argv)

    if not args.db.is_file():
        raise SystemExit(f"DB not found: {args.db}")

    report = enrich(
        args.db,
        args.storage,
        limit_clusters=args.limit_clusters,
        sleep_s=args.sleep,
    )
    print("[enrich] done", report)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
