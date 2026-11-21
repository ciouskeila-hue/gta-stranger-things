"""Crop a region of a PNG and scale it, for judging small details.

Usage: python -I crop.py <in.png> <out.png> x0 y0 x1 y1 [scale]
"""
import sys

from PIL import Image


def main():
    src, dst = sys.argv[1], sys.argv[2]
    x0, y0, x1, y1 = (int(v) for v in sys.argv[3:7])
    scale = float(sys.argv[7]) if len(sys.argv) > 7 else 3.0
    im = Image.open(src).convert("RGB")
    c = im.crop((x0, y0, x1, y1))
    w = max(1, int(c.width * scale))
    h = max(1, int(c.height * scale))
    c.resize((w, h), Image.LANCZOS).save(dst)
    print("crop", c.size, "->", (w, h))


main()