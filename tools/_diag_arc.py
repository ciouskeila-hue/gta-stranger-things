import numpy as np
from PIL import Image

a = np.asarray(Image.open(
    'C:/Users/pc/gta-web/web/assets/world/hawkins_world.png').convert('RGB')).astype(int)
b = np.asarray(Image.open(
    'C:/Users/pc/gta-web/godot/shots/magenta/clean_world.png').convert('RGB')).astype(int)

cx, cy = 1905, 715
print('poloidal: value at radius r along 4 directions')
for r in range(8, 26):
    row = []
    for name, (dx, dy) in (('L', (-1, 0)), ('R', (1, 0)),
                           ('U', (0, -1)), ('D', (0, 1))):
        y, x = cy + dy * r, cx + dx * r
        row.append(f'{name}{tuple(a[y,x])}->{tuple(b[y,x])}')
    print(f'r={r:2d}  ' + '  '.join(row))