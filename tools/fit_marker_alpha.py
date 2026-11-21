"""Fit the alpha/colour of the map-screen marker overlay.

The purple discs are not opaque paint: the road, the lane stripe and even an
NPC inside one are visible THROUGH them. So they are an alpha composite

    observed = a * C + (1 - a) * base

and the original ground can be recovered exactly with the inverse, which beats
inpainting (inpainting guesses; this reconstructs).

This fits `a` and `C` by grid search: for a candidate alpha, C is pinned by
matching the mean of the disc to the mean of the surrounding ground, then the
de-blended pixels are scored by how close they land to the map's own palette.
The right pair snaps the de-blended disc onto flat asphalt and sidewalk.

Usage: python -I tools/fit_marker_alpha.py <png> <x0> <y0> <x1> <y1>
"""
import sys

import numpy as np
from PIL import Image

src = sys.argv[1]
x0, y0, x1, y1 = (int(v) for v in sys.argv[2:6])

a = np.asarray(Image.open(src).convert('RGB')).astype(np.float64)
sub = a[y0:y1, x0:x1]
r, g, b = sub[..., 0], sub[..., 1], sub[..., 2]
disc = (r > g + 10) & (b > g + 40) & (b > 80)

# Ground just outside the discs in this same window, to get the local palette.
ring = ~disc
ground = sub[ring]
# the four dominant ground colours
cols, counts = np.unique(ground.reshape(-1, 3), axis=0, return_counts=True)
order = np.argsort(-counts)
palette = cols[order[:6]]
print('ground palette:', [tuple(int(v) for v in c) for c in palette])
print('disc px:', int(disc.sum()))

best = None
for alpha in np.arange(0.30, 0.71, 0.005):
    # C so that mean(disc) = a*C + (1-a)*mean(around); mean(around) is the mean
    # of the ground ring pixels
    mean_obs = sub[disc].mean(axis=0)
    mean_base = ground.mean(axis=0)
    C = (mean_obs - (1 - alpha) * mean_base) / alpha
    base = (sub - alpha * C) / (1 - alpha)
    base = np.clip(base, 0, 255)
    # score: distance of each de-blended disc pixel to its nearest palette entry
    d = np.linalg.norm(base[disc][:, None, :] - palette[None, :, :], axis=2)
    score = float(np.mean(np.min(d, axis=1)))
    if best is None or score < best[0]:
        best = (score, float(alpha), C)

score, alpha, C = best
print(f'best alpha={alpha:.3f}  C=({C[0]:.1f}, {C[1]:.1f}, {C[2]:.1f})  '
      f'mean distance to palette = {score:.2f}')

base = np.clip((sub - alpha * C) / (1 - alpha), 0, 255).astype(np.uint8)
Image.fromarray(base).resize(((x1 - x0) * 4, (y1 - y0) * 4), Image.NEAREST).save(
    'godot/shots/magenta/deblend_preview.png')
print('preview godot/shots/magenta/deblend_preview.png')
