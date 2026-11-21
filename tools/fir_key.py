"""Key the fir twig atlas by colour distance to its wash, and report coverage
against the shape actually visible in the sheet.

The luminance histogram has a hard spike at 0.438 (13% of the sheet in one bin)
- that is the flat olive wash. Needles run 0.15-0.42. But the wash and the
needle highlights share a hue, so a luminance cut risks eating either the
sprig tips or leaving a green veil. Distance to the wash colour in RGB is the
sharper test, and this prints how much of the sheet each threshold keeps so the
choice is made on numbers.

Usage: python -I tools/fir_key.py
"""
import numpy as np
from PIL import Image

P = 'C:/Users/pc/gta-web/godot/assets/trees/fir_tree_fir_tree_01_twig_diff_1k.orig.png'
a = np.asarray(Image.open(P).convert('RGB')).astype(np.float32)
wash = np.array([104.0, 122.0, 64.0])
d = np.sqrt(((a - wash) ** 2).sum(axis=2))
print('distance to wash: p05 %.1f p25 %.1f p50 %.1f p75 %.1f p95 %.1f'
      % tuple(np.percentile(d, q) for q in (5, 25, 50, 75, 95)))
for t in (10, 20, 30, 40, 50, 60, 80):
    print('  kept (d >= %2d): %.3f' % (t, float((d >= t).mean())))
# Where the wash actually sits, in one line of the image.
print('row 400 sampled every 64 px:')
print('   ', ' '.join('%3d' % int(v) for v in d[400, ::64]))
print('col 400 sampled every 64 px:')
print('   ', ' '.join('%3d' % int(v) for v in d[::64, 400]))