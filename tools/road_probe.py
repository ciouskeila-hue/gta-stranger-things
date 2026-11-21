"""Sample the atlas on the road ahead of the spawn point and compare with what
the render shows.

The street in the new frame is near-white where the atlas should hold grey
asphalt. Either the ground shader is washing the albedo out, or that street
really is painted pale and the earlier frames darkened it with fog. This picks
the road pixels by eye from measured coordinates and prints their RGB.

Usage: python -I tools/road_probe.py
"""
import numpy as np
from PIL import Image

P = 'C:/Users/pc/gta-web/godot/assets/world/hawkins_world.png'
im = Image.open(P).convert('RGB')
a = np.asarray(im)
H, W, _ = a.shape
PPM = 8.0
WX, WZ = 672.0, 384.0


def px(x, z):
    return int((x + WX / 2) * PPM), int((z + WZ / 2) * PPM)


print('atlas %dx%d' % (W, H))
pts = {
    'road 6 m ahead': (-104.0, -100.0),
    'road 12 m ahead': (-104.0, -94.0),
    'road 25 m ahead': (-104.0, -80.0),
    'verge right': (-90.0, -90.0),
    'grass right 20 m': (-70.0, -100.0),
    'house front left': (-112.0, -104.0),
}
for name, (x, z) in pts.items():
    cx, cy = px(x, z)
    patch = a[max(0, cy - 4):cy + 5, max(0, cx - 4):cx + 5].reshape(-1, 3)
    med = np.median(patch, axis=0).astype(int)
    print('%-18s atlas(%4d,%4d) median RGB %s  luma %.2f'
          % (name, cx, cy, tuple(med), med.mean() / 255.0))

# Global distribution: how bright is the whole atlas?
lum = (0.2126 * a[:, :, 0] + 0.7152 * a[:, :, 1] + 0.0722 * a[:, :, 2]) / 255.0
print('atlas luminance p50 %.2f p90 %.2f p99 %.2f  frac>0.70: %.3f'
      % (np.percentile(lum, 50), np.percentile(lum, 90),
         np.percentile(lum, 99), float((lum > 0.70).mean())))