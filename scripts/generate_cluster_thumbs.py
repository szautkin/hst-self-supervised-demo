#!/usr/bin/env python3
"""Generate 160px JPEG thumbs for cluster_samples into cluster_samples/thumbs/."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    print("Pillow required: pip install Pillow --target .python_deps", file=sys.stderr)
    raise SystemExit(1)

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SRC = ROOT / "data_source" / "cluster_samples"
DEFAULT_OUT = DEFAULT_SRC / "thumbs"
SIZE = 160


def make_thumb(src: Path, dest: Path, size: int = SIZE) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src) as im:
        im = im.convert("RGB") if im.mode not in ("RGB", "L") else im
        if im.mode == "L":
            im = im.convert("RGB")
        im.thumbnail((size, size), Image.Resampling.LANCZOS)
        im.save(dest, format="JPEG", quality=80, optimize=True)

def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", type=Path, default=DEFAULT_SRC)
    parser.add_argument("--out", type=Path, default=None, help="Default: <src>/thumbs")
    parser.add_argument("--size", type=int, default=SIZE)
    args = parser.parse_args()
    out_dir = args.out if args.out is not None else args.src / "thumbs"

    if not args.src.is_dir():
        print(f"missing source dir: {args.src}", file=sys.stderr)
        return 1

    files = (
        sorted(args.src.glob("*.jpg"))
        + sorted(args.src.glob("*.jpeg"))
        + sorted(args.src.glob("*.png"))
        + sorted(args.src.glob("*.webp"))
    )
    files = [f for f in files if f.parent == args.src]
    if not files:
        print(f"no image files in {args.src}", file=sys.stderr)
        return 1

    ok = 0
    failed = 0
    for src in files:
        dest = out_dir / f"{src.stem}.jpg"
        try:
            if src.stat().st_size < 32:
                raise ValueError("image too small / corrupt")
            make_thumb(src, dest, args.size)
            ok += 1
        except Exception as exc:  # noqa: BLE001
            failed += 1
            print(f"skip {src.name}: {exc}", file=sys.stderr)

    print(f"thumbs written={ok} failed={failed} out={out_dir}")
    return 0 if ok > 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
