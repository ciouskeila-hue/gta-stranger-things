"""Where are the buildings actually concentrated?

street_view.py returned vantages clustered around scene z = -130..-186, i.e.
town y = 6..58 — the top edge of the map. That is plausible (a row along the
northern boundary) but a beauty shot from the map's edge is exactly the
"empty field" failure again, so this prints the density map before anything is
baked into a shot list.

Usage: python -I tools/density.py
"""
import collections
import json
import os

ROOT = 'C:/Users/pc/gta-web'
town = json.load(open(os.path.join(ROOT, 'godot/data/town.json'), encoding='utf-8'))
b = town['buildings']

g = collections.Counter()
for e in b:
    cx = e['x'] + e['w'] * 0.5
    cy = e['y'] + e['d'] * 0.5
    g[(int(cx // 48) * 48, int(cy // 48) * 48)] += 1

print('48 m cells, densest first   (scene = town - 336, -192)')
for k, v in sorted(g.items(), key=lambda kv: -kv[1])[:16]:
    print('  town(%3d,%3d) scene(%6.0f,%6.0f)  %2d buildings'
          % (k[0], k[1], k[0] - 336, k[1] - 192, v))

xs = [e['x'] + e['w'] * 0.5 for e in b]
ys = [e['y'] + e['d'] * 0.5 for e in b]
print('extent  town x %.0f..%.0f  y %.0f..%.0f' % (min(xs), max(xs), min(ys), max(ys)))