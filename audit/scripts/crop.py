"""Crop and upscale a region of a render so small defects can be judged.

Usage: python -I crop.py <src.png> <out.png> <x0> <y0> <x1> <y1> [scale]
"""
import sys
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
x0, y0, x1, y1 = (int(v) for v in sys.argv[3:7])
scale = float(sys.argv[7]) if len(sys.argv) > 7 else 2.0
im = Image.open(src).convert('RGB')
w, h = im.size
x0, x1 = max(0, min(w, x0)), max(0, min(w, x1))
y0, y1 = max(0, min(h, y0)), max(0, min(h, y1))
c = im.crop((x0, y0, x1, y1))
c = c.resize((int(c.width * scale), int(c.height * scale)), Image.LANCZOS)
c.save(out)
print('wrote', out, c.size)