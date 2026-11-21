"""Crop the suspect rect out of each attribution render and print a greenness
metric, so the species responsible can be read off numerically as well as seen.
"""
import os

import numpy as np
from PIL import Image

BASE = r"C:\Users\pc\gta-web\godot\shots\trees"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "crops")
os.makedirs(OUT, exist_ok=True)
RECT = (1240, 260, 1500, 620)
TAGS = ["attrib_a_all", "attrib_b_no_firsapling", "attrib_c_no_fir",
        "attrib_d_only_firsapling"]


def main():
    for tag in TAGS:
        p = os.path.join(BASE, tag + ".png")
        if not os.path.exists(p):
            print("missing", tag)
            continue
        im = Image.open(p).convert("RGB")
        c = im.crop(RECT)
        c.resize((c.width * 3, c.height * 3), Image.NEAREST).save(
            os.path.join(OUT, tag + "_rect.png"))
        a = np.asarray(c, dtype=np.int16)
        g = (a[:, :, 1] > a[:, :, 0] + 8) & (a[:, :, 1] > a[:, :, 2] + 8)
        lum = 0.2126 * a[:, :, 0] + 0.7152 * a[:, :, 1] + 0.0722 * a[:, :, 2]
        sky = lum > 190
        # Fraction of the rect that is neither sky nor building: the tree.
        print("%-28s green=%5.1f%%  dark=%5.1f%%  nonSky=%5.1f%%"
              % (tag, 100 * g.mean(), 100 * float((lum < 60).mean()),
                 100 * float((~sky).mean())))


if __name__ == "__main__":
    main()