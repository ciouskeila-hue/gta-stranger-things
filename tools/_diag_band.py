import numpy as np
from PIL import Image

a = np.asarray(Image.open(
    'C:/Users/pc/gta-web/web/assets/world/hawkins_world.png').convert('RGB')).astype(float)
b = np.asarray(Image.open(
    'C:/Users/pc/gta-web/godot/shots/magenta/clean_world.png').convert('RGB')).astype(float)

discs = [(1903, 751), (1935, 751), (1967, 751), (1839, 751), (1871, 751),
         (1903, 655), (1903, 687), (1903, 719)]
R = 16
for cx, cy in discs[:4]:
    print(f'--- disc ({cx},{cy})')
    for rr in range(13, 22):
        vals = []
        for k in range(36):
            ang = k * 2 * np.pi / 36
            y = int(round(cy + rr * np.sin(ang)))
            x = int(round(cx + rr * np.cos(ang)))
            vals.append(b[y, x])
        vals = np.array(vals)
        print(f'  r={rr:2d} after mean={vals.mean(axis=0).round(1)} '
              f'min={vals.min(axis=0).round(0)} max={vals.max(axis=0).round(0)}')
        src = []
        for k in range(36):
            ang = k * 2 * np.pi / 36
            y = int(round(cy + rr * np.sin(ang)))
            x = int(round(cx + rr * np.cos(ang)))
            src.append(a[y, x])
        src = np.array(src)
        print(f'        before mean={src.mean(axis=0).round(1)}')
