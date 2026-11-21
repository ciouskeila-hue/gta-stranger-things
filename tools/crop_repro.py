"""Exact-rect crops of the repro frame next to the same rect from the shipped
frame, so a defect can be attributed to a specific tree.
"""
import os
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "crops")
os.makedirs(OUT, exist_ok=True)

PAIRS = [
    (r"C:\Users\pc\Desktop\hawkins_01_street.png", "orig01"),
    (r"C:\Users\pc\gta-web\godot\shots\trees\repro_01.png", "repro01"),
]
RECT = (1240, 260, 1500, 620)


def main():
    for p, tag in PAIRS:
        im = Image.open(p).convert("RGB")
        c = im.crop(RECT)
        c = c.resize((c.width * 4, c.height * 4), Image.NEAREST)
        c.save(os.path.join(OUT, tag + "_rect.png"))
        a = np.asarray(Image.open(p).convert("RGB"), dtype=np.int16)
        # Greenness + darkness in the rect.
        r = a[RECT[1]:RECT[3], RECT[0]:RECT[2]]
        g = (r[:, :, 1] > r[:, :, 0] + 8) & (r[:, :, 1] > r[:, :, 2] + 8)
        lum = 0.2126 * r[:, :, 0] + 0.7152 * r[:, :, 1] + 0.0722 * r[:, :, 2]
        print("%-8s rect green=%.1f%%  meanLum=%.1f  dark(<60)=%.1f%%" % (
            tag, 100.0 * g.mean(), float(lum.mean()),
            100.0 * float((lum < 60).mean())))
    print("wrote", sorted(os.listdir(OUT)))


if __name__ == "__main__":
    main()