"""Build a tileable detail texture for the ground shader.

The ground is one quad textured with the APK's map art at 8 px/m: one texel per
12.5 cm. From above that is fine. At eye level each texel covers ~23 screen
pixels, which is why the downtown frame reads as a coloured mosaic rather than
as ground - the art is simply not sampled finely enough to survive a
perspective view.

The honest fix is not to invent a photoreal texture (that would no longer be
Hawkins' art). It is to multiply the art's own colour by a high-frequency
tileable grain, so the flat blocks pick up surface variation while keeping the
exact colours the map drew. This generates that grain in three bands, packed in
one RGB image:
  R  fine grain, ~0.4 m  - the tarmac/grass tooth
  G  mid mottling, ~1.6 m - patchy grass, stained road
  B  large blotches, ~6 m - organic unevenness
A single mono channel reused at three scales would band; three independent
fields do not.

Usage: python -I tools/ground_detail.py
"""
import os

import numpy as np
from PIL import Image

ROOT = 'C:/Users/pc/gta-web'
OUT = os.path.join(ROOT, 'godot/assets/world/ground_detail.png')

N = 512
rng = np.random.default_rng(11)


def periodic_noise(period, size=N):
    """Value noise on a `period` x `period` lattice, wrapped, smoothed."""
    lat = rng.random((period, period)).astype(np.float32)
    t = np.arange(size, dtype=np.float32) * (float(period) / size)
    i0 = np.floor(t).astype(np.int32) % period
    i1 = (i0 + 1) % period
    f = t - np.floor(t)
    f = f * f * (3.0 - 2.0 * f)
    a = lat[np.ix_(i0, i0)]
    b = lat[np.ix_(i0, i1)]
    c = lat[np.ix_(i1, i0)]
    d = lat[np.ix_(i1, i1)]
    # f is 1-D along each axis
    fa = f[None, :]
    fb = f[:, None]
    return (a * (1 - fa) * (1 - fb) + b * fa * (1 - fb)
            + c * (1 - fa) * fb + d * fa * fb)


def fbm(periods, gain=0.5):
    acc = np.zeros((N, N), np.float32)
    amp = 1.0
    tot = 0.0
    for p in periods:
        acc += periodic_noise(p) * amp
        tot += amp
        amp *= gain
    return acc / tot


def normalise(a):
    lo, hi = np.percentile(a, 1), np.percentile(a, 99)
    return np.clip((a - lo) / max(hi - lo, 1e-6), 0.0, 1.0)


# R: fine tooth, many octaves, high contrast.
r = normalise(fbm([64, 128, 256], 0.55))
# G: mid mottling.
g = normalise(fbm([8, 16, 32], 0.5))
# B: broad blotches.
b = normalise(fbm([2, 4, 8], 0.5))

rgb = np.stack([r, g, b], axis=2)
Image.fromarray((rgb * 255).astype(np.uint8), 'RGB').save(OUT)
print('wrote', OUT, '%dx%d' % (N, N))
print('means r %.2f g %.2f b %.2f' % (r.mean(), g.mean(), b.mean()))