"""Extract pieces from candidate sources and save them for visual inspection."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

import lib_foliage as L  # noqa: E402

RAW = r"C:\Users\pc\gta-web\trees_raw"
WORK = os.path.join(RAW, "_work", "pieces")
os.makedirs(WORK, exist_ok=True)

SOURCES = [
    # name, path, keyer, kwargs, extraction mode
    ("oak", r"_commons\oak_palustris.jpg", "dist", dict(close=9, opening=3), "patch"),
    ("oak_leaf_whole", r"_commons\oak_palustris.jpg", "dist", dict(close=9, opening=3), "comp"),
    ("maple", r"_commons\maple_green_auburn.jpg", "dist", dict(close=7, opening=3), "patch"),
    ("elm", r"_commons\elm_princeton.jpg", "dist", dict(close=5, opening=3), "patch"),
    ("birch", r"_commons\birch_river.jpg", "dist", dict(close=5, opening=3), "patch"),
    ("birch_comp", r"_commons\birch_river.jpg", "dist", dict(close=5, opening=3), "comp"),
    ("pine", r"_commons\pine_strobus.jpg", "dark", dict(lo=42, hi=95, close=5), "patch"),
    ("spruce", r"_commons\spruce_pungens.jpg", "dark", dict(lo=30, hi=78, close=5), "patch"),
    ("spruce_alpha", r"fir_sapling_alpha", "alphafile", None, "patch"),
    ("bare", r"_commons\bare_tree.jpg", "objdark", dict(lo=95, hi=170), "patch"),
]

TILE = 300
font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 13)


def load_keyed(rel, kind, kw):
    if kind == "alphafile":
        diff = L.load_rgb(os.path.join(RAW, r"_fir_sapling\twigs_diff_2k.jpg"))
        a = L.from_alpha(os.path.join(RAW, r"_fir_sapling\twigs_alpha_2k.png"), diff.size)
        rgba = diff.convert("RGBA")
        rgba.putalpha(a)
        return rgba, (255, 255, 255)
    im = L.load_rgb(os.path.join(RAW, rel))
    if max(im.size) > 1400:
        s = 1400 / max(im.size)
        im = im.resize((int(im.width * s), int(im.height * s)), L.LANC)
    bg = L.sample_bg(im)
    a = L.key_distance(im, bg, **kw) if kind == "dist" else L.key_dark(im, **kw)
    rgba = im.convert("RGBA")
    rgba.putalpha(a)
    rgba = L.decontaminate(rgba, bg)
    return rgba, bg


cols = 5
rows = (len(SOURCES) + cols - 1) // cols
sheet = Image.new("RGB", (cols * TILE, rows * (TILE + 24)), (90, 90, 96))
draw = ImageDraw.Draw(sheet)

for i, (name, rel, kind, kw, mode) in enumerate(SOURCES):
    rgba, bg = load_keyed(rel, kind, kw)
    if mode == "comp":
        pieces = L.pieces_from_components(rgba, min_area_frac=0.004, max_pieces=12)
    else:
        pieces = L.extract_patches(rgba, 8, (0.10, 0.26), __import__("random").Random(5),
                                   min_density=0.25, edge_frac=0.0)
    print(f"{name}: {len(pieces)} pieces, sizes={[p.size for p in pieces[:4]]}")

    cx = (i % cols) * TILE
    cy = (i // cols) * (TILE + 24)
    chk = Image.new("RGB", (TILE - 10, TILE - 10), (55, 55, 58))
    d2 = ImageDraw.Draw(chk)
    for yy in range(0, chk.height, 16):
        for xx in range(0, chk.width, 16):
            if ((xx // 16) + (yy // 16)) % 2 == 0:
                d2.rectangle([xx, yy, xx + 15, yy + 15], fill=(115, 115, 120))
    # tile pieces in a grid
    cols2 = 4
    cell = (TILE - 10) // cols2
    for j, p in enumerate(pieces[:16]):
        th = p.copy()
        th.thumbnail((cell - 4, cell - 4), L.LANC)
        px_ = (j % cols2) * cell + (cell - th.width) // 2
        py_ = (j // cols2) * cell + (cell - th.height) // 2
        if py_ + th.height > chk.height:
            break
        chk.paste(th, (px_, py_), th)
    sheet.paste(chk, (cx + 5, cy + 5))
    draw.text((cx + 4, cy + TILE + 2), f"{name} ({len(pieces)})", fill=(255, 255, 255), font=font)

out = os.path.join(RAW, "_work", "pieces_sheet.png")
sheet.save(out)
print("sheet:", out, sheet.size)