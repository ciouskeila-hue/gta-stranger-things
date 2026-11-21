"""Simulate the GPU mip chain of each foliage atlas, the way Godot builds it:
box-filter downsample over RGBA with no alpha-weighted RGB, then the alpha
scissor is applied at sampling time.

Two numbers matter per mip level:
  survive%  = fraction of texels whose alpha clears the 0.04 scissor
  darkRGB%  = among survivors, fraction whose RGB is near-black

If a distant mip keeps only ~50% of its texels but those texels are near-black
(leaf green averaged with a black transparent background), the leaf card
renders as a dark opaque blob with a hard rectangular silhouette - the "cube".
"""
import os

import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
SCISSOR = 0.04


def mip(img):
    h, w = img.shape[:2]
    if h < 2 or w < 2:
        return None
    h2, w2 = max(1, h // 2), max(1, w // 2)
    # Godot/GPU box filter: simple 2x2 average, unweighted.
    a = img[:h2 * 2, :w2 * 2].astype(np.float32)
    return a.reshape(h2, 2, w2, 2, 4).mean(axis=(1, 3))


def main():
    names = [f for f in sorted(os.listdir(OUT))
             if f.endswith(".png") and "__" in f
             and any(k in f for k in ("foliage", "leaves", "twig"))]
    print("%-38s %-5s %-8s %-9s %-9s %-9s"
          % ("atlas", "mip", "size", "survive%", "darkRGB%", "meanLum"))
    for f in names:
        im = Image.open(os.path.join(OUT, f)).convert("RGBA")
        arr = np.asarray(im, dtype=np.float32)
        # Report mip 0, 2 and the level where the card stops surviving.
        lvl = 0
        while True:
            h, w = arr.shape[:2]
            alpha = arr[:, :, 3] / 255.0
            surv = alpha > SCISSOR
            n = int(surv.sum())
            if n == 0:
                print("%-38s %-5d %-8s   (no survivors)" % (f[:38], lvl, "%dx%d" % (w, h)))
                break
            rgb = arr[:, :, :3][surv]
            lum = (0.2126 * rgb[:, 0] + 0.7152 * rgb[:, 1] + 0.0722 * rgb[:, 2]) / 255.0
            dark = float((lum < 0.16).mean())
            if lvl in (0, 2, 3, 4, 5) or dark > 0.5:
                print("%-38s %-5d %-8s %-9.1f %-9.1f %-9.1f"
                      % (f[:38], lvl, "%dx%d" % (w, h),
                         100.0 * surv.mean(), 100.0 * dark, 255.0 * lum.mean()))
            nxt = mip(arr)
            if nxt is None:
                break
            arr = nxt
            lvl += 1
            if lvl > 9:
                break
        print()


if __name__ == "__main__":
    main()