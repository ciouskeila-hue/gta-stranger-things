"""Show the new auto-keyer on every candidate source, on checkerboard."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

import cutout as Q  # noqa: E402

RAW = r"C:\Users\pc\gta-web\trees_raw"
WORK = os.path.join(RAW, "_work")

TESTS = [
    ("oak_pal", r"_commons\oak_palustris.jpg", dict(close=9, opening=3)),
    ("oak_pal2", r"_commons\oak_palustris2.jpg", dict(close=9, opening=3)),
    ("oak_mont", r"_commons\oak_montana.jpg", dict(close=9, opening=3)),
    ("maple_vent", r"_commons\maple_green_venation.jpg", dict(close=7, opening=3)),
    ("maple_leaves", r"_commons\maple_leaves.jpg", dict(close=7, opening=3)),
    ("maple_sky", r"_commons\maple_green_auburn.jpg", dict(close=7, opening=3)),
    ("herb_ulmus", r"_commons\herb_ulmus.jpg", dict(close=9, opening=3)),
    ("herb_betula", r"_commons\herb_betula.jpg", dict(close=9, opening=3)),
    ("birch_branch", r"_commons\branch_white.jpg", dict(close=7, opening=3)),
    ("birch_river", r"_commons\birch_river.jpg", dict(close=5, opening=3)),
    ("elm_princ", r"_commons\elm_princeton.jpg", dict(close=5, opening=3)),
    ("elm_leaf", r"_commons\ulmus_americana_leaf.jpg", dict(close=5, opening=3)),
    ("pine", r"_commons\pine_strobus.jpg", dict(close=5, opening=3)),
    ("spruce", r"_commons\spruce_pungens.jpg", dict(close=5, opening=3)),
    ("bare", r"_commons\bare_tree.jpg", dict(close=5, opening=3)),
    ("island_leaves", r"island_tree_01\textures\island_tree_01_leaves_diff_1k.jpg",
     dict(close=3, opening=3)),
    ("ts02_leaves", r"tree_small_02\textures\tree_small_02_leaves_diff_1k.jpg",
     dict(close=3, opening=3)),
    ("shrub01", r"shrub_01\textures\shrub_01_diff_1k.jpg", dict(close=3, opening=3)),
]

TILE = 340
font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 13)
cols = 5
rows = (len(TESTS) + cols - 1) // cols
sheet = Image.new("RGB", (cols * TILE, rows * (TILE + 24)), (95, 95, 100))
D = ImageDraw.Draw(sheet)


def checker(size):
    im = Image.new("RGB", size, (48, 48, 52))
    d = ImageDraw.Draw(im)
    for yy in range(0, size[1], 18):
        for xx in range(0, size[0], 18):
            if ((xx // 18) + (yy // 18)) % 2 == 0:
                d.rectangle([xx, yy, xx + 17, yy + 17], fill=(120, 120, 128))
    return im


for i, (name, rel, kw) in enumerate(TESTS):
    p = os.path.join(RAW, rel)
    im = Image.open(p).convert("RGB")
    if max(im.size) > 1100:
        s = 1100 / max(im.size)
        im = im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS)
    pal = Q.border_palette(im)
    a = Q.key_auto(im, pal, **kw)
    rgba = im.convert("RGBA")
    rgba.putalpha(a)
    # decontaminate against the dominant bg colour
    dom = max(pal, key=lambda c: sum(c))
    rgba = Q.decontaminate(rgba, pal[0])
    cov = Q.coverage(rgba)
    print(f"{name}: pal={pal} cov={cov*100:.1f}%")

    th = im.copy()
    th.thumbnail((TILE - 10, TILE - 10), Image.LANCZOS)
    chk = checker(th.size)
    chk.paste(th, (0, 0), a.resize(th.size, Image.LANCZOS))
    cx = (i % cols) * TILE
    cy = (i // cols) * (TILE + 24)
    sheet.paste(chk, (cx + (TILE - th.width) // 2, cy + (TILE - th.height) // 2))
    D.text((cx + 3, cy + TILE + 3), f"{name} {cov*100:.0f}%", fill=(255, 255, 255), font=font)

out = os.path.join(WORK, "diag_cut.png")
sheet.save(out)
print("->", out, sheet.size)