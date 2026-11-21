"""Crop an arbitrary rect of the ground atlas, given in SCENE metres.

The two spaces differ by HALF the world extent, not the whole one:

    world_builder.to_scene_x(tx) = tx - world_w * 0.5      (672 -> 336)
    world_builder.to_scene_z(ty) = ty - world_d * 0.5      (384 -> 192)

so town = scene + half, and atlas_px = town * 8. Three earlier versions of this
tool got that wrong in different ways (one used the full extent for Z, one used
336 for both axes), which is why crops never matched the frames they were meant
to explain. This version states the transform once and derives both axes
from it.

Usage: python -I tools/ground_rect.py <x0> <z0> <x1> <z1> <out.png> [scale]
"""
import os
import sys

from PIL import Image

ROOT = 'C:/Users/pc/gta-web'
SRC = os.path.join(ROOT, 'godot/assets/world/hawkins_world.png')
PPM = 8.0
HALF_X, HALF_Z = 336.0, 192.0

x0, z0, x1, z1 = (float(v) for v in sys.argv[1:5])
out = sys.argv[5]
scale = float(sys.argv[6]) if len(sys.argv) > 6 else 4.0

im = Image.open(SRC).convert('RGB')
px = [int((x0 + HALF_X) * PPM), int((z0 + HALF_Z) * PPM),
      int((x1 + HALF_X) * PPM), int((z1 + HALF_Z) * PPM)]
crop = im.crop((px[0], px[1], px[2], px[3]))
print('scene %.0f,%.0f .. %.0f,%.0f -> atlas px %s  (%d x %d)'
      % (x0, z0, x1, z1, px, crop.width, crop.height))
if scale != 1.0:
    crop = crop.resize((int(crop.width * scale), int(crop.height * scale)),
                       Image.NEAREST)
crop.save(out)
print('wrote', out, crop.size)