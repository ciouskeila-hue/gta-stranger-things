"""What does a leaf atlas look like when it is minified?

The frame shows hard-edged green/black/white chevrons lying on the road in front
of the camera, which is what a leaf card looks like when its texture is sampled
below mip level 0 with no mip chain: one texel of the atlas becomes a flat
rectangle tens of centimetres wide, and the atlas's sharp green-on-transparent
edges turn into black-bordered stripes.

This prints, for every leaf texture the tree GLBs use:
  * the size, and whether it has alpha at all;
  * the mean colour at each mip level down to 16 px, computed the way the GPU
    would (box filter, alpha included);
  * the fraction of texels whose alpha lands between 0.04 and 0.5 at that level,
    because those are exactly what an alpha-scissor at 0.04 keeps and a scissor
    at 0.5 would cut.

Usage: python -I tools/leaf_mip.py
"""
import glob
import os

import numpy as np
from PIL import Image

ROOT = 'C:/Users/pc/gta-web'
PATTERNS = [
    ROOT + '/godot/assets/trees/*.png',
    ROOT + '/godot/assets/trees/*.jpg',
]

files = []
for p in PATTERNS:
    files.extend(sorted(glob.glob(p)))
if not files:
    print('no tree textures found')
    raise SystemExit(0)

for f in files:
    name = os.path.basename(f)
    if name.endswith('.orig.png') or name.endswith('.import'):
        continue
    im = Image.open(f).convert('RGBA')
    a = np.asarray(im).astype(np.float32) / 255.0
    has_alpha = bool((a[:, :, 3] < 0.99).any())
    print('%-52s %4dx%-4d alpha=%s' % (name, im.width, im.height, has_alpha))
    level = a
    for lv in range(6):
        h, w, _ = level.shape
        if w < 16:
            break
        rgb = level[:, :, :3]
        al = level[:, :, 3]
        m = (rgb.mean(axis=2) * al).sum() / max(1e-6, al.sum()) if has_alpha else rgb.mean()
        if has_alpha:
            frac = float(((al > 0.04) & (al < 0.5)).mean())
            print('   mip %d  %4dx%-4d  mean rgb %.2f  alpha p50 %.2f  ambiguous %.0f%%'
                  % (lv, w, h, m, float(np.median(al)), frac * 100))
        else:
            print('   mip %d  %4dx%-4d  mean rgb %.2f' % (lv, w, h, m))
        nh, nw = h // 2, w // 2
        if nh < 1 or nw < 1:
            break
        level = level[:nh * 2, :nw * 2].reshape(nh, 2, nw, 2, 4).mean(axis=(1, 3))