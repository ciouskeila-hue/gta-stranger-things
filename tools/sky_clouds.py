"""Generate the cloud layer Godot's procedural sky samples as `sky_cover`.

Godot's ProceduralSkyMaterial has a sky_cover slot but ships no cloud texture,
so the sky in every screenshot was a clean two-stop gradient - the single
biggest "this is a prototype" tell in an otherwise lit frame. This builds a
tileable fbm cloud sheet.

WHY IT WAS REGENERATED (second pass)
------------------------------------
The first version put the coverage in alpha and flat white in RGB, which is
what the shader wants mechanically but not what a sky looks like. Measured in
the render: 47% of the dome was cloud, all of it the same value, so every frame
had a flat grey lid over it - p50 0.51, p90 0.64, and a nearly constant tone
across the whole upper half. Real broken cumulus is 25-35% coverage, and its
flat white tops sit well ABOVE the blue sky in value while the undersides sit
below it. That vertical shading is what reads as cloud rather than fog.

So this pass:
  * lowers coverage to ~30% so the blue gradient is visible between clouds,
  * bakes a light direction into the RGB: mass facing the sun is near-white,
    the opposite side falls to a cool grey,
  * thins the very bottom the same way as before, so the horizon does not get
    a floating shelf.

Tileability matters: the sky sphere samples this wrapped around the horizon, so
a seam would show up as a straight cut. The lattice is built at wrapping
integer grid coordinates, which makes every octave periodic by construction.

Usage: python -I tools/sky_clouds.py
"""
import os

import numpy as np
from PIL import Image

ROOT = 'C:/Users/pc/gta-web'
OUT = os.path.join(ROOT, 'godot/assets/world/sky_clouds.png')

W, H = 1024, 512
rng = np.random.default_rng(7)


def _octave(period):
    """One periodic value-noise octave on a WxH lattice of `period` cells."""
    lat = rng.random((period, period)).astype(np.float32)
    # Bilinear sample at W x H, with the lattice wrapped by index modulo period.
    xs = np.linspace(0.0, period, W, endpoint=False, dtype=np.float32)
    ys = np.linspace(0.0, period, H, endpoint=False, dtype=np.float32)
    x0 = np.floor(xs).astype(np.int32)
    y0 = np.floor(ys).astype(np.int32)
    fx = (xs - x0)[None, :]
    fy = (ys - y0)[:, None]
    # Smoothstep, so the octaves do not show their lattice.
    fx = fx * fx * (3.0 - 2.0 * fx)
    fy = fy * fy * (3.0 - 2.0 * fy)
    x1 = (x0 + 1) % period
    y1 = (y0 + 1) % period
    x0 = x0 % period
    y0 = y0 % period
    a = lat[np.ix_(y0, x0)]
    b = lat[np.ix_(y0, x1)]
    c = lat[np.ix_(y1, x0)]
    d = lat[np.ix_(y1, x1)]
    return (a * (1 - fx) * (1 - fy) + b * fx * (1 - fy)
            + c * (1 - fx) * fy + d * fx * fy)


n = np.zeros((H, W), np.float32)
amp = 1.0
tot = 0.0
# Seven octaves: a handful of huge masses for the shape, the small ones for
# feathered edges. Fewer than seven gives a paint smear.
for period in (3, 6, 12, 24, 48, 96, 192):
    n += _octave(period) * amp
    tot += amp
    amp *= 0.62
n /= tot

# Stretch the histogram so the result covers the range the sky shader wants.
n = (n - n.min()) / (n.max() - n.min())
# A gentle S-curve: clouds want soft puffy masses, not perlin haze.
n = n * n * (3.0 - 2.0 * n)
# 0.38 cut at 3.4 gain = about 30% mean coverage. The first pass used 0.30 and
# got 47%, which is an overcast lid, not a summer sky.
cover = np.clip((n - 0.38) * 3.4, 0.0, 1.0)

# Fade the very bottom: the horizon band is where the sky sphere meets the
# ground colour, and hard cloud edges there read as a floating shelf.
v = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
cover *= np.clip((v - 0.08) * 6.0, 0.0, 1.0)

# --- baked cloud shading ---
#
# The shape gradient points from the cloud edge towards the mass: the side whose
# height is rising is the side turning towards the sun. Dotting that gradient
# with one fixed light vector gives a per-pixel "which face am I" term, which is
# the whole difference between a white cloud and a white stain.
gy, gx = np.gradient(n)
# Light from the upper-left in texture space. The sky sphere wraps this around
# the horizon, so a single direction cannot be physically right everywhere; it
# only has to be CONSISTENT, which it is, because the sheet is stretched over
# the whole dome once.
lx, ly = -0.72, -0.69
facing = gx * lx + gy * ly
# Normalise against the gradient's own scale so the term is a clean -1..1.
facing = facing / max(float(np.abs(facing).max()), 1e-6)
facing = np.clip(facing, -1.0, 1.0)

# Sunlit face 1.10, shadowed underside 0.62, blue-shifted a little as it darkens
# (that is what sky fill does to a cloud).
lit = 0.86 + 0.24 * facing
rgb = np.stack([
    lit * 0.97 + 0.03,          # a touch of warm in the highlights only
    lit * 0.98 + 0.02,
    lit * 1.00,
], axis=2)
# And a soft blue cast in the shaded part, which is what makes it read as a
# cloud in daylight rather than a grey smudge.
shade = np.clip(-facing, 0.0, 1.0)
rgb[..., 2] += shade * 0.10
rgb[..., 0] -= shade * 0.05

# ProceduralSkyMaterial reads the COVERAGE from the texture's ALPHA channel,
# not from its luminance: a fully opaque RGB image means "overcast everywhere".
alpha = cover
img = np.clip(np.concatenate([rgb, alpha[:, :, None]], axis=2) * 255.0,
              0, 255).astype(np.uint8)
Image.fromarray(img, 'RGBA').save(OUT)
print('wrote %s  %d x %d  mean alpha %.2f  max %.2f  rgb %.2f..%.2f'
      % (OUT, W, H, alpha.mean(), alpha.max(), rgb.min(), rgb.max()))