"""Composite each foliage atlas over magenta so the ALPHA shape is visible, and
also dump its mip-3 level. Transparent = magenta; opaque = its own RGB.
"""
import os
import sys

import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
DST = os.path.join(OUT, "alpha")
os.makedirs(DST, exist_ok=True)

NAMES = sys.argv[1:] or ["fir_sapling", "fir_medium", "pine_tall", "oak_medium",
                         "elm_medium", "shrub_bush"]


def over_magenta(im):
    a = np.asarray(im.convert("RGBA"), dtype=np.float32)
    al = a[:, :, 3:4] / 255.0
    mag = np.array([255.0, 0.0, 255.0], dtype=np.float32)
    rgb = a[:, :, :3] * al + mag * (1.0 - al)
    return Image.fromarray(rgb.astype(np.uint8), "RGB")


def main():
    for nm in NAMES:
        p = os.path.join(OUT, nm + "__foliage.png")
        if not os.path.exists(p):
            print("missing", p)
            continue
        im = Image.open(p)
        over_magenta(im).save(os.path.join(DST, nm + "_alpha.png"))
        # mip 3
        cur = im.convert("RGBA")
        for _ in range(3):
            cur = cur.reduce(2)
        over_magenta(cur).resize((512, 512), Image.NEAREST).save(
            os.path.join(DST, nm + "_mip3.png"))
        print("wrote", nm)


if __name__ == "__main__":
    main()