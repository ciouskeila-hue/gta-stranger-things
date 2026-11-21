"""Find every map-screen marker disc in the ground atlas, whatever its colour.

The road discs are violet-rimmed and were already erased. The overview render
then showed more of them elsewhere - red-rimmed discs out in the grass and
forest - so detection must be by shape, not by colour.

Ground palette here is desaturated or green/orange: asphalt (86,88,97),
sidewalk (134,134,137), grass (44,74,50), lane stripe (184,104,32), shadow
(33,41,55). Marker rims are pure vivid hues with a large channel spread, so a
"vivid" mask is the input to a Hough vote.

The vote is vectorised with np.bincount over (y, x, radius) - a Python loop
over millions of vivid pixels never finished.

Usage: python -I tools/find_map_markers.py <png>
"""
import sys

import numpy as np
from PIL import Image

src = sys.argv[1]
RADII = (15, 16, 17)
NB = 64

a = np.asarray(Image.open(src).convert('RGB')).astype(np.float64)
h, w = a.shape[:2]

mx = a.max(axis=2)
mn = a.min(axis=2)
sat = mx - mn
# Vivid stroke. The lane stripe (184,104,32) has sat 152 so it passes this
# test too - that is fine, its pixels simply vote for circles that fail the
# per-circle colour check below.
vivid = (sat > 110) & (mx > 130)
print(f'{src}: {w}x{h}  vivid px={int(vivid.sum())}')

vy, vx = np.nonzero(vivid)
cols, cnt = np.unique(a[vy, vx].astype(np.int64), axis=0, return_counts=True)
print('vivid tones (top 12):')
for i in np.argsort(-cnt)[:12]:
    print('  ', tuple(int(v) for v in cols[i]), int(cnt[i]))

ang = np.arange(NB) * (2 * np.pi / NB)
best_score = np.zeros((h, w), np.float64)
best_r = np.zeros((h, w), np.int32)

for rad in RADII:
    dy = np.rint(rad * np.sin(ang)).astype(np.int32)
    dx = np.rint(rad * np.cos(ang)).astype(np.int32)

    # One bincount per angular bin keeps the array small and gives the exact
    # number of distinct bins that hit each centre.
    acc = np.zeros(h * w, np.int32)
    for k in range(NB):
        cy = vy - dy[k]
        cx = vx - dx[k]
        ok = (cy >= 0) & (cy < h) & (cx >= 0) & (cx < w)
        idx = cy[ok] * w + cx[ok]
        if idx.size:
            acc += np.bincount(idx, minlength=h * w).astype(np.int32)
    score = acc.reshape(h, w).astype(np.float64) / NB
    upd = score > best_score
    best_score = np.where(upd, score, best_score)
    best_r = np.where(upd, rad, best_r)

print(f'max coverage anywhere: {best_score.max():.3f}')

# Peaks, strongest first, with a suppression radius bigger than one disc.
flat = best_score.ravel()
order = np.argsort(-flat)
peaks = []
for idx in order:
    s = flat[idx]
    if s < 0.70 or len(peaks) >= 400:
        break
    cy, cx = int(idx // w), int(idx % w)
    if any(abs(cy - py) <= 6 and abs(cx - px) <= 6 for _, py, px in peaks):
        continue
    peaks.append((float(s), cy, cx))

print(f'\nring candidates: {len(peaks)}')
for score, cy, cx in peaks:
    ang2 = np.arange(180) * (2 * np.pi / 180)
    ys = np.rint(cy + 16 * np.sin(ang2)).astype(int)
    xs = np.rint(cx + 16 * np.cos(ang2)).astype(int)
    ok = (ys >= 0) & (ys < h) & (xs >= 0) & (xs < w)
    ring = a[ys[ok], xs[ok]].astype(np.int64)
    rc, rn = np.unique(ring, axis=0, return_counts=True)
    top = rc[np.argsort(-rn)[:3]]
    interior = tuple(int(v) for v in a[cy, cx])
    print(f'  ({cx:5d},{cy:5d}) cover={score:.2f} '
          f'rim={[tuple(int(v) for v in t) for t in top]} '
          f'interior={interior}')