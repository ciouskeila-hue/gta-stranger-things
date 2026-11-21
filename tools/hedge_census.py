"""How much of the town is hedge drawn flat into the ground art?

The spawn frame shows a band of hard green/black/white chevrons on the tarmac.
tools/probe_chevron.gd casts rays through that exact shot and reports the art
pixel under each one: they are hedge-green (54,143,104) with a black (35,35,35)
outline and a pale rail (186,186,194) - i.e. the 2D map's hedge/fence icon,
magnified by a 1.25 m camera on a ground quad that flat-maps it.

That is the whole question this tool answers: how many such strips there are,
how long, how wide, and where - so the fix can be "turn these into 3D" instead
of "re-tint a colour and hope".

Connected components are found in pure Python over the sparse seed mask
(no scipy on this machine); the atlas is 16.5 M px, but the seed is only ~24 k.

Usage: python -I tools/hedge_census.py [min_area_px]
"""
import sys
from collections import deque

import numpy as np
from PIL import Image

ROOT = 'C:/Users/pc/gta-web'
SRC = ROOT + '/godot/assets/world/hawkins_world.png'
W_M, D_M = 672.0, 384.0
PX_PER_M = 8.0

im = Image.open(SRC).convert('RGB')
a = np.asarray(im).astype(np.int16)
h, w, _ = a.shape

min_area = int(sys.argv[1]) if len(sys.argv) > 1 else 40

# The bright teal hedge colour, with a small tolerance for the JPEG-ish noise in
# the source sprites.
seed = ((np.abs(a[:, :, 0] - 54) <= 6) & (np.abs(a[:, :, 1] - 143) <= 8)
        & (np.abs(a[:, :, 2] - 104) <= 8))
ys, xs = np.nonzero(seed)
print('seed px %d  (%.1f m2 of paint)' % (len(xs), len(xs) / (PX_PER_M ** 2)))

idx = {}
flat = np.full((h, w), -1, dtype=np.int32)
for i, (y, x) in enumerate(zip(ys.tolist(), xs.tolist())):
    # Dilate the seed by 2 px while labelling: a hedge strip is ~2 px of bright
    # green wrapped in a dark outline, so the bright texels alone come in short
    # bursts that a 1-connectivity flood would split into fragments.
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            yy, xx = y + dy, x + dx
            if 0 <= yy < h and 0 <= xx < w and flat[yy, xx] < 0:
                flat[yy, xx] = -2  # marked as "hedge candidate", label assigned below

cand = flat == -2
print('dilated px %d  (%.1f m2)' % (int(cand.sum()), cand.sum() / (PX_PER_M ** 2)))

# Connected components over the candidate mask, 4-connectivity, sparse BFS.
label = np.full((h, w), -1, dtype=np.int32)
comps = []
cys, cxs = np.nonzero(cand)
for y0, x0 in zip(cys.tolist(), cxs.tolist()):
    if label[y0, x0] >= 0:
        continue
    lid = len(comps)
    q = deque([(y0, x0)])
    label[y0, x0] = lid
    pts = []
    while q:
        y, x = q.popleft()
        pts.append((y, x))
        for yy, xx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= yy < h and 0 <= xx < w and cand[yy, xx] and label[yy, xx] < 0:
                label[yy, xx] = lid
                q.append((yy, xx))
    py = np.array([p[0] for p in pts])
    px = np.array([p[1] for p in pts])
    comps.append({'n': len(pts), 'y0': int(py.min()), 'y1': int(py.max()),
                  'x0': int(px.min()), 'x1': int(px.max())})

comps = [c for c in comps if c['n'] >= min_area]
print('components >= %d px: %d' % (min_area, len(comps)))

# Describe each in metres: bounding box plus PCA length/width, which for an
# elongated strip is the hedge run and its thickness.
rows = []
for c in comps:
    yy, xx = np.nonzero(label[c['y0']:c['y1'] + 1, c['x0']:c['x1'] + 1] >= 0)
    yy = yy + c['y0']
    xx = xx + c['x0']
    mx = xx / PX_PER_M
    my = yy / PX_PER_M
    cx, cy = mx.mean(), my.mean()
    cov = np.cov(np.vstack([mx - cx, my - cy]))
    evals, evecs = np.linalg.eigh(cov)
    major = evecs[:, 1]
    proj_a = (mx - cx) * major[0] + (my - cy) * major[1]
    proj_b = (mx - cx) * (-major[1]) + (my - cy) * major[0]
    length = float(proj_a.max() - proj_a.min())
    thick = float(proj_b.max() - proj_b.min())
    ang = float(np.degrees(np.arctan2(major[1], major[0])))
    rows.append((length, thick, ang, cx, cy, c['n'], c['x1'] - c['x0'] + 1, c['y1'] - c['y0'] + 1))

rows.sort(key=lambda r: -r[0])
tot_len = 0.0
print('%8s %7s %6s %9s %9s %7s' % ('len_m', 'wid_m', 'deg', 'town_x', 'town_y', 'px'))
for r in rows[:40]:
    tot_len += r[0]
    print('%8.1f %7.1f %6.0f %9.1f %9.1f %7d' % (r[0], r[1], r[2], r[3], r[4], r[5]))
print('---')
print('strips: %d   total run %.0f m   longest %.1f m   median width %.1f m'
      % (len(rows), sum(r[0] for r in rows),
         rows[0][0] if rows else 0.0,
         float(np.median([r[1] for r in rows])) if rows else 0.0))
print('strips with len >= 8 m: %d' % sum(1 for r in rows if r[0] >= 8.0))
print('strips with width <= 3 m: %d' % sum(1 for r in rows if r[1] <= 3.0))