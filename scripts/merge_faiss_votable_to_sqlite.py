#!/usr/bin/env python3
"""Merge FAISS parquet + HST VOTable into SQLite collections.

Collections:
  - labeled_observations: full VOTable row + cluster_label
  - cluster_menu: one stub per cluster (sample_image_path empty)
  - cluster_publisher_ids: per-cluster publisher_id sets for later DataLink
"""

from __future__ import annotations

import argparse
import re
import sqlite3
import sys
import time
from pathlib import Path
from typing import Any

# Allow local .python_deps without activating a venv
_ROOT = Path(__file__).resolve().parents[1]
_DEPS = _ROOT / ".python_deps"
if _DEPS.is_dir():
    sys.path.insert(0, str(_DEPS))

import pyarrow.parquet as pq  # noqa: E402

# lxml is optional (legacy); merge uses a streaming TR scanner.
try:
    from lxml import etree  # noqa: F401,E402
except ImportError:
    etree = None  # type: ignore

VOTABLE_COLUMNS: list[tuple[str, str, str]] = [
    # (sqlite_name, sql_type, votable_label)
    ("preview", "TEXT", "Preview"),
    ("collection", "TEXT", "Collection"),
    ("proposal_project", "TEXT", "Proposal Project"),
    ("obs_id", "TEXT", "Obs. ID"),
    ("product_id", "TEXT", "Product ID"),
    ("ra", "REAL", "RA (J2000.0)"),
    ("dec", "REAL", "Dec. (J2000.0)"),
    ("target_name", "TEXT", "Target Name"),
    ("start_date", "REAL", "Start Date"),
    ("int_time", "REAL", "Int. Time"),
    ("instrument", "TEXT", "Instrument"),
    ("filter", "TEXT", "Filter"),
    ("cal_lev", "INTEGER", "Cal. Lev."),
    ("obs_type", "TEXT", "Obs. Type"),
    ("proposal_id", "TEXT", "Proposal ID"),
    ("pi_name", "TEXT", "P.I. Name"),
    ("min_wavelength", "REAL", "Min. Wavelength"),
    ("max_wavelength", "REAL", "Max. Wavelength"),
    ("data_release", "TEXT", "Data Release"),
    ("field_of_view", "REAL", "Field of View"),
    ("shape", "TEXT", "Shape"),
    ("pixel_scale", "REAL", "Pixel Scale"),
    ("resolving_power", "REAL", "Resolving Power"),
    ("end_date", "REAL", "End Date"),
    ("data_type", "TEXT", "Data Type"),
    ("moving_target", "INTEGER", "Moving Target"),
    ("provenance_name", "TEXT", "Provenance Name"),
    ("provenance_keywords", "TEXT", "Provenance Keywords"),
    ("intent", "TEXT", "Intent"),
    ("target_type", "TEXT", "Target Type"),
    ("target_standard", "INTEGER", "Target Standard"),
    ("target_keywords", "TEXT", "Target Keywords"),
    ("meta_release", "TEXT", "Meta Release"),
    ("sequence_number", "INTEGER", "Sequence Number"),
    ("algorithm_name", "TEXT", "Algorithm Name"),
    ("proposal_title", "TEXT", "Proposal Title"),
    ("proposal_keywords", "TEXT", "Proposal Keywords"),
    ("iq", "REAL", "IQ"),
    ("instrument_keywords", "TEXT", "Instrument Keywords"),
    ("tau", "REAL", "Tau"),
    ("molecule", "TEXT", "Molecule"),
    ("transition", "TEXT", "Transition"),
    ("band", "TEXT", "Band"),
    ("prov_reference", "TEXT", "Prov. Reference"),
    ("prov_version", "TEXT", "Prov. Version"),
    ("prov_project", "TEXT", "Prov. Project"),
    ("prov_producer", "TEXT", "Prov. Producer"),
    ("prov_run_id", "TEXT", "Prov. Run ID"),
    ("prov_last_executed", "TEXT", "Prov. Last Executed"),
    ("prov_inputs", "TEXT", "Prov. Inputs"),
    ("rest_frame_energy", "REAL", "Rest-frame Energy"),
    ("quality", "TEXT", "Quality"),
    ("plane_id", "TEXT", "planeID"),
    ("downloadable", "TEXT", "DOWNLOADABLE"),
    ("publisher_id", "TEXT", "Publisher ID"),
]

SQLITE_VOTABLE_NAMES = [c[0] for c in VOTABLE_COLUMNS]
REAL_COLS = {c[0] for c in VOTABLE_COLUMNS if c[1] == "REAL"}
INT_COLS = {c[0] for c in VOTABLE_COLUMNS if c[1] == "INTEGER"}
PUBLISHER_COL_INDEX = len(VOTABLE_COLUMNS) - 1  # last field


def labeled_observations_ddl() -> str:
    cols = ["cluster_label TEXT NOT NULL"]
    for name, sql_type, _ in VOTABLE_COLUMNS:
        if name == "publisher_id":
            cols.append(f"{name} {sql_type} PRIMARY KEY")
        else:
            cols.append(f"{name} {sql_type}")
    return (
        "CREATE TABLE IF NOT EXISTS labeled_observations (\n  "
        + ",\n  ".join(cols)
        + "\n);"
    )


def create_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        f"""
        {labeled_observations_ddl()}
        CREATE INDEX IF NOT EXISTS idx_lo_cluster_label ON labeled_observations(cluster_label);
        CREATE INDEX IF NOT EXISTS idx_lo_obs_id ON labeled_observations(obs_id);
        CREATE INDEX IF NOT EXISTS idx_lo_instrument ON labeled_observations(instrument);
        CREATE INDEX IF NOT EXISTS idx_lo_proposal_id ON labeled_observations(proposal_id);
        CREATE INDEX IF NOT EXISTS idx_lo_filter ON labeled_observations("filter");

        CREATE TABLE IF NOT EXISTS cluster_menu (
          cluster_label TEXT PRIMARY KEY,
          sample_publisher_id TEXT,
          sample_image_path TEXT NOT NULL DEFAULT '',
          member_count INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS cluster_publisher_ids (
          cluster_label TEXT NOT NULL,
          publisher_id TEXT NOT NULL,
          PRIMARY KEY (cluster_label, publisher_id)
        );
        CREATE INDEX IF NOT EXISTS idx_cpi_publisher ON cluster_publisher_ids(publisher_id);

        CREATE TABLE IF NOT EXISTS sync_state (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS publisher_image_links (
          publisher_id TEXT NOT NULL,
          access_url TEXT NOT NULL,
          semantics TEXT,
          content_type TEXT,
          description TEXT,
          content_length INTEGER,
          PRIMARY KEY (publisher_id, access_url)
        );
        CREATE INDEX IF NOT EXISTS idx_img_links_publisher ON publisher_image_links(publisher_id);

        -- Compatibility shim for existing Node mapPublisherIds
        CREATE TABLE IF NOT EXISTS publisher_cluster (
          publisher_id TEXT PRIMARY KEY,
          cluster_label TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_cluster_label ON publisher_cluster(cluster_label);
        """
    )
    conn.commit()


def load_faiss_map(parquet_path: Path) -> dict[str, str]:
    table = pq.read_table(parquet_path, columns=["publisher_id", "cluster_label"])
    publisher_ids = table.column("publisher_id").to_pylist()
    labels = table.column("cluster_label").to_pylist()
    out: dict[str, str] = {}
    for pid, label in zip(publisher_ids, labels):
        if pid is None or label is None:
            continue
        out[str(pid)] = str(label)
    return out


def _local(tag: str) -> str:
    if "}" in tag:
        return tag.rsplit("}", 1)[-1]
    return tag


def parse_field_labels(votable_path: Path) -> list[str]:
    """Read FIELD name attributes from the VOTable header only (before <DATA>)."""
    # Avoid scanning the full multi-GB file: stop at DATA marker.
    header = bytearray()
    with votable_path.open("rb") as f:
        while True:
            chunk = f.read(1024 * 256)
            if not chunk:
                break
            header.extend(chunk)
            if b"<DATA>" in header or b"<data>" in header.lower():
                break
            if len(header) > 5_000_000:
                break
    text = header.decode("utf-8", errors="replace")
    cut = re.search(r"<DATA\b", text, flags=re.I)
    head = text[: cut.start()] if cut else text
    labels: list[str] = []
    for m in re.finditer(r"<FIELD\b([^>]*)/?>", head, flags=re.I):
        attrs = m.group(1)
        nm = re.search(r'name="([^"]*)"', attrs)
        if not nm:
            continue
        name = nm.group(1).replace("&quot;", "").strip().strip('"')
        labels.append(name)
    return labels


def coerce_value(col: str, raw: str | None) -> Any:
    if raw is None:
        return None
    text = raw.strip()
    if text == "":
        return None
    if col in REAL_COLS:
        try:
            return float(text)
        except ValueError:
            return None
    if col in INT_COLS:
        try:
            return int(float(text))
        except ValueError:
            return None
    return text


def extract_last_td_text_bytes(inner: bytes) -> str | None:
    """Fast path on bytes: Publisher ID is the last TD in each VOTable row."""
    end = inner.rfind(b"</TD>")
    if end < 0:
        return None
    gt = inner.rfind(b">", 0, end)
    if gt < 0:
        return None
    open_td = inner.rfind(b"<TD", 0, gt + 1)
    if open_td < 0:
        return None
    if inner[gt - 1 : gt] == b"/":
        return None
    text = inner[gt + 1 : end].strip()
    if not text:
        return None
    return text.decode("utf-8", errors="replace")


def extract_last_td_text(inner: str) -> str | None:
    """Fast path: Publisher ID is the last TD in each VOTable row."""
    end = inner.rfind("</TD>")
    if end < 0:
        return None
    gt = inner.rfind(">", 0, end)
    if gt < 0:
        return None
    open_td = inner.rfind("<TD", 0, gt + 1)
    if open_td < 0:
        return None
    if inner[gt - 1] == "/":
        return None
    text = inner[gt + 1 : end].strip()
    if not text:
        return None
    return (
        text.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", '"')
        .replace("&apos;", "'")
    )


def extract_td_texts_from_tr_inner(inner: str) -> list[str | None]:
    """Parse TD cells from the inside of a <TR>...</TR> block (fast, no regex)."""
    values: list[str | None] = []
    i = 0
    n = len(inner)
    while i < n:
        start = inner.find("<TD", i)
        if start < 0:
            break
        gt = inner.find(">", start)
        if gt < 0:
            break
        # <TD/> or <TD .../>
        if inner[gt - 1] == "/":
            values.append(None)
            i = gt + 1
            continue
        end = inner.find("</TD>", gt + 1)
        if end < 0:
            break
        text = inner[gt + 1 : end]
        if text:
            text = (
                text.replace("&amp;", "&")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", '"')
                .replace("&apos;", "'")
                .strip()
            )
        values.append(None if not text else text)
        i = end + 5
    return values


def iter_votable_rows(votable_path: Path, chunk_size: int = 16 * 1024 * 1024):
    """Yield raw <TR> inner bytes from a large VOTable (uppercase tags)."""
    open_tag = b"<TR>"
    close_tag = b"</TR>"
    with votable_path.open("rb") as f:
        buf = bytearray()
        while True:
            chunk = f.read(chunk_size)
            if chunk:
                buf.extend(chunk)
            pos = 0
            buflen = len(buf)
            while True:
                start = buf.find(open_tag, pos)
                if start < 0:
                    # Keep unparsed remainder (may contain partial TR)
                    if pos:
                        del buf[:pos]
                    break
                end = buf.find(close_tag, start + len(open_tag))
                if end < 0:
                    if start:
                        del buf[:start]
                    break
                yield bytes(buf[start + len(open_tag) : end])
                pos = end + len(close_tag)
            if not chunk:
                break


def merge(
    faiss_path: Path,
    votable_path: Path,
    db_path: Path,
    *,
    force: bool = False,
    hit_rate_guard: bool = True,
    hit_rate_window: int = 50_000,
    min_hit_rate: float = 0.0001,
    progress_every: int = 25_000,
) -> dict[str, Any]:
    if not faiss_path.is_file():
        raise FileNotFoundError(faiss_path)
    if not votable_path.is_file():
        raise FileNotFoundError(votable_path)

    db_path.parent.mkdir(parents=True, exist_ok=True)
    if db_path.exists() and force:
        db_path.unlink()

    faiss_map = load_faiss_map(faiss_path)
    faiss_ids = set(faiss_map.keys())
    faiss_count = len(faiss_map)
    print(f"[merge] loaded FAISS ids={faiss_count}", flush=True)

    field_labels = parse_field_labels(votable_path)
    print(f"[merge] VOTable fields={len(field_labels)}", flush=True)
    expected_labels = [c[2] for c in VOTABLE_COLUMNS]
    if len(field_labels) < len(expected_labels):
        raise RuntimeError(
            f"VOTable has {len(field_labels)} FIELD(s); expected {len(expected_labels)}"
        )
    # Map by label name in case order differs slightly
    label_to_idx = {lab: i for i, lab in enumerate(field_labels)}
    col_indices: list[int] = []
    for _, _, lab in VOTABLE_COLUMNS:
        if lab not in label_to_idx:
            raise RuntimeError(f"Missing VOTable FIELD: {lab!r}")
        col_indices.append(label_to_idx[lab])

    publisher_field_idx = label_to_idx["Publisher ID"]

    conn = sqlite3.connect(str(db_path))
    create_schema(conn)

    insert_cols = ["cluster_label"] + SQLITE_VOTABLE_NAMES
    placeholders = ",".join("?" for _ in insert_cols)
    cur = conn.cursor()
    insert_obs_sql = (
        f"INSERT OR REPLACE INTO labeled_observations ({','.join(insert_cols)}) "
        f"VALUES ({placeholders})"
    )
    insert_cpi = "INSERT OR REPLACE INTO cluster_publisher_ids (cluster_label, publisher_id) VALUES (?, ?)"

    scanned = 0
    matched = 0
    batch: list[tuple[Any, ...]] = []
    cpi_batch: list[tuple[str, str]] = []
    batch_size = 1000
    flushes = 0
    t0 = time.time()

    def flush() -> None:
        nonlocal batch, cpi_batch, flushes
        if batch:
            cur.executemany(insert_obs_sql, batch)
            batch = []
        if cpi_batch:
            cur.executemany(insert_cpi, cpi_batch)
            cpi_batch = []
        flushes += 1
        if flushes % 5 == 0:
            conn.commit()

    context = iter_votable_rows(votable_path)
    for tr_inner in context:
        scanned += 1
        # Fast reject using last cell (Publisher ID) before full parse
        publisher_id = extract_last_td_text_bytes(tr_inner)
        if not publisher_id:
            continue
        if publisher_id not in faiss_ids:
            if hit_rate_guard and scanned == hit_rate_window and matched == 0:
                flush()
                conn.close()
                raise RuntimeError(
                    f"Hit-rate guard: 0 matches in first {hit_rate_window} VOTable rows "
                    f"(FAISS ids={faiss_count}). Check publisher_id format."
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

        cluster_label = faiss_map[publisher_id]
        values: list[Any] = [cluster_label]
        for sqlite_name, idx in zip(SQLITE_VOTABLE_NAMES, col_indices):
            raw = cells[idx] if idx < len(cells) else None
            values.append(coerce_value(sqlite_name, raw if raw is None else str(raw)))
        values[-1] = publisher_id

        batch.append(tuple(values))
        cpi_batch.append((cluster_label, publisher_id))
        matched += 1

        if len(batch) >= batch_size:
            flush()

        if progress_every and scanned % progress_every == 0:
            elapsed = time.time() - t0
            print(
                f"[merge] scanned={scanned:,} matched={matched:,} "
                f"elapsed={elapsed:.1f}s",
                flush=True,
            )

    flush()

    # Build cluster_menu + publisher_cluster shim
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

    unmatched = faiss_count - matched
    # unmatched FAISS = those not present in labeled_observations
    cur.execute("SELECT COUNT(*) FROM labeled_observations")
    lo_count = cur.fetchone()[0]
    unmatched = faiss_count - lo_count

    now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    state = {
        "hst_sync_complete": "1",
        "merge_source": f"faiss={faiss_path.name};votable={votable_path.name}",
        "merge_timestamp": now,
        "faiss_count": str(faiss_count),
        "votable_scanned": str(scanned),
        "matched_count": str(lo_count),
        "cluster_count": str(len(rows)),
    }
    for k, v in state.items():
        cur.execute(
            "INSERT OR REPLACE INTO sync_state (key, value) VALUES (?, ?)",
            (k, v),
        )
    conn.commit()

    report = {
        "faiss_count": faiss_count,
        "votable_scanned": scanned,
        "matched": lo_count,
        "unmatched_faiss": unmatched,
        "cluster_count": len(rows),
        "cluster_publisher_ids": cur.execute(
            "SELECT COUNT(*) FROM cluster_publisher_ids"
        ).fetchone()[0],
        "db_path": str(db_path),
        "elapsed_sec": round(time.time() - t0, 2),
    }
    conn.close()
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--faiss",
        type=Path,
        default=_ROOT / "data" / "FAISS_Model_Final_Array.parquet",
    )
    parser.add_argument(
        "--votable",
        type=Path,
        default=_ROOT / "data" / "result_m5dfi4y08qob4alm.xml",
    )
    parser.add_argument(
        "--db",
        type=Path,
        default=_ROOT / "data_source" / "hst_cluster.sqlite",
    )
    parser.add_argument("--force", action="store_true", help="Replace existing sqlite")
    parser.add_argument("--no-hit-rate-guard", action="store_true")
    args = parser.parse_args(argv)

    report = merge(
        args.faiss,
        args.votable,
        args.db,
        force=args.force,
        hit_rate_guard=not args.no_hit_rate_guard,
    )
    print("[merge] done", report)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
