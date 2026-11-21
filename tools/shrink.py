"""Downscale the crop for viewing."""
import sys

from PIL import Image

src = sys.argv[1]
dst = sys.argv[2]
im = Image.open(src)
im.resize((1600, 1600), Image.LANCZOS).save(dst)
print('ok', im.size, '->', dst)