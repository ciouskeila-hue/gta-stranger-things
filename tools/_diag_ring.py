import numpy as np
from PIL import Image

arr = np.asarray(Image.open(
    'C:/Users/pc/gta-web/web/assets/world/hawkins_world.png').convert('RGBA')).astype(np.float64)
out = np.asarray(Image.open(
    'C:/Users/pc/gta-web/godot/shots/magenta/clean_world.png').convert('RGB')).astype(int)
r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]

purple = (r > g + 10) & (b > g + 40) & (b > 80)
rim = (b > 225) & (r > 110) & (r < 180) & (g < 45)
touch0 = purple | rim
shoulder = (r > g + 8) & (b > g + 20) & (b > 35)
near = touch0.copy()
for _ in range(3):
    d = near.copy()
    d[1:, :] |= near[:-1, :]
    d[:-1, :] |= near[1:, :]
    d[:, 1:] |= near[:, :-1]
    d[:, :-1] |= near[:, 1:]
    near = d
sh = shoulder & near
touch = touch0 | sh

base = (arr[..., :3] - 0.2 * np.array([136.0, 0, 255.0])) / 0.8
plaus = np.all((base >= 0) & (base <= 255), axis=2)
still = base[..., 2] > base[..., 1] + 15
rec = touch & plaus & ~still
need = touch & ~rec

y = 755
print(' x   before           touch  shoulder rec need  base            after')
for x in range(1870, 1942):
    c = tuple(int(v) for v in arr[y, x, :3])
    bs = tuple(int(round(v)) for v in base[y, x, :3])
    bf = tuple(int(v) for v in out[y, x, :])
    print(f'{x:4d} {str(c):16s} {int(touch0[y,x]):5d} {int(sh[y,x]):8d} '
          f'{int(rec[y,x]):3d} {int(need[y,x]):4d}  {str(bs):16s} {str(bf):16s}')