import numpy as np
from PIL import Image

src = 'C:/Users/pc/gta-web/web/assets/world/hawkins_world.png'
out = 'C:/Users/pc/gta-web/godot/shots/magenta/clean_world.png'
a = np.asarray(Image.open(src).convert('RGB')).astype(int)
b = np.asarray(Image.open(out).convert('RGB')).astype(int)

# A disc near (1900, 700): print a horizontal strip of 1 px through it
y = 700
for x in range(1880, 1930):
    print(x, tuple(a[y, x]), '->', tuple(b[y, x]))
