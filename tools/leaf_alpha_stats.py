"""Measure the foliage atlases: how much of each is background, and by what.

Both leaf textures are PNG colortype 2 (RGB, no alpha) even though their glTF
materials say alphaMode=MASK. So the whole card is drawn opaque, black
background included - which is exactly the black-flecked bare-twig forest in the
screenshots. The fix is to synthesise an alpha channel, and this decides what
rule can separate leaf from background in each atlas.

Usage: python -I tools/leaf_alpha_stats.py
"""
import sys

import numpy as np
from PIL import Image

for p in sys.argv[1:]:
    im = Image.open(p)
    a = np.asarray(im.convert('RGB')).astype(np.float32) / 255.0
    lum = 0.2126 * a[:, :, 0] + 0.7152 * a[:, :, 1] + 0.0722 * a[:, :, 2]
    print('=== %s  mode=%s size=%s' % (p, im.mode, im.size))
    print('   luminance  min %.3f  p05 %.3f  p25 %.3f  p50 %.3f  p75 %.3f  p95 %.3f  max %.3f'
          % (lum.min(), np.percentile(lum, 5), np.percentile(lum, 25),
             np.percentile(lum, 50), np.percentile(lum, 75),
             np.percentile(lum, 95), lum.max()))
    for t in (0.02, 0.05, 0.10, 0.15, 0.25):
        print('   fraction below %.2f: %.3f' % (t, float((lum < t).mean())))
    # How uniform is the background? Sample the four corners.
    h, w = lum.shape
    print('   corners: %s' % ', '.join('%.2f' % lum[y, x]
          for y, x in ((0, 0), (0, w - 1), (h - 1, 0), (h - 1, w - 1))))
    # Saturation: background washes tend to be low-saturation pastel.
    mx = a.max(axis=2)
    mn = a.min(axis=2)
    sat = np.where(mx > 0.01, (mx - mn) / np.maximum(mx, 1e-6), 0.0)
    print('   saturation p50 %.2f  p90 %.2f' % (np.percentile(sat, 50),
                                                np.percentile(sat, 90)))