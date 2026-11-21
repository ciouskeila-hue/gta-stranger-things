"""Pick the luminance cut for the fir twig atlas by measuring, not guessing.

The local-background approach failed on this sheet: the needle sprigs cover most
of it, so a wide blur estimates "needle" as the background and the ratio sits at
~1.0 nearly everywhere (measured p50 1.03, leaving 4% of the sheet after the
cut). This prints the cumulative histogram so the cut can be placed where the
needle mass ends and the olive wash begins.

Usage: python -I tools/fir_hist.py
"""
import numpy as np
from PIL import Image

P = 'C:/Users/pc/gta-web/godot/assets/trees/fir_tree_fir_tree_01_twig_diff_1k.orig.png'
a = np.asarray(Image.open(P).convert('RGB')).astype(np.float32) / 255.0
lum = 0.2126 * a[:, :, 0] + 0.7152 * a[:, :, 1] + 0.0722 * a[:, :, 2]
h, _ = np.histogram(lum, bins=40, range=(0.0, 0.7))
tot = lum.size
print('bin   lum>=   frac          cum')
cum = 0.0
for i, n in enumerate(h):
    lo = i * 0.7 / 40
    cum += n / tot
    print('  %2d  %.3f   %.4f   %.4f' % (i, lo, n / tot, cum))
for t in (0.30, 0.33, 0.36, 0.38, 0.40, 0.42):
    print('kept below %.2f: %.3f' % (t, float((lum < t).mean())))