import numpy as np
from PIL import Image

arr = np.asarray(Image.open(
    'C:/Users/pc/gta-web/web/assets/world/hawkins_world.png').convert('RGB')).astype(float)
r, g, b = arr[..., 0], arr[..., 1], arr[..., 2]
rim = (b > 210) & (r > 95) & (r < 195) & (g < 65)
ry, rx = np.nonzero(rim)
print('rim px', len(ry))

NB = 72
ANG = np.arange(NB) * (2 * np.pi / NB)
best = {}
for RADIUS in range(12, 24):
    DY = np.rint(RADIUS * np.sin(ANG)).astype(np.int32)
    DX = np.rint(RADIUS * np.cos(ANG)).astype(np.int32)
    votes = {}
    for y0, x0 in zip(ry, rx):
        for k in range(NB):
            key = (int(y0 - DY[k]), int(x0 - DX[k]))
            slot = votes.get(key)
            if slot is None:
                slot = votes[key] = np.zeros(NB, bool)
            slot[k] = True
    top = sorted(((float(s.sum()) / NB, cy, cx) for (cy, cx), s in votes.items()),
                 key=lambda t: -t[0])[:6]
    print(f'R={RADIUS:2d}  ' +
          '  '.join(f'({cx},{cy}) {sc:.2f}' for sc, cy, cx in top))