"""Pick camera vantage points that stand on a street with buildings on both sides.

Hand-guessed coordinates put the "downtown" shot in a field: town.json's buildings
are clustered where the APK drew them, and a coordinate that looks plausible is
often grass. This computes candidate spots from the footprint data instead:

  * a spot is a point NOT inside any building
  * score = number of buildings whose nearest face is within 20 m, weighted by
    how big they are, and penalised if the point is inside a building
  * keep the best few, at least 40 m apart, and report which way to face (toward
    the nearest large building) so the frame is not a wall of grass.

Coordinates are printed in SCENE metres, ready to paste into shot_aaa.gd.

Usage: python -I tools/vantage.py
"""
import io
import json
import math
import os

ROOT = 'C:/Users/pc/gta-web'
town = json.load(io.open(os.path.join(ROOT, 'godot/data/town.json'),
                         encoding='utf-8'))
HALF_X, HALF_Z = 336.0, 192.0

boxes = []
for b in town['buildings']:
    x, y = float(b['x']), float(b['y'])
    w, d = float(b['w']), float(b['d'])
    boxes.append((x, y, w, d, float(b.get('h', 5.0))))
print('buildings: %d' % len(boxes))


def inside(px, py, pad=1.2):
    for x, y, w, d, _ in boxes:
        if x - pad <= px <= x + w + pad and y - pad <= py <= y + d + pad:
            return True
    return False


def dist_to_box(px, py, bx):
    x, y, w, d, _ = bx
    dx = max(x - px, 0.0, px - (x + w))
    dy = max(y - py, 0.0, py - (y + d))
    return math.hypot(dx, dy)


best = []
step = 6.0
ty = 8.0
while ty < 384.0 - 8.0:
    tx = 8.0
    while tx < 672.0 - 8.0:
        if inside(tx, ty):
            tx += step
            continue
        score = 0.0
        nearest = None
        nd = 1e9
        for bx in boxes:
            dd = dist_to_box(tx, ty, bx)
            if dd < 22.0:
                score += (22.0 - dd) * (bx[2] * bx[3]) / 60.0
            if dd < nd:
                nd = dd
                nearest = bx
        if score > 0 and nearest is not None:
            best.append((score, tx, ty, nearest))
        tx += step
    ty += step

best.sort(key=lambda r: -r[0])
chosen = []
for score, tx, ty, nb in best:
    sx, sy = tx - HALF_X, ty - HALF_Z
    if any(math.hypot(sx - c[0], sy - c[1]) < 48.0 for c in chosen):
        continue
    nx = nb[0] + nb[2] * 0.5
    ny = nb[1] + nb[3] * 0.5
    # Facing: player yaw such that the hero looks at the building. The game's
    # camera sits behind the hero along -yaw, so the yaw that looks at (nx,ny)
    # from (sx,sy) in scene space is atan2(dx, dz) with dz pointing at it.
    yaw = math.atan2(nx - tx, ny - ty)
    chosen.append((sx, sy))
    print('scene x=%7.1f z=%7.1f  score %6.1f  face yaw %.2f  nearest box %s'
          % (sx, sy, score, yaw, tuple(round(v, 1) for v in nb[:4])))
    if len(chosen) >= 6:
        break