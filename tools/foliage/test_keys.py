"""Key every candidate source and print coverage + save a visual check sheet."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

import lib_foliage as L  # noqa: E402

RAW = r"C:\Users\pc\gta-web\trees_raw"
WORK = os.path.join(RAW, "_work")
os.makedirs(WORK, exist_ok=True)

# (label, path, keyer, kwargs)
TESTS = [
    ("oak_white", r"_commons\oak_palustris.jpg", "dist", dict(close=9, opening=3, feather=1.0)),
    ("oak_4leaves", r"_commons\quercus_4leaves.jpg", "dist", dict(close=9)),
    ("maple_sky", r"_commons\maple_green_auburn.jpg", "dist", dict(close=7)),
    ("maple_venation", r"_commons\maple_green_venation.jpg", "dist", dict(close=7)),
    ("maple_sugar_red", r"_commons\quercus_alba_leaf.jpg", "dist", dict(close=5)),
    ("elm_princeton", r"_commons\elm_princeton.jpg", "dist", dict(close=5)),
    ("elm_003", r"_commons\elm_princeton_003.jpg", "dist", dict(close=5)),
    ("elm_002", r"_commons\elm_princeton_002.jpg", "dist", dict(close=5)),
    ("birch_blue", r"_commons\birch_river.jpg", "dist", dict(close=5)),
    ("pine_white", r"_commons\pine_strobus.jpg", "dist", dict(close=7)),
    ("spruce_black", r"_commons\spruce_pungens.jpg", "dist", dict(close=7)),
    ("spruce_blue114", r"_commons\spruce_blue114.jpg", "dark", dict(lo=22, hi=64)),
    ("branch_white_oak", r"_commons\branch_white.jpg", "dist", dict(close=9)),
    ("generic_leaves", r"_commons\generic_leaves.jpg", "dist", dict(close=9)),
    ("bare_sky", r"_commons\bare_tree.jpg", "dist", dict(close=5)),
    ("budding_sky", r"_commons\budding_tree.png", "dist", dict(close=5)),
    ("ph_pine_twig", r"_pine_sapling\twig_diff_2k.jpg", "dist", dict(close=7)),
    ("ph_fir_twig", r"_fir_sapling\twigs_diff_2k.jpg", "dist", dict(close=7)),
    ("shrub01", r"shrub_01\textures\shrub_01_diff_1k.jpg", "dark", dict(lo=20, hi=60)),
    ("tree_small_leaves", r"tree_small_02\textures\tree_small_02_leaves_diff_1k.jpg", "dark", dict(lo=20, hi=60)),
]

TILE = 340
font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 13)
cols = 5
rows = (len(TESTS) + cols - 1) // cols
sheet = Image.new("RGB", (cols * TILE, rows * (TILE + 26)), (90, 90, 96))
draw = ImageDraw.Draw(sheet)
report = []

for i, (name, rel, kind, kw) in enumerate(TESTS):
    path = os.path.join(RAW, rel)
    if not os.path.exists(path):
        report.append(f"{name}: MISSING")
        continue
    im = L.load_rgb(path)
    if max(im.size) > 1400:
        s = 1400 / max(im.size)
        im = im.resize((int(im.width * s), int(im.height * s)), L.LANC)
    bg = L.sample_bg(im)
    if kind == "dist":
        a = L.key_distance(im, bg, **kw)
    else:
        a = L.key_dark(im, **kw)
    rgba = im.convert("RGBA")
    rgba.putalpha(a)
    cov = L.coverage(rgba)
    report.append(f"{name}: bg={bg} cov={cov*100:.1f}% size={im.size}")

    prev = im.copy()
    prev.thumbnail((TILE - 8, TILE - 8), L.LANC)
    cx = (i % cols) * TILE
    cy = (i // cols) * (TILE + 26)
    # checker to show alpha
    chk = Image.new("RGB", prev.size, (40, 40, 40))
    d2 = ImageDraw.Draw(chk)
    for yy in range(0, prev.height, 16):
        for xx in range(0, prev.width, 16):
            if ((xx // 16) + (yy // 16)) % 2 == 0:
                d2.rectangle([xx, yy, xx + 15, yy + 15], fill=(150, 150, 150))
    small_a = a.resize(prev.size, L.LANC)
    chk.paste(prev, (0, 0), small_a)
    sheet.paste(chk, (cx + (TILE - prev.width) // 2, cy + (TILE - prev.height) // 2))
    draw.text((cx + 3, cy + TILE + 2), f"{name} {cov*100:.0f}%", fill=(255, 255, 255), font=font)

out = os.path.join(WORK, "key_tests.png")
sheet.save(out)
print("\n".join(report))
print("sheet:", out, sheet.size)
