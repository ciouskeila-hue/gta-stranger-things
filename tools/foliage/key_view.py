"""Key a single source and render a large preview on checkerboard."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw  # noqa: E402

import lib_foliage as L  # noqa: E402

RAW = r"C:\Users\pc\gta-web\trees_raw"
WORK = os.path.join(RAW, "_work")


def checker(size, light=(120, 120, 126), dark=(60, 60, 64)):
    im = Image.new("RGB", size, dark)
    d = ImageDraw.Draw(im)
    for yy in range(0, size[1], 24):
        for xx in range(0, size[0], 24):
            if ((xx // 24) + (yy // 24)) % 2 == 0:
                d.rectangle([xx, yy, xx + 23, yy + 23], fill=light)
    return im


def show(name, path, kind, **kw):
    im = L.load_rgb(path)
    if max(im.size) > 1200:
        s = 1200 / max(im.size)
        im = im.resize((int(im.width * s), int(im.height * s)), L.LANC)
    bg = L.sample_bg(im)
    if kind == "dark":
        a = L.key_dark(im, **kw)
    elif kind == "objdark":
        a = L.key_object_dark(im, **kw)
    else:
        a = L.key_distance(im, bg, **kw)
    rgba = im.convert("RGBA")
    rgba.putalpha(a)
    rgba = L.decontaminate(rgba, bg)
    cov = L.coverage(rgba)
    canvas = checker(im.size)
    canvas.paste(im, (0, 0), a)
    out = os.path.join(WORK, f"key_{name}.png")
    canvas.save(out)
    print(f"{name}: bg={bg} cov={cov*100:.1f}% -> {out} {im.size}")


if __name__ == "__main__":
    which = sys.argv[1] if len(sys.argv) > 1 else "all"
    if which in ("all", "island"):
        show("island_leaves", os.path.join(RAW, r"island_tree_01\textures\island_tree_01_leaves_diff_1k.jpg"),
             "dark", lo=18, hi=62, close=3)
    if which in ("all", "islandb"):
        show("island_branches", os.path.join(RAW, r"island_tree_01\textures\island_tree_01_branches_diff_1k.jpg"),
             "dark", lo=30, hi=85, close=3)
    if which in ("all", "ts02"):
        show("ts02_leaves", os.path.join(RAW, r"tree_small_02\textures\tree_small_02_leaves_diff_1k.jpg"),
             "dark", lo=45, hi=100, close=3)