"""Side-by-side zoom of the suspect tree across two renders, stacked vertically.
Usage: zoom3.py out.png in1.png in2.png [in3.png]
"""
import os
import sys

from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "crops")
os.makedirs(OUT, exist_ok=True)

dst = sys.argv[1]
srcs = sys.argv[2:]
RECT = (1240, 250, 1500, 700)
Z = 2
tiles = []
for s in srcs:
    im = Image.open(s).convert("RGB")
    c = im.crop(RECT)
    c = c.resize((c.width * Z, c.height * Z), Image.LANCZOS)
    d = ImageDraw.Draw(c)
    d.text((6, 6), os.path.basename(s), fill=(255, 0, 0))
    tiles.append(c)
w = sum(t.width for t in tiles)
h = max(t.height for t in tiles)
sheet = Image.new("RGB", (w, h), (0, 0, 0))
x = 0
for t in tiles:
    sheet.paste(t, (x, 0))
    x += t.width
sheet.save(dst)
print("wrote", dst, sheet.size)