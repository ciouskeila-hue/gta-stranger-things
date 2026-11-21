"""Probe source stats: background colour, near-black fraction, corner pixels."""
import os
import sys
from collections import Counter

from PIL import Image, ImageStat

RAW = r"C:\Users\pc\gta-web\trees_raw"
FILES = [
    r"shrub_01\textures\shrub_01_diff_1k.jpg",
    r"shrub_02\textures\shrub_02_diff_1k.jpg",
    r"shrub_04\textures\shrub_04_diff_1k.jpg",
    r"tree_small_02\textures\tree_small_02_leaves_diff_1k.jpg",
    r"tree_small_02\textures\tree_small_02_branch_diff_1k.jpg",
    r"island_tree_01\textures\island_tree_01_leaves_diff_1k.jpg",
    r"fir_tree_01\textures\fir_tree_01_twig_diff_1k.jpg",
    r"_commons\pine_strobus.jpg",
    r"_commons\spruce_pungens.jpg",
    r"_commons\ulmus_americana_leaf.jpg",
    r"_commons\birch_river.jpg",
    r"_commons\elm_princeton.jpg",
    r"_commons\generic_leaves.jpg",
    r"_commons\branch_white.jpg",
    r"_commons\bare_tree.jpg",
]

for rel in FILES:
    p = os.path.join(RAW, rel)
    if not os.path.exists(p):
        print(rel, "MISSING")
        continue
    im = Image.open(p).convert("RGB")
    w, h = im.size
    small = im.resize((160, 160))
    px = list(small.getdata())
    lum = [max(r, g, b) for r, g, b in px]
    nb = sum(1 for v in lum if v < 30) / len(lum)
    corners = [im.getpixel((2, 2)), im.getpixel((w - 3, 2)),
               im.getpixel((2, h - 3)), im.getpixel((w - 3, h - 3))]
    med = ImageStat.Stat(im).median
    print(f"{rel}\n   size={im.size} near_black={nb*100:.1f}% corners={corners} median={tuple(int(v) for v in med)}")
