"""Crop the region of the ground atlas that the opening shot is standing on, so
the bright squares in the render can be traced back to the source pixels.

The render at the spawn street shows a field of bright lime and ochre blocks on
the ground. This crops the atlas over the same world rect (around x=-104, z=-108
to +40 m) at 4x so the same blocks can be seen in the texture itself.

Usage: python -I tools/ground_crop.py <outdir>
"""
import os
import sys

from PIL import Image

ROOT = 'C:/Users/pc/gta-web'
SRC = os.path.join(ROOT, 'godot/assets/world/hawkins_world.png')
ATLAS_PX = 8.0
WORLD = 672.0

out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'tools/out')
os.makedirs(out, exist_ok=True)

im = Image.open(SRC).convert('RGB')


def to_px(wx, wz):
    return (int((wx + WORLD / 2) * ATLAS_PX), int((wz + WORLD / 2) * ATLAS_PX))


x0, y0 = to_px(-160.0, -160.0)
x1, y1 = to_px(40.0, 40.0)
crop = im.crop((x0, y0, x1, y1))
print('world rect 200x200 m -> atlas px %d,%d .. %d,%d  (%d x %d)'
      % (x0, y0, x1, y1, crop.width, crop.height))
crop = crop.resize((crop.width * 4, crop.height * 4), Image.NEAREST)
p = os.path.join(out, 'ground_crop_spawn.png')
crop.save(p)
print('wrote', p, crop.size)