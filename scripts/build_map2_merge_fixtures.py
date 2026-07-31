#!/usr/bin/env python3
"""Build mini map2 parquet + VOTable fixtures for v2 merge tests."""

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

OUT = Path(__file__).resolve().parent / "testdata_v2"

# (publisher_id, cluster_label int, drz_id)
IDS = [
    ("ivo://cadc.nrc.ca/mirror/HST?map2_a/PRODUCT", 0, "map2_a_drz"),
    ("ivo://cadc.nrc.ca/mirror/HST?map2_b/PRODUCT", 0, "map2_b_drz"),
    ("ivo://cadc.nrc.ca/mirror/HST?map2_c/PRODUCT", 1, "map2_c_drz"),
    ("ivo://cadc.nrc.ca/mirror/HST?map2_d/PRODUCT", 26, "map2_d_drz"),
]


def write_map2() -> Path:
    table = pa.table(
        {
            "publisher_id": [x[0] for x in IDS],
            "cluster_label": [x[1] for x in IDS],
            "drz_id": [x[2] for x in IDS],
            "cluster_canvas_path": [
                f"/arc/fake/cluster_canvases/cluster_{x[1]:03d}.png" for x in IDS
            ],
        }
    )
    path = OUT / "map2_mini.parquet"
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

    rows_data.append(make_row(IDS[0][0], "map2_a"))
    rows_data.append(make_row(IDS[1][0], "map2_b"))
    rows_data.append(make_row(IDS[2][0], "map2_c"))
    rows_data.append(make_row(IDS[3][0], "map2_d"))
    # duplicate upsert
    rows_data.append(make_row(IDS[0][0], "map2_a", extra="science"))
    # non-map2
    rows_data.append(make_row("ivo://cadc.nrc.ca/mirror/HST?other/PRODUCT", "other"))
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
    map2 = write_map2()
    vot = write_votable()
    print("wrote", map2)
    print("wrote", vot)


if __name__ == "__main__":
    main()
