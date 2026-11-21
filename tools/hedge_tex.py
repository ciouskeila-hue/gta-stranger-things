"""Tileable leaf-cluster texture for the 3D hedge rows.

The map art draws hedges as flat green glyphs. Those are being replaced by real
geometry (data/hedges.json), and geometry needs a surface: a flat green box is
just the same problem in 3D. This builds a small tileable leaf-cluster albedo
plus a normal map derived from it, so a hedge row reads as foliage at 1 m and
as a green mass at 20 m.

Two outputs:
  hedge_tex.png        RGB albedo, leaf clumps in three greens with darker
                       gaps between them, tileable.
  hedge_tex_n.png      normal map from the same height field.

The clumps are drawn as soft ellipses on a wrapped lattice so the tile has no
seam and no obvious repeat.

Usage: python -I tools/hedge_tex.py
"""
import os

import numpy as np
from PIL import Image

ROOT = 'C:/Users/pc/gta-web'
OUT = os.path.join(ROOT, 'godot/assets/world/hedge_tex.png')
OUT_N = os.path.join(ROOT, 'godot/assets/world/hedge_tex_n.png')

N = 512
rng = np.random.default_rng(42)

# Height field: many soft bumps at two scales, accumulated with wrap.
h = np.zeros((N, N), np.float32)
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)

for count, radius, amp in ((260, 15.0, 1.0), (700, 7.0, 0.55)):
    for _ in range(count):
        cy = rng.random() * N
        cx = rng.random() * N
        r = radius * (0.6 + rng.random() * 0.8)
        # Wrapped distance so a clump straddling the edge exists on both sides.
        dy = np.abs(yy - cy)
        dx = np.abs(xx - cx)
        dy = np.minimum(dy, N - dy)
        dx = np.minimum(dx, N - dx)
        d2 = (dx * dx + dy * dy) / (r * r)
        h += amp * np.exp(-d2 * 1.6)

h = (h - h.min()) / max(h.max() - h.min(), 1e-6)
# Summing hundreds of Gaussian bumps leaves a heavily skewed field: median 0.15,
# 95th percentile 0.45. Keyed straight to colour that means 60% of the hedge sits
# in the darkest band and the row renders black with a few bright speckles -
# which is exactly what the first two renders showed. A 0.55 gamma lifts the
# mass of the distribution into the mid greens while leaving the clump tops as
# the brightest points, which is the shape a leaf cluster actually has.
h = np.power(h, 0.55)

# Albedo: three greens keyed to the height, with a dark gap at the low end.
# Measured in the render, not guessed: the first version used 0.055/0.105/0.190
# and the hedge rows came out at luminance 0.03 - black cut-outs against a 0.45
# road. Hawkins' art is a bright, sunny palette, so a hedge has to be a light
# green. These values put the mean albedo around (0.10..0.20) green, which under
# ACES at exposure 0.82 lands near the road rather than under it.
#
# Measured twice, and the second measurement is the one that matters: these are
# sRGB values, so 0.233 green is 0.045 in linear light, and the road - which is
# sRGB 86 - is 0.096 linear. A hedge whose *brightest* clumps are darker than
# the road's darkest grey has no chance. The values below put the average leaf
# at sRGB ~0.5 green, still clearly a dark green hedge, but in the same light
# range as everything else in the frame.
dark = np.array([0.200, 0.360, 0.150], np.float32)
mid = np.array([0.300, 0.520, 0.205], np.float32)
lite = np.array([0.450, 0.700, 0.290], np.float32)

t = h[..., None]
ab = np.where(t < 0.45,
              dark + (mid - dark) * (t / 0.45),
              mid + (lite - mid) * np.clip((t - 0.45) / 0.55, 0.0, 1.0))
# Per-texel variation: small. The first pass used +-13%, which at 1.6 m per tile
# turned every leaf clump into a hard bright speck against a black gap - the
# hedge read as camouflage print. Real foliage varies by a few percent between
# neighbouring leaves; the SHAPE does the work, not the value.
ab *= (0.94 + 0.12 * rng.random((N, N, 1))).astype(np.float32)
# Leaf highlights on the highest clumps only, and gently: a strong pale rim made
# the top face brighter than the sunlit road and the row looked lacquered.
rim = np.clip((h - 0.80) / 0.20, 0.0, 1.0)[..., None]
ab = ab * (1.0 - rim * 0.35) + np.array([0.50, 0.72, 0.32], np.float32) * rim * 0.35
ab = np.clip(ab, 0.0, 1.0)

# Normal from the height, in the same convention as tools/ground_normal.py.
#
# The slope scale has to be in METRES, and the first version was not: one texel
# of this 512-px tile covers 1.6/512 = 3.1 mm, and the height field spans the
# whole 0..1 range over that same 1.6 m, so a nominal leaf bump of 8 cm becomes
# a 3.9 radian slope. Rendered, that turned half the leaf texels black - the
# hedge read as camouflage print rather than foliage. Scaling by the physical
# texel size and a 0.035 m leaf amplitude gives slopes of order 0.5, which is a
# leaf cluster seen in the open, not a cliff.
p = np.pad(h, 1, mode='wrap')
TEXEL_M = 1.6 / float(N)
LEAF_AMP_M = 0.035
gx = (p[1:-1, 2:] - p[1:-1, :-2]) * 0.5 * LEAF_AMP_M / TEXEL_M
gy = (p[2:, 1:-1] - p[:-2, 1:-1]) * 0.5 * LEAF_AMP_M / TEXEL_M
nz = np.ones_like(gx)
ln = np.sqrt(gx * gx + gy * gy + nz * nz)
nrm = np.stack([(-gx / ln) * 0.5 + 0.5, (gy / ln) * 0.5 + 0.5,
                (nz / ln) * 0.5 + 0.5], axis=2)

Image.fromarray((ab * 255.0 + 0.5).astype(np.uint8), 'RGB').save(OUT)
Image.fromarray((np.clip(nrm, 0, 1) * 255.0 + 0.5).astype(np.uint8), 'RGB').save(OUT_N)
print('wrote %s and %s  %dx%d' % (OUT, OUT_N, N, N))
print('albedo mean %s  height p05 %.2f p50 %.2f p95 %.2f'
      % (np.round(ab.reshape(-1, 3).mean(axis=0), 3), np.percentile(h, 5),
         np.percentile(h, 50), np.percentile(h, 95)))
print('wrap check: height col %.3f row %.3f'
      % (float(np.abs(h[:, 0] - h[:, -1]).mean()), float(np.abs(h[0, :] - h[-1, :]).mean())))