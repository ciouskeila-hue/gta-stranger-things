"""What colour is the painted water, and how much of the map does it cover?

The shot shows the lake as hard-edged white-blue slabs, not water. Two causes are
possible and this separates them:

  * the tile material (metallic 0.35, roughness 0.12) mirrors the overcast sky;
  * the tiles are 4 x 4 m quads laid at y = 0.05 on top of the ground art, so
    their edges are visible even where the paint underneath is continuous.

Prints: the art's own water colour (mean over the cells the builder counts as
water), how many cells that is, and the largest contiguous rectangle a greedy
merge can produce -- because one big quad has no interior edges.

Usage: python -I tools/water_probe.py
"""
import numpy as np
from PIL import Image

ROOT = 'C:/Users/pc/gta-web'
art = Image.open(ROOT + '/godot/assets/world/hawkins_world.png').convert('RGB')
a = np.asarray(art).astype(np.int32)
H, W, _ = a.shape
WORLD_W, WORLD_D, TILE = 672.0, 384.0, 4.0
cols, rows = int(WORLD_W / TILE), int(WORLD_D / TILE)   # 168 x 96

# Godot's test (world_builder._is_water): b > 70, b-g > 18, b-r > 45.
cell = np.zeros((rows, cols), dtype=bool)
rgb = np.zeros((rows, cols, 3), dtype=np.int32)
for r in range(rows):
    for c in range(cols):
        u = int((c + 0.5) / cols * W)
        v = int((r + 0.5) / rows * H)
        px = a[v, u]
        rgb[r, c] = px
        cell[r, c] = (px[2] > 70) and (px[2] - px[1] > 18) and (px[2] - px[0] > 45)

n = int(cell.sum())
print('water cells: %d of %d (%.1f%% of the map)' % (n, rows * cols, 100.0 * n / (rows * cols)))
if n:
    m = rgb[cell].mean(axis=0)
    print('painted water, mean rgb (%.0f, %.0f, %.0f)' % (m[0], m[1], m[2]))
    print('  8-bit linear-ish albedo would be (%.2f, %.2f, %.2f)'
          % (m[0] / 255.0, m[1] / 255.0, m[2] / 255.0))

# Greedy rectangle merge, count the pieces it would take.
grid = cell.copy()
rects = 0
for r in range(rows):
    for c in range(cols):
        if not grid[r, c]:
            continue
        w = 1
        while c + w < cols and grid[r, c + w]:
            w += 1
        h = 1
        while r + h < rows and grid[r:r + h + 1, c:c + w].all():
            h += 1
        grid[r:r + h, c:c + w] = False
        rects += 1
print('greedy rectangle merge: %d quads (from %d cells)' % (rects, n))