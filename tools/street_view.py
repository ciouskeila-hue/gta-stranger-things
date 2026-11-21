"""Pick beauty-shot vantages: stand in the street and look DOWN it.

Three earlier versions of this all failed in ways worth recording, because each
one took a render and a look to catch:

  1. Score by "buildings within 20 m", facing the nearest one -> camera pressed
     against a wall, half the frame a flat brick plane.
  2. Stand anywhere with 18 m of clear road -> the north row of town.json sits
     at town y = 4..58, so the "street" ran off the map edge; the frame was
     empty ground, a water-tile mosaic and sky.
  3. (this one) The sightline must END in a building.

So a candidate spot now has to satisfy:
  * inside the town with an EDGE_M margin, so the map boundary is never in view
  * at least 18 m of clear road ahead -- the camera has room
  * a building between 18 and 42 m ahead that terminates the view
  * buildings within 40 m flanking the sightline on both sides
  * not over water (sampled from the map art at 8 px/m, same test the builder
    uses when it spawns the water tiles)

Score rewards end-of-street mass, flanking frontage, and a sightline length near
the middle of the range (a 20 m peek and a 60 m avenue are both worse than 30).

Usage: python -I tools/street_view.py [count]
"""
import json
import math
import os
import sys

from PIL import Image

ROOT = 'C:/Users/pc/gta-web'
town = json.load(open(os.path.join(ROOT, 'godot/data/town.json'), encoding='utf-8'))
HALF_X, HALF_Z = 336.0, 192.0
WORLD_W = float(town['worldW'])
WORLD_D = float(town['worldD'])
COUNT = int(sys.argv[1]) if len(sys.argv) > 1 else 8
EDGE_M = 45.0

art = Image.open(os.path.join(ROOT, 'godot/assets/world/hawkins_world.png')).convert('RGB')
PPM = art.width / WORLD_W


def is_water(tx, ty):
    x = min(art.width - 1, max(0, int(tx * PPM)))
    y = min(art.height - 1, max(0, int(ty * PPM)))
    r, g, b = art.getpixel((x, y))
    # world_builder._is_water: blue-dominant and dark enough to be the lake.
    return b > 90 and b > r + 25 and b > g + 15


boxes = []
for b in town['buildings']:
    boxes.append((float(b['x']), float(b['y']), float(b['w']), float(b['d'])))


def inside(px, py, pad=1.5):
    for x, y, w, d in boxes:
        if x - pad <= px <= x + w + pad and y - pad <= py <= y + d + pad:
            return True
    return False


def ray_hit(px, py, dx, dy, max_m):
    t = 0.5
    while t < max_m:
        if inside(px + dx * t, py + dy * t, 0.0):
            return t
        t += 1.0
    return max_m


def flanking(px, py, dx, dy, reach=40.0):
    nx, ny = -dy, dx
    seen = 0
    for x, y, w, d in boxes:
        rx = x + w * 0.5 - px
        ry = y + d * 0.5 - py
        along = rx * dx + ry * dy
        across = abs(rx * nx + ry * ny)
        if 2.0 < along < reach and across < 20.0:
            seen += 1
    return seen


best = []
for iy in range(int(EDGE_M), int(WORLD_D - EDGE_M), 4):
    for ix in range(int(EDGE_M), int(WORLD_W - EDGE_M), 4):
        if inside(ix, iy) or is_water(ix, iy):
            continue
        for k in range(8):
            a = k * math.pi / 4.0
            dx, dy = math.cos(a), math.sin(a)
            hit = ray_hit(ix, iy, dx, dy, 44.0)
            if hit < 18.0 or hit >= 43.0:
                continue                      # too tight, or nothing terminates it
            if ray_hit(ix, iy, -dx, -dy, 8.0) < 4.0:
                continue                      # camera jammed in a slot
            flank = flanking(ix, iy, dx, dy)
            if flank < 3:
                continue
            score = flank * 3.0 - abs(hit - 28.0) * 0.8
            best.append((score, ix, iy, a, hit, flank))

best.sort(key=lambda r: -r[0])
chosen = []
for score, ix, iy, a, hit, flank in best:
    sx, sy = ix - HALF_X, iy - HALF_Z
    if any(math.hypot(sx - c[0], sy - c[1]) < 55.0 for c in chosen):
        continue
    chosen.append((sx, sy))
    yaw = math.atan2(math.cos(a), math.sin(a))
    print('scene x=%7.1f z=%7.1f  yaw %6.2f  end_at %4.1f m  flank %2d  score %5.1f'
          % (sx, sy, yaw, hit, flank, score))
    if len(chosen) >= COUNT:
        break
print('candidates scored: %d' % len(best))