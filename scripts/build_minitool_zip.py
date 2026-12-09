#!/usr/bin/env python3
"""Package AXON // DISCRETE into an offline-ready static .zip (index.html at root)."""

from __future__ import annotations

import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_ZIP = ROOT / "axon-discrete-minitool.zip"
INCLUDE_FILES = [
    "index.html",
    "assets/styles.css",
    "assets/app.js",
    "assets/three.min.js",
]


def main() -> int:
    if OUT_ZIP.exists():
        OUT_ZIP.unlink()
    with zipfile.ZipFile(OUT_ZIP, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for rel in INCLUDE_FILES:
            src = ROOT / rel
            if not src.is_file():
                raise FileNotFoundError(f"Missing required asset: {src}")
            zf.write(src, rel)
    print(f"Built {OUT_ZIP} ({OUT_ZIP.stat().st_size:,} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
