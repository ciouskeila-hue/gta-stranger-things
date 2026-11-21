import numpy as np
from PIL import Image

a = np.asarray(Image.open(
    'C:/Users/pc/gta-web/web/assets/world/hawkins_world.png').convert('RGB')).astype(int)
b = np.asarray(Image.open(
    'C:/Users/pc/gta-web/godot/shots/magenta/clean_world.png').convert('RGB')).astype(int)

# Disc centres, measured from disc_before.png (crop origin 1810,630, 4x zoom).
# zoom px -> atlas px:  atlas = origin + zoom/4
centres = [(1905, 660), (1905, 715), (1905, 755), (1830, 755), (1880, 755),
           (1930, 755), (1980, 755), (1905, 800)]
for cx, cy in centres:
    row = a[cy, cx - 22:cx + 23]
    print(f'--- centre ({cx},{cy})  interior={tuple(a[cy, cx])} '
          f'-> {tuple(b[cy, cx])}')
    print('   before row:', ' '.join(f'{p[0]},{p[1]},{p[2]}' for p in row[::4]))
    print('   after  row:', ' '.join(f'{p[0]},{p[1]},{p[2]}' for p in b[cy, cx - 22:cx + 23][::4]))