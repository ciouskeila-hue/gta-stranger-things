"""Crop and enlarge a region of a screenshot, for looking at one artefact.

Usage: python -I tools/crop_frame.py <png> <x> <y> <w> <h> <out.png> [scale]
"""
import sys

from PIL import Image

src, x, y, w, h, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(
    sys.argv[4]), int(sys.argv[5]), sys.argv[6]
scale = float(sys.argv[7]) if len(sys.argv) > 7 else 3.0
im = Image.open(src).convert('RGB')
crop = im.crop((x, y, x + w, y + h))
crop = crop.resize((int(crop.width * scale), int(crop.height * scale)), Image.LANCZOS)
crop.save(out)
print('wrote %s  %dx%d' % (out, crop.width, crop.height))