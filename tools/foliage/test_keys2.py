"""Second keying pass: dark-background sources + alpha inspection."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

import lib_foliage as L  # noqa: E402

RAW = r"C:\Users\pc\gta-web\trees_raw"
WORK = os.path.join(RAW, "_work")

for rel in [r"_commons\elm_aurea.png", r"_commons\acer_saccharum_cc0.png",
            r"_commons\budding_tree.png", r"_pine_sapling\twig_alpha_2k.png"]:
    im = Image.open(os.path.join(RAW, rel))
    print(rel, im.mode, im.size, "bands:", im.getbands(),
          "has_alpha:", "A" in im.getbands(),
          "transparency_info:", bool(im.info.get("transparency")))

TESTS = [
    ("pine_strobus dark", r"_commons\pine_strobus.jpg", "dark", dict(lo=42, hi=95, close=5)),
    ("spruce_pungens dark", r"_commons\spruce_pungens.jpg", "dark", dict(lo=30, hi=78, close=5)),
    ("ulmus_leaf dark", r"_commons\ulmus_americana_leaf.jpg", "dark", dict(lo=55, hi=110, close=5)),
    ("elm_aurea dark", r"_commons\elm_aurea.png", "dark", dict(lo=30, hi=80, close=5)),
    ("shr01 dark", r"shrub_01\textures\shrub_01_diff_1k.jpg", "dark", dict(lo=18, hi=55, close=5)),
    ("shr02 dark", r"shrub_02\textures\shrub_02_diff_1k.jpg", "dark", dict(lo=30, hi=80, close=5)),
    ("shr04 dark", r"shrub_04\textures\shrub_04_diff_1k.jpg", "dark", dict(lo=30, hi=80, close=5)),
    ("ts02_leaves dark", r"tree_small_02\textures\tree_small_02_leaves_diff_1k.jpg", "dark", dict(lo=40, hi=95, close=5)),
    ("ph_pine_twig dark", r"_pine_sapling\twig_diff_2k.jpg", "dark", dict(lo=40, hi=100, close=5)),
    ("ph_fir_twig dark", r"_fir_sapling\twigs_diff_2k.jpg", "dark", dict(lo=45, hi=110, close=5)),
    ("bare_tree dark", r"_commons\bare_tree.jpg", "objdark", dict(lo=95, hi=170, close=5)),
    ("budding dark", r"_commons\budding_tree.png", "objdark", dict(lo=110, hi=185, close=5)),
    ("island_branches dark", r"island_tree_01\textures\island_tree_01_branches_diff_1k.jpg", "dark", dict(lo=30, hi=80, close=5)),
]

TILE = 340
font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 13)
cols = 5
rows = (len(TESTS) + cols - 1) // cols
sheet = Image.new("RGB", (cols * TILE, rows * (TILE + 26)), (90, 90, 96))
draw = ImageDraw.Draw(sheet)

for i, (name, rel, kind, kw) in enumerate(TESTS):
    path = os.path.join(RAW, rel)
    im = L.load_rgb(path)
    if max(im.size) > 1200:
        s = 1200 / max(im.size)
        im = im.resize((int(im.width * s), int(im.height * s)), L.LANC)
    if kind == "dark":
        a = L.key_dark(im, **kw)
    else:
        a = L.key_object_dark(im, **kw)
    rgba = im.convert("RGBA")
    rgba.putalpha(a)
    print(f"{name}: cov={L.coverage(rgba)*100:.1f}%")

    prev = im.copy()
    prev.thumbnail((TILE - 8, TILE - 8), L.LANC)
    chk = Image.new("RGB", prev.size, (40, 40, 40))
    d2 = ImageDraw.Draw(chk)
    for yy in range(0, prev.height, 16):
        for xx in range(0, prev.width, 16):
            if ((xx // 16) + (yy // 16)) % 2 == 0:
                d2.rectangle([xx, yy, xx + 15, yy + 15], fill=(150, 150, 150))
    chk.paste(prev, (0, 0), a.resize(prev.size, L.LANC))
    cx = (i % cols) * TILE
    cy = (i // cols) * (TILE + 26)
    sheet.paste(chk, (cx + (TILE - prev.width) // 2, cy + (TILE - prev.height) // 2))
    draw.text((cx + 3, cy + TILE + 2), name, fill=(255, 255, 255), font=font)

out = os.path.join(WORK, "key_tests2.png")
sheet.save(out)
print("sheet:", out, sheet.size)
