"""Measure the art assets that decide how a frame reads at eye level.

The question is whether the town can look AAA-ish, and that is decided by
texels per metre on the ground and by how many distinct asset files back the
props, not by the renderer. This prints those two numbers.

Usage: python -I tools/asset_resolution.py
"""
import os

from PIL import Image

ROOT = 'C:/Users/pc/gta-web'

im = Image.open(os.path.join(ROOT, 'godot/assets/world/hawkins_world.png'))
px_m = im.width / 672.0
print('ground atlas %dx%d, world 672x384 m -> %.2f px/m, one texel = %.1f cm'
      % (im.width, im.height, px_m, 100.0 / px_m))
print('at 1.6 m eye height and 62 deg fov on 1080p, one ground texel spans '
      'roughly %.0f screen px' % (0.04 * 1080 / (2 * 1.6 * 0.6)))
print('  (a photoreal ground needs ~0.005 m/texel, i.e. 200 px/m and 512+ '
      'px/m for close detail)')

for f in ('godot/assets/trees/fir_tree.glb', 'godot/assets/trees/tree_broad.glb'):
    p = os.path.join(ROOT, f)
    print('%-38s %8d bytes' % (os.path.basename(f), os.path.getsize(p))
          if os.path.exists(p) else 'missing ' + f)

print('\nprops:')
d = os.path.join(ROOT, 'godot/assets/props')
for f in sorted(os.listdir(d)):
    if f.endswith('.glb'):
        print('  %-28s %8d bytes' % (f, os.path.getsize(os.path.join(d, f))))

print('\nbuildings:')
d = os.path.join(ROOT, 'godot/assets/buildings')
tot = 0
for f in sorted(os.listdir(d)):
    if f.endswith('.glb'):
        tot += 1
        print('  %-28s %8d bytes' % (f, os.path.getsize(os.path.join(d, f))))
print('  total %d' % tot)
