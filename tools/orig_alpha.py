"""Compare the RGB atlas embedded in the two original trees against the external
*_alpha_1k.png / *_diff_1k.png that ships beside them. If the external file is a
proper cutout, those two species can be repaired by pointing the material at it -
without regenerating anything.
"""
import os

import numpy as np
from PIL import Image

BASE = r"C:\Users\pc\gta-web\godot\assets\trees"
PAIRS = [
    ("fir_tree", "fir_tree_fir_tree_01_twig_diff_1k.png",
     "fir_tree_fir_tree_01_twig_alpha_1k.png"),
    ("tree_broad", "tree_broad_tree_small_02_leaves_diff_1k.png",
     "tree_broad_tree_small_02_leaves_alpha_1k.png"),
]


def stats(p):
    a = np.asarray(Image.open(p).convert("RGBA"), dtype=np.float32)
    al = a[:, :, 3] / 255.0
    rgb = a[:, :, :3] / 255.0
    return {
        "size": "%dx%d" % (a.shape[1], a.shape[0]),
        "clear%": 100.0 * float((al < 0.1).mean()),
        "p50": float(np.median(al)),
        "opaquegreen%": 100.0 * float(((rgb[:, :, 1] > rgb[:, :, 0] + 10 / 255)
                                       & (rgb[:, :, 1] > rgb[:, :, 2] + 10 / 255)
                                       & (al > 0.9)).mean()),
    }


for name, ext, alpha in PAIRS:
    print("== %s" % name)
    for label, fn in (("embedded->external", ext), ("alpha png", alpha)):
        p = os.path.join(BASE, fn)
        if not os.path.exists(p):
            print("   %-20s MISSING %s" % (label, fn))
            continue
        s = stats(p)
        print("   %-20s %-8s clear=%5.1f%% p50=%.2f opqGreen=%5.1f%%"
              % (label, s["size"], s["clear%"], s["p50"], s["opaquegreen%"]))