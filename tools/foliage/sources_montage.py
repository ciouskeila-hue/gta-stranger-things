"""Build a labelled contact sheet of every candidate source image."""
import os
import sys
from PIL import Image, ImageDraw, ImageFont

RAW = r"C:\Users\pc\gta-web\trees_raw"
OUT = os.path.join(RAW, "_work")
os.makedirs(OUT, exist_ok=True)

CANDIDATES = [
    ("oak_palustris.jpg", os.path.join(RAW, r"_commons\oak_palustris.jpg")),
    ("quercus_alba_leaf.jpg", os.path.join(RAW, r"_commons\quercus_alba_leaf.jpg")),
    ("quercus_4leaves.jpg", os.path.join(RAW, r"_commons\quercus_4leaves.jpg")),
    ("maple_leaves.jpg", os.path.join(RAW, r"_commons\maple_leaves.jpg")),
    ("maple_green_venation.jpg", os.path.join(RAW, r"_commons\maple_green_venation.jpg")),
    ("maple_green_auburn.jpg", os.path.join(RAW, r"_commons\maple_green_auburn.jpg")),
    ("acer_saccharum_cc0.png", os.path.join(RAW, r"_commons\acer_saccharum_cc0.png")),
    ("maple_sugar.jpg", os.path.join(RAW, r"_commons\maple_sugar.jpg")),
    ("elm_princeton.jpg", os.path.join(RAW, r"_commons\elm_princeton.jpg")),
    ("elm_princeton_002.jpg", os.path.join(RAW, r"_commons\elm_princeton_002.jpg")),
    ("elm_princeton_003.jpg", os.path.join(RAW, r"_commons\elm_princeton_003.jpg")),
    ("elm_aurea.png", os.path.join(RAW, r"_commons\elm_aurea.png")),
    ("ulmus_americana_leaf.jpg", os.path.join(RAW, r"_commons\ulmus_americana_leaf.jpg")),
    ("birch_river.jpg", os.path.join(RAW, r"_commons\birch_river.jpg")),
    ("pine_strobus.jpg", os.path.join(RAW, r"_commons\pine_strobus.jpg")),
    ("spruce_pungens.jpg", os.path.join(RAW, r"_commons\spruce_pungens.jpg")),
    ("spruce_blue114.jpg", os.path.join(RAW, r"_commons\spruce_blue114.jpg")),
    ("branch_white.jpg", os.path.join(RAW, r"_commons\branch_white.jpg")),
    ("generic_leaves.jpg", os.path.join(RAW, r"_commons\generic_leaves.jpg")),
    ("bare_tree.jpg", os.path.join(RAW, r"_commons\bare_tree.jpg")),
    ("budding_tree.png", os.path.join(RAW, r"_commons\budding_tree.png")),
    ("ph pine twig diff", os.path.join(RAW, r"_pine_sapling\twig_diff_2k.jpg")),
    ("ph pine twig alpha", os.path.join(RAW, r"_pine_sapling\twig_alpha_2k.png")),
    ("ph fir twigs diff", os.path.join(RAW, r"_fir_sapling\twigs_diff_2k.jpg")),
    ("ph fir twigs alpha", os.path.join(RAW, r"_fir_sapling\twigs_alpha_2k.png")),
    ("island_tree_01_leaves", os.path.join(RAW, r"island_tree_01\textures\island_tree_01_leaves_diff_1k.jpg")),
    ("island_tree_01_branches", os.path.join(RAW, r"island_tree_01\textures\island_tree_01_branches_diff_1k.jpg")),
    ("tree_small_02_leaves", os.path.join(RAW, r"tree_small_02\textures\tree_small_02_leaves_diff_1k.jpg")),
    ("tree_small_02_branch", os.path.join(RAW, r"tree_small_02\textures\tree_small_02_branch_diff_1k.jpg")),
    ("shrub_01_diff", os.path.join(RAW, r"shrub_01\textures\shrub_01_diff_1k.jpg")),
]

TILE = 300
LABEL_H = 34
COLS = 5
font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 13)

rows = (len(CANDIDATES) + COLS - 1) // COLS
sheet = Image.new("RGB", (COLS * TILE, rows * (TILE + LABEL_H)), (60, 60, 64))
draw = ImageDraw.Draw(sheet)

for i, (name, path) in enumerate(CANDIDATES):
    cx = (i % COLS) * TILE
    cy = (i // COLS) * (TILE + LABEL_H)
    if os.path.exists(path):
        try:
            im = Image.open(path)
            im.load()
            if im.mode in ("RGBA", "LA", "P"):
                im = im.convert("RGBA")
                bg = Image.new("RGBA", im.size, (200, 0, 200, 255))
                bg.alpha_composite(im)
                im = bg.convert("RGB")
            else:
                im = im.convert("RGB")
            im.thumbnail((TILE - 8, TILE - 8), Image.LANCZOS)
            sheet.paste(im, (cx + (TILE - im.width) // 2, cy + (TILE - im.height) // 2))
            info = f"{name}  {Image.open(path).size}"
        except Exception as e:  # noqa: BLE001
            info = f"{name} ERR {e}"
    else:
        info = f"{name} MISSING"
    draw.text((cx + 4, cy + TILE + 2), info, fill=(255, 255, 255), font=font)

out = os.path.join(OUT, "sources_montage.png")
sheet.save(out)
print(out, sheet.size)
