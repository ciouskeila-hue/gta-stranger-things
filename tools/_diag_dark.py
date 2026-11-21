import numpy as np
from PIL import Image

b = np.asarray(Image.open(
    'C:/Users/pc/gta-web/godot/shots/magenta/clean_world.png').convert('RGB')).astype(int)
a = np.asarray(Image.open(
    'C:/Users/pc/gta-web/web/assets/world/hawkins_world.png').convert('RGB')).astype(int)

y0, y1, x0, x1 = 630, 780, 1810, 2000
sub = b[y0:y1, x0:x1]
lum = sub.mean(axis=2)
dark = lum < 58
print('dark px in crop:', int(dark.sum()), ' was dark before:', int((a[y0:y1, x0:x1].mean(axis=2) < 58).sum()))

ys, xs = np.nonzero(dark)
ys += y0
xs += x0
centres = [(1905, 660), (1905, 715), (1905, 755), (1830, 755), (1880, 755),
           (1930, 755), (1980, 755), (1905, 800)]
# Print a compact map: for each dark pixel, distance to nearest centre and value
rows = {}
for y, x in zip(ys, xs):
    d, c = min((( (x-cx)**2 + (y-cy)**2 ) ** 0.5, (cx, cy)) for cx, cy in centres)
    rows.setdefault(int(d), []).append((x, y, tuple(b[y, x])))
for k in sorted(rows):
    v = rows[k]
    print(f'dist {k:3d}  n={len(v):4d}  e.g. {v[:3]}')