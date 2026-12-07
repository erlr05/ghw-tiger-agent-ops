"""Trim the empty background band under the dashboard page.

Chrome paints the whole canvas with the body background (including its radial
gradients), so "pixels differ from the bottom colour" is not a safe test.
Instead: the last row that still contains text/UI pixels (luminance > 55).
"""
import sys
from PIL import Image

path = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else path
pad = int(sys.argv[3]) if len(sys.argv) > 3 else 48  # device pixels

im = Image.open(path).convert("RGB")
w, h = im.size
px = im.load()
last = 0
for y in range(h - 1, -1, -1):
    if max(max(px[x, y]) for x in range(0, w, 3)) > 55:
        last = y
        break
bottom = min(h, last + pad)
im.crop((0, 0, w, bottom)).save(out, optimize=True)
print(f"{w}x{h} -> {w}x{bottom}")
