"""Render candidate mattes for the fir twig atlas over a sky colour, side by side.

A number cannot tell whether a matte eats the sprig tips; the picture can. Three
rules are compared on the same sheet, each composited over the game's own sky
colour, and the right one is the one whose needles survive at full opacity while
the olive wash goes transparent.

Usage: python -I tools/fir_candidates.py <out.png>
"""
import sys

import numpy as np
from PIL import Image

P = 'C:/Users/pc/gta-web/godot/assets/trees/fir_tree_fir_tree_01_twig_diff_1k.orig.png'
SKY = np.array([0.72, 0.78, 0.80], np.float32)

im = Image.open(P).convert('RGB')
rgb = np.asarray(im).astype(np.float32)
lum = (0.2126 * rgb[:, :, 0] + 0.7152 * rgb[:, :, 1] + 0.0722 * rgb[:, :, 2]) / 255.0
wash = np.array([104.0, 122.0, 64.0])
dist = np.sqrt(((rgb - wash) ** 2).sum(axis=2))


def smooth(x):
    return np.clip(x, 0.0, 1.0) ** 1.0


cands = {
    # 1. hard luminance cut at 0.42 (73% kept) with a 0.06 ramp
    'lum042': smooth((0.42 - lum) / 0.06),
    # 2. luminance cut at 0.36 (56% kept)
    'lum036': smooth((0.36 - lum) / 0.06),
    # 3. colour distance to the wash, ramp 40..70 px
    'dist40': smooth((dist - 40.0) / 30.0),
    # 4. combined: keep where darker OR clearly off-wash
    'both': np.maximum(smooth((0.40 - lum) / 0.05), smooth((dist - 45.0) / 30.0)),
}

out = sys.argv[1] if len(sys.argv) > 1 else 'tools/out/fir_cands.png'
tiles = []
for name, a in cands.items():
    comp = rgb / 255.0 * a[:, :, None] + SKY[None, None, :] * (1.0 - a[:, :, None])
    tiles.append((name, np.clip(comp * 255, 0, 255).astype(np.uint8)))
    print('%-8s kept %.3f' % (name, float((a > 0.5).mean())))

half = 512
sheet = np.zeros((half * 2, half * 2, 3), np.uint8)
for i, (name, t) in enumerate(tiles):
    small = np.asarray(Image.fromarray(t).resize((half, half), Image.LANCZOS))
    y, x = divmod(i, 2)
    sheet[y * half:(y + 1) * half, x * half:(x + 1) * half] = small
Image.fromarray(sheet).save(out)
print('wrote', out, 'order:', list(cands.keys()))