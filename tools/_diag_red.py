"""Sample the colour of every non-purple map-screen marker disc.

The road discs were violet-rimmed. The atlas also carries red-rimmed and one
remaining violet disc out in the grass and forest, at the same 34 px size.
Before generalising the eraser, measure what those actually are.
"""
import numpy as np
from PIL import Image

a = np.asarray(Image.open(
    'C:/Users/pc/gta-web/web/assets/world/hawkins_world.png').convert('RGB')).astype(int)

# From game_ground_clean.png the red discs sit in the forest region left of the
# road (world x < -100). Scan the atlas for saturated red rings.
r, g, b = a[..., 0], a[..., 1], a[..., 2]
redish = (r > g + 40) & (r > b + 30) & (r > 90)
print('redish px:', int(redish.sum()))

ys, xs = np.nonzero(redish)
cols, cnt = np.unique(a[ys, xs], axis=0, return_counts=True)
order = np.argsort(-cnt)
print('dominant red tones:')
for i in order[:15]:
    print('  ', tuple(int(v) for v in cols[i]), int(cnt[i]))

# Cluster the red pixels into blobs and report centre + box.
from collections import deque
seen = np.zeros(redish.shape, bool)
blobs = []
for sy, sx in zip(ys, xs):
    if seen[sy, sx]:
        continue
    q = deque([(sy, sx)])
    seen[sy, sx] = True
    y0 = y1 = sy
    x0 = x1 = sx
    n = 0
    while q:
        y, x = q.popleft()
        n += 1
        y0 = min(y0, y); y1 = max(y1, y)
        x0 = min(x0, x); x1 = max(x1, x)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                ny, nx = y + dy, x + dx
                if 0 <= ny < redish.shape[0] and 0 <= nx < redish.shape[1] \
                        and redish[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    q.append((ny, nx))
    if n >= 80:
        blobs.append((n, x0, y0, x1, y1))

blobs.sort(reverse=True)
print(f'\nred blobs >=80 px: {len(blobs)}')
for n, x0, y0, x1, y1 in blobs[:30]:
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    print(f'  n={n:5d} box=({x0},{y0})-({x1},{y1}) '
          f'{x1-x0+1}x{y1-y0+1} centre=({cx},{cy}) '
          f'centre rgb={tuple(int(v) for v in a[cy, cx])}')
