"""Give the two foliage atlases the alpha channel their glTF materials assume.

Measured, not guessed: both leaf textures are PNG colortype 2 (RGB, no alpha),
so alphaMode=MASK has nothing to cut and every card draws its whole quad
opaquely - which is why the forest reads as olive-dark shards on bare sticks.

The two atlases need different mattes, and the difference is in the files:

  * tree_broad's leaves: 42.7% of the image is EXACT (0,0,0) black. A plain
    black key is exact there; nothing else in the sheet is that dark.
  * fir_tree's twigs: there is no black at all - the background is a mottled
    olive wash around (104,122,64) with luminance ~0.43, and the needle sprigs
    are darker (p25 ~0.29). So the matte is "how much darker than the local
    background", with the background estimated by a large blur. A colour
    distance key cannot work here because the leaves and the wash are the same
    hue.

Alpha is written into a copy of the PNG and the glTF materials are pointed at
it. The source PNGs are left untouched so this is repeatable.

Usage: python -I tools/leaf_alpha.py
"""
import os

import numpy as np
from PIL import Image, ImageFilter

ROOT = 'C:/Users/pc/gta-web/godot/assets/trees'

FIR = os.path.join(ROOT, 'fir_tree_fir_tree_01_twig_diff_1k.png')
BROAD = os.path.join(ROOT, 'tree_broad_tree_small_02_leaves_diff_1k.png')
FIR_OUT = os.path.join(ROOT, 'fir_tree_fir_tree_01_twig_alpha_1k.png')
BROAD_OUT = os.path.join(ROOT, 'tree_broad_tree_small_02_leaves_alpha_1k.png')


def save_alpha(src, dst, alpha):
    im = Image.open(src).convert('RGB')
    a = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    out = im.copy()
    out.putalpha(Image.fromarray(a, 'L'))
    out.save(dst)
    holes = float((a < 26).mean())
    print('%-58s %s  transparent %.1f%%'
          % (os.path.basename(dst), out.mode, holes * 100.0))
    return out


def broad_matte():
    a = np.asarray(Image.open(BROAD).convert('RGB')).astype(np.float32)
    mx = a.max(axis=2)
    # Exact black key with a small soft edge, so anti-aliased leaf outlines do
    # not keep a black fringe.
    alpha = np.clip((mx - 6.0) / 26.0, 0.0, 1.0)
    print('broad: black share %.3f  kept %.3f'
          % (float((mx <= 6.0).mean()), float((alpha > 0.5).mean())))
    return alpha


def fir_matte():
    a = np.asarray(Image.open(FIR).convert('RGB')).astype(np.float32)
    lum = (0.2126 * a[:, :, 0] + 0.7152 * a[:, :, 1] + 0.0722 * a[:, :, 2]) / 255.0
    # Neither test alone works on this sheet, and both failures were measured:
    #
    #   * colour distance to the wash alone keeps 27.8% and, composited over the
    #     sky (tools/fir_candidates.py), comes out essentially empty - the
    #     needle interiors are the same olive as the wash, only their outlines
    #     differ;
    #   * a luminance cut alone keeps 65% and leaves the whole olive wash in,
    #     which is the green veil the first attempt painted over the tree.
    #
    # So: keep a pixel if it is EITHER clearly darker than the wash OR clearly
    # off the wash colour. That is the "both" panel of the same comparison, and
    # it is the only one where the needle sprays survive whole.
    wash = np.array([104.0, 122.0, 64.0])
    d = np.sqrt(((a - wash) ** 2).sum(axis=2))
    dark = np.clip((0.40 - lum) / 0.05, 0.0, 1.0)
    off = np.clip((d - 45.0) / 30.0, 0.0, 1.0)
    alpha = np.maximum(dark, off)
    print('fir: kept %.3f' % float((alpha > 0.5).mean()))
    return alpha


save_alpha(BROAD, BROAD_OUT, broad_matte())
save_alpha(FIR, FIR_OUT, fir_matte())