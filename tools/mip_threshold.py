"""Pick the alpha-scissor threshold per species, from measurement.

Ground truth is taken at mip 0: a texel is LEAF if alpha > 0.5, BACKGROUND
otherwise. Then, at every coarser mip, for each candidate threshold we report:
  bg_survive%  background texels that still pass -> these paint the card's
               rectangular margin, i.e. they are what turns a leaf card into a
               green/dark box
  leaf_keep%   true leaf texels that still pass -> holes in the canopy
The useful threshold keeps leaf_keep high while bg_survive falls fast.
"""
import os

import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
THRESHOLDS = [0.04, 0.08, 0.12, 0.2, 0.3, 0.45, 0.6, 0.75]


def mip_down(a):
    h, w = a.shape[:2]
    if h < 2 or w < 2:
        return None
    h2, w2 = max(1, h // 2), max(1, w // 2)
    b = a[:h2 * 2, :w2 * 2].astype(np.float32)
    return b.reshape(h2, 2, w2, 2, 4).mean(axis=(1, 3))


def resize_mask(mask, h, w):
    im = Image.fromarray((mask * 255).astype(np.uint8), "L").resize((w, h), Image.NEAREST)
    return np.asarray(im) > 127


def main():
    names = ["fir_sapling", "fir_medium", "pine_tall", "oak_large", "elm_medium",
             "pine_sapling", "shrub_groundcover", "shrub_small", "shrub_bush",
             "oak_medium", "oak_young"]
    for nm in names:
        p = os.path.join(OUT, nm + "__foliage.png")
        if not os.path.exists(p):
            continue
        arr = np.asarray(Image.open(p).convert("RGBA"), dtype=np.float32)
        leaf0 = arr[:, :, 3] / 255.0 > 0.5
        print("== %s  leaf@mip0=%.1f%%" % (nm, 100 * leaf0.mean()))
        print("   %-6s %-9s %s" % ("mip", "size", "  ".join("t%.2f" % t for t in THRESHOLDS)))
        lvl = 0
        cur = arr
        while True:
            h, w = cur.shape[:2]
            alpha = cur[:, :, 3] / 255.0
            leaf = resize_mask(leaf0, h, w) if lvl > 0 else leaf0
            bg = ~leaf
            if bg.sum() == 0 or leaf.sum() == 0:
                break
            deltas = []
            for t in THRESHOLDS:
                s = alpha > t
                bg_s = 100.0 * s[bg].mean()
                leaf_k = 100.0 * s[leaf].mean()
                deltas.append("%2.0f/%2.0f" % (bg_s, leaf_k))
            if lvl <= 6:
                print("   %-6d %-9s %s" % (lvl, "%dx%d" % (w, h), "  ".join(deltas)))
            cur = mip_down(cur)
            if cur is None:
                break
            lvl += 1
        print("   (cells are bg_survive%/leaf_keep%)")
        print()


if __name__ == "__main__":
    main()