"""Where exactly does the water test fire, and does any of it land on the road?

The frame at scene (-223, 101) — town (113, 293) — shows bright teal bands lying
across a grey road. Two candidates: the merged water quads (albedo 0.10/0.26/0.38
is a dark teal) or something in the ground shader. This prints every water cell
within 60 m of that spot and the paint colour at each, so the answer is located
rather than assumed.

Usage: python -I tools/water_at.py <town_x> <town_y> [radius]
"""
import sys

import numpy as np
from PIL import Image

ROOT = 'C:/Users/pc/gta-web'
art = Image.open(ROOT + '/godot/assets/world/hawkins_world.png').convert('RGB')
a = np.asarray(art).astype(np.int32)
H, W, _ = a.shape
WORLD_W, WORLD_D, TILE = 672.0, 384.0, 4.0
cols, rows = int(WORLD_W / TILE), int(WORLD_D / TILE)

tx = float(sys.argv[1]) if len(sys.argv) > 1 else 113.0
ty = float(sys.argv[2]) if len(sys.argv) > 2 else 293.0
radius = float(sys.argv[3]) if len(sys.argv) > 3 else 60.0

hits = []
for r in range(rows):
    for c in range(cols):
        cx, cy = (c + 0.5) * TILE, (r + 0.5) * TILE
        if abs(cx - tx) > radius or abs(cy - ty) > radius:
            continue
        u = int((c + 0.5) / cols * W)
        v = int((r + 0.5) / rows * H)
        px = a[v, u]
        if (px[2] > 70) and (px[2] - px[1] > 18) and (px[2] - px[0] > 45):
            hits.append((cx, cy, tuple(int(x) for x in px)))

print('water cells within %.0f m of town (%.0f,%.0f): %d' % (radius, tx, ty, len(hits)))
for cx, cy, px in hits[:40]:
    print('  cell town(%5.1f,%5.1f)  paint rgb %s  b-g %d  b-r %d'
          % (cx, cy, px, px[2] - px[1], px[2] - px[0]))

# Also print the paint under the camera itself.
u = int(tx / WORLD_W * W)
v = int(ty / WORLD_D * H)
print('paint under camera: rgb %s' % (tuple(int(x) for x in a[v, u]),))