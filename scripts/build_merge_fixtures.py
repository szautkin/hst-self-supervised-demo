#!/usr/bin/env python3
"""Build mini FAISS parquet + VOTable fixtures for merge tests."""

from __future__ import annotations

import sys
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[1]
_DEPS = _ROOT / ".python_deps"
if _DEPS.is_dir():
    sys.path.insert(0, str(_DEPS))

import pyarrow as pa
import pyarrow.parquet as pq

from merge_faiss_votable_to_sqlite import VOTABLE_COLUMNS

OUT = Path(__file__).resolve().parent / "testdata"

IDS = [
    ("ivo://cadc.nrc.ca/mirror/HST?fixture_a/PRODUCT", "26"),
    ("ivo://cadc.nrc.ca/mirror/HST?fixture_b/PRODUCT", "26"),
    ("ivo://cadc.nrc.ca/mirror/HST?fixture_c/PRODUCT", "61"),
    ("ivo://cadc.nrc.ca/mirror/HST?fixture_d/PRODUCT", "3"),
]


def write_faiss() -> Path:
    table = pa.table(
        {
            "publisher_id": [x[0] for x in IDS],
            "cluster_label": [int(x[1]) for x in IDS],
            "map_id": ["m"] * len(IDS),
            "drz_id": ["d"] * len(IDS),
            "png_path": [""] * len(IDS),
            "row_index": list(range(len(IDS))),
            "fingerprint_dim": [8] * len(IDS),
        }
    )
    path = OUT / "faiss_mini.parquet"
    pq.write_table(table, path)
    return path


def _field_xml(label: str) -> str:
    return f'      <FIELD name="&quot;{label}&quot;" datatype="char" arraysize="*"/>\n'


def _row(cells: list[str | None]) -> str:
    parts = []
    for c in cells:
        if c is None or c == "":
            parts.append("<TD/>")
        else:
            parts.append(f"<TD>{c}</TD>")
    return "        <TR>" + "".join(parts) + "</TR>\n"


def write_votable() -> Path:
    labels = [c[2] for c in VOTABLE_COLUMNS]
    # Matching rows + non-match + empty publisher
    rows_data: list[list[str | None]] = []

    def make_row(publisher: str | None, obs: str, extra: str = "") -> list[str | None]:
        cells: list[str | None] = [None] * len(labels)
        idx = {lab: i for i, lab in enumerate(labels)}
        cells[idx["Preview"]] = f"caom:HST/{obs}"
        cells[idx["Collection"]] = "HST"
        cells[idx["Obs. ID"]] = obs
        cells[idx["Product ID"]] = f"{obs}-PRODUCT"
        cells[idx["RA (J2000.0)"]] = "10.5"
        cells[idx["Dec. (J2000.0)"]] = "-20.1"
        cells[idx["Target Name"]] = f"TGT-{obs}"
        cells[idx["Instrument"]] = "ACS/WFC"
        cells[idx["Filter"]] = "F814W"
        cells[idx["Cal. Lev."]] = "3"
        cells[idx["Proposal ID"]] = "10000"
        cells[idx["Publisher ID"]] = publisher
        if extra:
            cells[idx["Intent"]] = extra
        return cells

    rows_data.append(make_row(IDS[0][0], "fixture_a"))
    rows_data.append(make_row(IDS[1][0], "fixture_b"))
    rows_data.append(make_row(IDS[2][0], "fixture_c"))
    rows_data.append(make_row(IDS[3][0], "fixture_d"))
    # duplicate of first (upsert)
    rows_data.append(make_row(IDS[0][0], "fixture_a", extra="science"))
    # non-FAISS
    rows_data.append(make_row("ivo://cadc.nrc.ca/mirror/HST?other/PRODUCT", "other"))
    # empty publisher
    rows_data.append(make_row(None, "empty_pub"))

    fields = "".join(_field_xml(lab) for lab in labels)
    body = "".join(_row(r) for r in rows_data)
    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<VOTABLE xmlns="http://www.ivoa.net/xml/VOTable/v1.3" version="1.4">
  <RESOURCE type="results">
    <INFO name="QUERY_STATUS" value="OK"/>
    <TABLE>
{fields}      <DATA>
        <TABLEDATA>
{body}        </TABLEDATA>
      </DATA>
    </TABLE>
  </RESOURCE>
</VOTABLE>
"""
    path = OUT / "votable_mini.xml"
    path.write_text(xml, encoding="utf-8")
    return path


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    faiss = write_faiss()
    vot = write_votable()
    print("wrote", faiss)
    print("wrote", vot)


if __name__ == "__main__":
    main()
