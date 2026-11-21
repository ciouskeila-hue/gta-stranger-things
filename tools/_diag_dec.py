import numpy as np
from PIL import Image
from collections import deque

arr = np.asarray(Image.open(
    'C:/Users/pc/gta-web/web/assets/world/hawkins_world.png').convert('RGB')).astype(float)
out = np.asarray(Image.open(
    'C:/Users/pc/gta-web/godot/shots/magenta/clean_world.png').convert('RGB')).astype(int)

r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
touch = (r > g + 10) & (b > g + 40) & (b > 80)
touch |= (b > 225) & (r > 110) & (r < 180) & (g < 45)
sh = (r > g + 8) & (b > g + 20) & (b > 35)
near = touch.copy()
for _ in range(3):
    d = near.copy()
    d[1:, :] |= near[:-1, :]; d[:-1, :] |= near[1:, :]
    d[:, 1:] |= near[:, :-1]; d[:, :-1] |= near[:, 1:]
    near = d
touch |= (sh & near)

cx, cy = 1905, 715
print('scanline y=715, x 1880..1930')
print('  x  before          base            after      touch')
for x in range(1880, 1931):
    bs = ((arr[cy, x, :3] - 0.2 * np.array([136.0, 0, 255.0])) / 0.8)
    print(f'{x:4d} {str(tuple(int(v) for v in arr[cy,x,:3])):17s} '
          f'{str(tuple(round(float(v),1) for v in bs)):17s} '
          f'{str(tuple(int(v) for v in out[cy,x])):17s} {int(touch[cy,x])}')

print()
print('vertical x=1905, y 692..740')
for y in range(692, 741):
    bs = ((arr[y, cx, :3] - 0.2 * np.array([136.0, 0, 255.0])) / 0.8)
    print(f'{y:4d} {str(tuple(int(v) for v in arr[y,cx,:3])):17s} '
          f'{str(tuple(round(float(v),1) for v in bs)):17s} '
          f'{str(tuple(int(v) for v in out[y,cx])):17s} {int(touch[y,cx])}')