"""Compare the checker period in the Blender hero render and the Godot shot.

Both images come from the same hero_cam, so a scanline across the floor in the
near field should show the SAME number of checker cells if the bake is faithful.
Reported as pixels per cell, which is camera-independent within one image only,
hence the second number: cell count across the whole scanline.

    python -I compare_checker.py <hero.png> <shot.png>
"""

import sys

import numpy as np
from PIL import Image


def cells_on_row(path, frac_y, x0_frac=0.05, x1_frac=0.95):
    im = np.asarray(Image.open(path).convert("RGB")).astype(np.int32)
    h, w, _ = im.shape
    y = int(h * frac_y)
    # The floor's two colours are teal and purple: red-minus-green separates
    # them even though their luminance is almost identical.
    line = im[y, int(w * x0_frac):int(w * x1_frac), 0] - \
        im[y, int(w * x0_frac):int(w * x1_frac), 1]
    lo, hi = np.percentile(line, 2), np.percentile(line, 98)
    if hi - lo < 4:
        return None
    thr = (lo + hi) / 2.0
    b = line > thr
    trans = int(np.count_nonzero(np.diff(b.astype(int))))
    return {
        "y": y,
        "cells": trans,
        "px_per_cell": len(line) / float(trans) if trans else None,
        "contrast": hi - lo,
    }


def main(hero, shot):
    for frac in (0.95, 0.90, 0.85, 0.75):
        a = cells_on_row(hero, frac)
        b = cells_on_row(shot, frac)
        print("row %.0f%%  hero=%s" % (frac * 100, a))
        print("          shot=%s" % b)
        if a and b and a["px_per_cell"] and b["px_per_cell"]:
            print("          ratio shot/hero = %.3f" % (
                b["px_per_cell"] / a["px_per_cell"]))
        print()


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])