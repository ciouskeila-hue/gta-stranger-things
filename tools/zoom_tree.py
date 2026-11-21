"""High-zoom crop of the tree that renders as a box, from any frame."""
import os
import sys

from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else \
    r"C:\Users\pc\gta-web\godot\shots\trees\cut_004.png"
RECT = (1040, 250, 1600, 830)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "crops")
os.makedirs(OUT, exist_ok=True)

im = Image.open(SRC).convert("RGB")
c = im.crop(RECT)
c = c.resize((c.width * 2, c.height * 2), Image.LANCZOS)
dst = os.path.join(OUT, os.path.basename(SRC).replace(".png", "_zoom.png"))
c.save(dst)
print("wrote", dst, c.size)