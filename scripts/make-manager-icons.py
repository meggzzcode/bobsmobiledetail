#!/usr/bin/env python3
"""Derive the Business Manager PWA icons from the APPROVED logo. Faithful scaling only; no redrawing.

Run ONLY after the owner has approved the logo (its path is listed in src/content/media.json
approvedUploads). Refuses to run otherwise:

    python3 scripts/make-manager-icons.py

Writes public/manager/icons/{icon-192,icon-512,maskable-512,apple-touch-icon}.png on #0B0F14.
The source logo is low resolution (about 391x200), so large icons are upscaled with LANCZOS and
will look soft; replace the source with a larger original and re-run.
"""
import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
LOGO = "/uploads/bobs-mobile-detail-logo.webp"
BG = (0x0B, 0x0F, 0x14)
OUT = ROOT / "public/manager/icons"

# (file, canvas px, fraction of canvas the logo may fill). Maskable keeps the logo inside the
# central 80% safe zone (circle of radius 40%), so use a smaller fill.
SPECS = [
    ("icon-192.png", 192, 0.84),
    ("icon-512.png", 512, 0.84),
    ("maskable-512.png", 512, 0.62),
    ("apple-touch-icon.png", 180, 0.84),
]


def main() -> int:
    media = json.loads((ROOT / "src/content/media.json").read_text())
    if LOGO not in media.get("approvedUploads", []):
        print(f"Refusing: {LOGO} is not in media.json approvedUploads.", file=sys.stderr)
        return 1
    logo = Image.open(ROOT / "public" / LOGO.lstrip("/")).convert("RGBA")
    OUT.mkdir(parents=True, exist_ok=True)
    for name, size, fill in SPECS:
        box = int(size * fill)
        scale = min(box / logo.width, box / logo.height)
        w, h = max(1, round(logo.width * scale)), max(1, round(logo.height * scale))
        resized = logo.resize((w, h), Image.LANCZOS)
        canvas = Image.new("RGB", (size, size), BG)
        canvas.paste(resized, ((size - w) // 2, (size - h) // 2), resized)
        canvas.save(OUT / name, "PNG", optimize=True)
        print(f"wrote {name} {size}x{size} (logo {w}x{h})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
