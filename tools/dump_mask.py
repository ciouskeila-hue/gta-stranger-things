"""Dump the marker mask used by remove_markers.py, so it can be looked at.

Guessing at a mask from its output crop is how the previous three attempts went
wrong; seeing the mask itself says immediately whether it is the right shape
and place.

Usage: python -I tools/dump_mask.py <in.png> <out.png> [x0 y0 w h]
"""
import sys
from collections import deque

import numpy as np
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
img = Image.open(src).convert('RGBA')
a = np.asarray(img).astype(np.int32)
h, w = a.shape[:2]
r, g, b = a[..., 0], a[..., 1], a[..., 2]

purple = (r > g + 10) & (b > g + 40) & (b > 80)
blob = purple.copy()
for _ in range(3):
    d = blob.copy()
    d[1:, :] |= blob[:-1, :]
    d[:-1, :] |= blob[1:, :]
    d[:, 1:] |= blob[:, :-1]
    d[:, :-1] |= blob[:, 1:]
    blob = d

mask = np.zeros((h, w), np.uint8)
seen = np.zeros((h, w), bool)
ys, xs = np.nonzero(blob)
nblob = 0
for sy, sx in zip(ys, xs):
    if seen[sy, sx]:
        continue
    q = deque([(sy, sx)])
    seen[sy, sx] = True
    n = 0
    minx = maxx = sx
    miny = maxy = sy
    while q:
        y, x = q.popleft()
        n += 1
        minx = min(minx, x); maxx = max(maxx, x)
        miny = min(miny, y); maxy = max(maxy, y)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                ny, nx = y + dy, x + dx
                if 0 <= ny < h and 0 <= nx < w and blob[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    q.append((ny, nx))
    if n < 40:
        continue
    nblob += 1
    mask[miny:maxy + 1, minx:maxx + 1] = 255
    print(f'blob {nblob}: n={n} box px=({minx},{miny})..({maxx},{maxy}) '
          f'size={maxx - minx + 1}x{maxy - miny + 1}')

print('blobs', nblob, 'mask px', int((mask > 0).sum()))

over = a.copy()
over[mask > 0] = [255, 0, 128, 255]
out = Image.fromarray(over.astype(np.uint8), 'RGBA')
if len(sys.argv) >= 7:
    x0, y0, cw, ch = (int(v) for v in sys.argv[3:7])
    out = out.crop((x0, y0, x0 + cw, y0 + ch))
    out = out.resize((cw * 4, ch * 4), Image.NEAREST)
out.save(dst)
print('wrote', dst, out.size)