"""Census of the interior room tables.

Answers three questions with measurements, not memory:
  * how many rooms interior_defs.gd actually defines,
  * how many of those have a baked GLB next to them,
  * how many rooms the APK's own map data contains, so the gap to "all
    interiors modelled" is a number instead of a feeling.

Usage: python -I tools/room_census.py
"""
import io
import json
import os
import re

ROOT = 'C:/Users/pc/gta-web'

defs = io.open(os.path.join(ROOT, 'godot/scripts/interior_defs.gd'),
               encoding='utf-8').read()
names = re.findall(r'^\t"([A-Za-z_0-9]+)":\s*\{', defs, re.M)
print('interior_defs rooms: %d' % len(names))
for n in names:
    print('   ', n)

glb_dir = os.path.join(ROOT, 'godot/assets/interiors')
glbs = sorted(f for f in os.listdir(glb_dir) if f.endswith('.glb'))
print('\nbaked interior GLBs: %d' % len(glbs))
for g in glbs:
    print('   %-34s %6.1f MB' % (g, os.path.getsize(os.path.join(glb_dir, g)) / 1e6))

have = {g[:-4] for g in glbs}
print('\ndefs without a GLB:', sorted(set(names) - have))
print('GLBs without a def:', sorted(have - set(names)))

plans = json.load(io.open(os.path.join(ROOT, 'web/assets/floorplans.json'),
                          encoding='utf-8'))
locs = sorted({p.get('location') for p in plans})
print('\nfloorplan rooms available: %d across %d locations'
      % (len(plans), len(locs)))

summary = json.load(io.open(os.path.join(ROOT, 'apkwork/maps2/_summary.json'),
                            encoding='utf-8'))
maps = [r for r in summary if r.get('kind') == 'map']
outdoor = ('WorldMap', 'UpsidedownWorldMap')
interior = [r['name'] for r in maps if not r['name'].startswith(outdoor)]
print('APK maps total: %d   outdoor: %d   interior/other: %d'
      % (len(maps), len(maps) - len(interior), len(interior)))
print('interior/other names:')
for i in range(0, len(interior), 4):
    print('   ' + ', '.join(interior[i:i + 4]))
