#!/usr/bin/env python3
"""Generate -480w/-800w WebP copies of large approved images and src/lib/image-variants.json.
Run after adding big images to public/demo-assets or public/uploads. Originals are never changed."""
import glob, json, os
from PIL import Image

man = {}
for f in sorted(glob.glob("public/demo-assets/*.webp") + glob.glob("public/uploads/**/*.webp", recursive=True)):
    if os.path.basename(f)[:-5].rsplit("-", 1)[-1].endswith("w") and os.path.basename(f)[:-5].rsplit("-", 1)[-1][:-1].isdigit():
        continue  # already a variant
    im = Image.open(f)
    w, h = im.size
    ws = [x for x in (480, 800) if x < w - 100]
    for x in ws:
        im.resize((x, round(h * x / w)), Image.LANCZOS).save(f[:-5] + f"-{x}w.webp", "WEBP", quality=68, method=6)
    if ws:
        man["/" + f[len("public/"):]] = {"w": w, "v": ws}
json.dump(man, open("src/lib/image-variants.json", "w"), indent=1)
print(len(man), "images with variants")
