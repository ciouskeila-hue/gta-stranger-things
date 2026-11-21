import numpy as np
from PIL import Image

a = np.asarray(Image.open(
    'C:/Users/pc/gta-web/web/assets/world/hawkins_world.png').convert('RGB')).astype(int)
b = np.asarray(Image.open(
    'C:/Users/pc/gta-web/godot/shots/magenta/clean_world.png').convert('RGB')).astype(int)

# residual purple after processing
r, g, bb = b[..., 0], b[..., 1], b[..., 2]
resid = (r > g + 8) & (bb > g + 20) & (bb > 60)
print('residual purple px:', int(resid.sum()))

ys, xs = np.nonzero(resid[630:780, 1810:2000])
ys += 630
xs += 1810
print('in crop:', len(ys))
for y, x in list(zip(ys, xs))[:20]:
    print(f'  ({x},{y}) before={tuple(a[y,x])} after={tuple(b[y,x])}')

# where are they relative to the assumed centre (1903,751)?
d = np.hypot(xs - 1903, ys - 751)
print('radius from (1903,751): min', d.min(), 'max', d.max(), 'mean', round(d.mean(),2))

# Find the true circle: for the cluster disc at (1903,751), scan every integer
# centre for max rim coverage at R=16 and R=17.
rim = (a[..., 2] > 210) & (a[..., 0] > 95) & (a[..., 0] < 195) & (a[..., 1] < 65)
NB = 180
ANG = np.arange(NB) * (2 * np.pi / NB)
best = []
for R in (16, 17):
    DY = np.rint(R * np.sin(ANG)).astype(int)
    DX = np.rint(R * np.cos(ANG)).astype(int)
    for cy in range(740, 765):
        for cx in range(1890, 1918):
            hit = rim[cy + DY, cx + DX].sum()
            best.append((hit / NB, R, cy, cx))
best.sort(reverse=True)
print('\nfinest centre search (hit fraction, R, cy, cx):')
for t in best[:8]:
    print(f'  {t[0]:.3f} R={t[1]} centre=({t[3]},{t[2]})')