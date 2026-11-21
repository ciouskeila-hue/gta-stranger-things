"""For each foliage atlas, measure the RGB of FULLY TRANSPARENT pixels.

Mipmaps average RGB across the whole image without regard to alpha. If the
transparent background is black, a distant mip turns the entire leaf card into
a dark green-brown rectangle with a hard quad silhouette - exactly the "cube"
seen in the town frames. If the background RGB is leaf-coloured (alpha bleeding
was applied), the mip stays green and the card still reads as foliage.
"""
import os
import sys

import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")


def main():
    print("%-40s %-6s %-7s %-16s %-16s %-6s" % (
        "atlas", "clear%", "aP50", "RGB@alpha<0.1", "RGB@alpha>0.9", "dark"))
    for f in sorted(os.listdir(OUT)):
        if not f.endswith(".png") or "__" not in f:
            continue
        if not any(k in f for k in ("foliage", "leaves", "twig")):
            continue
        im = Image.open(os.path.join(OUT, f)).convert("RGBA")
        a = np.asarray(im, dtype=np.float32)
        alpha = a[:, :, 3] / 255.0
        rgb = a[:, :, :3]
        clear = alpha < 0.1
        opq = alpha > 0.9
        if clear.sum() == 0:
            continue
        c_rgb = rgb[clear].mean(axis=0)
        o_rgb = rgb[opq].mean(axis=0) if opq.sum() else np.zeros(3)
        # "dark" = transparent pixels whose RGB luminance is under 0.12, i.e.
        # the background was authored black rather than bled.
        lum = 0.2126 * c_rgb[0] + 0.7152 * c_rgb[1] + 0.0722 * c_rgb[2]
        print("%-40s %-6.1f %-7.2f (%3.0f,%3.0f,%3.0f)   (%3.0f,%3.0f,%3.0f)   %-6.3f"
              % (f[:40], 100.0 * clear.mean(),
                 float(np.median(alpha)), c_rgb[0], c_rgb[1], c_rgb[2],
                 o_rgb[0], o_rgb[1], o_rgb[2], lum / 255.0))


if __name__ == "__main__":
    main()