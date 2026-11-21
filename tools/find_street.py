"""Find the densest building cluster, i.e. somewhere the camera can stand and
see a street of models rather than a field.

The first beauty shots were posed by hand-coordinates that turned out to sit in
the forest between districts: the frame was mostly grass. This measures where
the buildings actually are, so the vantage points are chosen from the data.

Usage: python -I tools/find_street.py
"""
import io
import json
import os

ROOT = 'C:/Users/pc/gta-web'
town = json.load(io.open(os.path.join(ROOT, 'godot/data/town.json'),
                         encoding='utf-8'))
bs = town['buildings']
print('buildings: %d' % len(bs))
print('sample keys:', sorted(bs[0].keys()))
for b in bs[:3]:
    print({k: b[k] for k in b if k in ('x', 'y', 'w', 'd', 'style', 'storeys')})

# 24 m grid vote: each cell scores the number of building centres within 45 m.
cells = {}
for b in bs:
    cx = float(b.get('x', 0)) + float(b.get('w', 0)) * 0.5
    cy = float(b.get('y', 0)) + float(b.get('d', 0)) * 0.5
    for ox in range(-2, 3):
        for oy in range(-2, 3):
            k = (int(cx // 12) * 12 + ox * 12, int(cy // 12) * 12 + oy * 12)
            cells[k] = cells.get(k, 0) + 1
top = sorted(cells.items(), key=lambda kv: -kv[1])[:12]
print('\ndensest spots (x, z) in town metres -> buildings within ~45 m:')
for (x, y), n in top:
    print('   %4d, %4d   %d' % (x, y, n))

# World metres -> scene metres, the same transform as world_builder.
wx = float(town.get('worldW', 672))
wy = float(town.get('worldD', 384))
print('\nworld %s x %s  (scene coords = town - half)' % (wx, wy))
for (x, y), n in top[:4]:
    print('   scene  x=%.1f  z=%.1f' % (x - wx / 2, y - wy / 2))