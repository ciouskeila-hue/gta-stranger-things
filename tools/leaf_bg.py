"""Find each leaf atlas's background colour, exactly.

The alpha fix has to key out the background, and "near black" is not good enough:
the two atlases differ. This prints the most common exact colours and the corner
pixels so the key can be derived from the file rather than assumed.

Usage: python -I tools/leaf_bg.py
"""
import sys
from collections import Counter

import numpy as np
from PIL import Image

for p in sys.argv[1:]:
    im = Image.open(p).convert('RGB')
    a = np.asarray(im)
    h, w, _ = a.shape
    print('=== %s' % p)
    print('  corners:', [tuple(int(v) for v in a[y, x])
                         for y, x in ((0, 0), (0, w - 1), (h - 1, 0), (h - 1, w - 1))])
    print('  edge mid:', [tuple(int(v) for v in a[y, x])
                          for y, x in ((0, w // 2), (h // 2, 0),
                                       (h - 1, w // 2), (h // 2, w - 1))])
    # Exact-colour histogram, quantised to 4 levels so near-identical
    # anti-aliasing values do not split one background across thousands of bins.
    q = (a // 8) * 8
    counts = Counter(map(tuple, q.reshape(-1, 3)))
    print('  top quantised colours (RGB, share):')
    for col, n in counts.most_common(6):
        print('    %-16s %.3f' % (str(col), n / float(h * w)))
    # How much of the image is within a small distance of the modal colour?
    modal = np.array(counts.most_common(1)[0][0], np.int16)
    d = np.abs(q.astype(np.int16) - modal).max(axis=2)
    for t in (8, 16, 24, 40, 64):
        print('    within %2d of modal: %.3f' % (t, float((d <= t).mean())))