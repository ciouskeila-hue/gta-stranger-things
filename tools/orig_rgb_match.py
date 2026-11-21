"""Does the external alpha PNG of the two original trees carry the SAME RGB as
the RGB atlas embedded in the GLB? If yes, repointing the material at the
external file is a pixel-safe repair: nothing but alpha changes.
"""
import io
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tree_alpha as T  # noqa: E402

BASE = T.DEFAULT_DIR
CASES = [
    ("fir_tree", "fir_tree_01_twig_diff_1k", "fir_tree_fir_tree_01_twig_diff_1k.png"),
    ("tree_broad", "tree_small_02_leaves_diff_1k", "tree_broad_tree_small_02_leaves_diff_1k.png"),
]

for glb, imname, ext in CASES:
    gltf, binchunk = T.read_glb(os.path.join(BASE, glb + ".glb"))
    emb = None
    for ii, img in enumerate(gltf.get("images", [])):
        if img.get("name") == imname:
            raw, _ = T.image_bytes(gltf, binchunk, ii)
            emb = np.asarray(Image.open(io.BytesIO(raw)).convert("RGB"), dtype=np.int16)
    extp = os.path.join(BASE, ext)
    if emb is None or not os.path.exists(extp):
        print("!! %s: missing embedded or external" % glb)
        continue
    a = np.asarray(Image.open(extp).convert("RGB"), dtype=np.int16)
    if a.shape != emb.shape:
        print("!! %s: size differs %s vs %s" % (glb, emb.shape, a.shape))
        continue
    d = np.abs(a - emb)
    print("%-12s %s  mean|dRGB|=%.2f  max=%d  pixels differing >8: %.2f%%"
          % (glb, ext, d.mean(), d.max(), 100.0 * float((d.max(axis=2) > 8).mean())))