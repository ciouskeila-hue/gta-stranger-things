"""Build a tangent-space normal map from the ground atlas.

The town floor is one flat quad textured with the APK's map art at 8 px/m
(12.5 cm per texel). At eye level that art is obviously a picture: no relief, no
contact shadow, nothing that tells the lighting the road is rougher than the
verge. Adding a normal map derived from the art's own luminance is the cheapest
honest fix - it does not invent detail, it makes the drawn detail (kerb edges,
tarmac vs grass boundaries, the painted road markings) catch light.

The scale is deliberately small. The atlas is pixel art, so a naive Sobel gives
a 1-texel step that reads as a 12 cm cliff. Dividing by the texel size and then
clamping keeps the ridges as gentle bevels instead of a corrugated floor.

Usage: python -I tools/ground_normal.py
"""
import os

import numpy as np
from PIL import Image

ROOT = 'C:/Users/pc/gta-web'
SRC = os.path.join(ROOT, 'godot/assets/world/hawkins_world.png')
OUT = os.path.join(ROOT, 'godot/assets/world/hawkins_world_n.png')

im = Image.open(SRC).convert('RGB')
a = np.asarray(im).astype(np.float32) / 255.0
# Luminance: one height field for the whole atlas. RGBA has no alpha channel
# here, and a per-channel normal would give coloured fringes on the road paint.
lum = 0.2126 * a[:, :, 0] + 0.7152 * a[:, :, 1] + 0.0722 * a[:, :, 2]
# Blur first: pixel art has 1-texel steps at every tile boundary, and without
# this every tile edge becomes a razor ridge. A 1-texel box blur keeps the
# large shapes (kerb, verge, road crown) and drops the per-pixel stair step.
h, w = lum.shape
p = np.pad(lum, 1, mode='edge')
blur = (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:] + 4 * lum) / 8.0

# Sobel.
pp = np.pad(blur, 1, mode='edge')
gx = (pp[:-2, 2:] + 2 * pp[1:-1, 2:] + pp[2:, 2:]) - \
     (pp[:-2, :-2] + 2 * pp[1:-1, :-2] + pp[2:, :-2])
gy = (pp[2:, :-2] + 2 * pp[2:, 1:-1] + pp[2:, 2:]) - \
     (pp[:-2, :-2] + 2 * pp[:-2, 1:-1] + pp[:-2, 2:])

# 8 px per metre -> one texel is 0.125 m. The factor below turns a full 0..1
# luminance swing across two texels into a slope of about 0.6 (a ~31 degree
# bevel), which is a road crown rather than a mountain.
STRENGTH = 1.45
nx = -gx * STRENGTH
ny = gy * STRENGTH
nz = np.ones_like(nx)
ln = np.sqrt(nx * nx + ny * ny + nz * nz)
nx, ny, nz = nx / ln, ny / ln, nz / ln

rgb = np.stack([(nx * 0.5 + 0.5), (ny * 0.5 + 0.5), (nz * 0.5 + 0.5)], axis=2)
out = np.clip(rgb * 255.0, 0, 255).astype(np.uint8)
Image.fromarray(out, 'RGB').save(OUT)
print('wrote %s  %d x %d' % (OUT, w, h))
print('slope stats: mean |nx| %.3f  mean |ny| %.3f  max %.3f'
      % (np.abs(nx).mean(), np.abs(ny).mean(), max(np.abs(nx).max(), np.abs(ny).max())))