"""Micro-surface grain for the town floor, four materials in one texture.

The floor is one quad wearing the APK's map art at 8 px/m. That art is a MAP
drawing: a road is a flat block of one grey, a verge is a flat block of one
green. Magnified to eye level one texel spans 12.5 cm, so the asphalt has no
aggregate, the pavement has no slab joints and the grass has no blades - every
surface reads as painted card, which is the single largest reason the frames do
not look like a real place at street height.

This generates the missing high-frequency detail, packed into one RGBA image so
the shader needs a single sampler:

    R  asphalt   aggregate speckle + tar streaks, ~1.5 m tile
    G  concrete  slab joints every ~1.2 m + fine tooth, ~4.8 m tile (4 slabs)
    B  grass     blade clumps, ~2 m tile
    A  dirt      gravel and ruts, ~2 m tile

Each channel is a HEIGHT field in 0..1, not a colour: the shader multiplies it
into the art's own albedo, so the map's colours and its painted markings survive
intact and only the surface tooth is new. Normals are derived in the shader from
these fields, so no normal maps are needed and the bump follows whatever repeat
scale the shader picks.

Everything is periodic: the tiles are generated on a wrapped lattice, so a
repeat never shows a seam.

Usage: python -I tools/ground_micro.py
"""
import os

import numpy as np
from PIL import Image

ROOT = 'C:/Users/pc/gta-web'
OUT = os.path.join(ROOT, 'godot/assets/world/ground_micro.png')

N = 1024
rng = np.random.default_rng(2026)


def value_noise(period, size=N, rng=None):
    """Periodic value noise: a random lattice of `period` x `period`, smoothly
    interpolated and wrapped, so the result tiles exactly."""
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
    fa = f[None, :]
    fb = f[:, None]
    return (a * (1 - fa) * (1 - fb) + b * fa * (1 - fb)
            + c * (1 - fa) * fb + d * fa * fb)


def fbm(periods, gain=0.5, rng=None):
    acc = np.zeros((N, N), np.float32)
    amp, tot = 1.0, 0.0
    for p in periods:
        acc += value_noise(p, rng=rng) * amp
        tot += amp
        amp *= gain
    return acc / tot


def norm01(a, lo=1.0, hi=99.0):
    p0, p1 = np.percentile(a, lo), np.percentile(a, hi)
    return np.clip((a - p0) / max(p1 - p0, 1e-6), 0.0, 1.0)


def tile_frac(uv, cells):
    """Wrapped fractional position inside a cell grid - for slab joints."""
    t = (uv * cells) % 1.0
    return np.minimum(t, 1.0 - t)


# --- asphalt: dense aggregate on a slightly uneven bed ----------------------
# The bed is coarse noise so the tarmac is not perfectly level; the aggregate is
# an independent high-frequency lattice, which is what actual chippings look
# like. Only a fraction of the surface is stone, hence the threshold-ish curve.
as_bed = fbm([4, 8, 16], 0.55, rng)
as_stone = value_noise(256, rng=rng)
as_stone = np.clip((as_stone - 0.58) * 3.2, 0.0, 1.0)
as_streak = fbm([2, 4, 64], 0.5, rng)
asphalt = norm01(0.55 * as_bed + 0.45 * as_stone) * 0.75 + 0.15 * as_streak
asphalt = norm01(asphalt, 0.5, 99.5)

# --- concrete: 4x4 slabs with joints and a fine tooth ----------------------
cx = np.arange(N, dtype=np.float32) / N
px, py = np.meshgrid(cx, cx)
joint_x = tile_frac(px, 4.0)
joint_y = tile_frac(py, 4.0)
joint = np.minimum(joint_x, joint_y)
as_slab = 1.0 - np.clip((0.012 - joint) / 0.012, 0.0, 1.0)   # 1 on the joint
con_tooth = value_noise(512, rng=rng) * 0.6 + value_noise(64, rng=rng) * 0.4
concrete = norm01(con_tooth, 1, 99) * 0.75 + 0.25
concrete = concrete * (1.0 - 0.55 * as_slab)

# --- grass: clumps, not smooth noise --------------------------------------
g_clump = fbm([64, 128, 32], 0.5, rng)
g_blade = value_noise(512, rng=rng)
g_blade = np.clip((g_blade - 0.45) * 2.2, 0.0, 1.0)
grass = norm01(0.55 * g_clump + 0.45 * g_blade)

# --- dirt: gravel over ruts ------------------------------------------------
d_gravel = value_noise(384, rng=rng)
d_gravel = np.clip((d_gravel - 0.62) * 3.0, 0.0, 1.0)
d_rut = fbm([8, 16, 4], 0.5, rng)
dirt = norm01(0.5 * d_gravel + 0.5 * d_rut)

rgba = np.stack([asphalt, concrete, grass, dirt], axis=2)
Image.fromarray((rgba * 255.0 + 0.5).astype(np.uint8), 'RGBA').save(OUT)
print('wrote %s  %d x %d' % (OUT, N, N))
for name, ch in (('asphalt', asphalt), ('concrete', concrete),
                 ('grass', grass), ('dirt', dirt)):
    print('  %-9s mean %.3f  p05 %.3f  p95 %.3f  std %.3f'
          % (name, ch.mean(), np.percentile(ch, 5), np.percentile(ch, 95), ch.std()))

# Seam check: the tile must wrap. Compare the first and last column / row.
for name, ch in (('asphalt', asphalt), ('concrete', concrete),
                 ('grass', grass), ('dirt', dirt)):
    col = float(np.abs(ch[:, 0] - ch[:, -1]).mean())
    row = float(np.abs(ch[0, :] - ch[-1, :]).mean())
    print('  %-9s wrap error  col %.4f  row %.4f' % (name, col, row))