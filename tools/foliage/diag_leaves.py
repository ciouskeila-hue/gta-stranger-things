"""Extract whole leaves with the palette keyer and quality gate; render sheet."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

import cutout as Q  # noqa: E402
import lib_foliage as L  # noqa: E402

RAW = r"C:\Users\pc\gta-web\trees_raw"
WORK = os.path.join(RAW, "_work")

TESTS = [
    ("herb_ulmus", r"_commons\herb_ulmus.jpg", (0.0, 0.02, 1.0, 0.945), 9),
    ("herb_ulmus2", r"_commons\herb_ulmus2.jpg", (0.0, 0.0, 1.0, 0.99), 9),
    ("herb_ulmus3", r"_commons\herb_ulmus3.jpg", (0.0, 0.0, 1.0, 0.99), 9),
    ("herb_betula", r"_commons\herb_betula.jpg", (0.0, 0.01, 1.0, 0.95), 9),
    ("herb_betula2", r"_commons\herb_betula2.jpg", (0.0, 0.0, 1.0, 0.99), 9),
    ("herb_betula4", r"_commons\herb_betula4.jpg", (0.0, 0.0, 1.0, 0.99), 9),
    ("herb_acer2", r"_commons\herb_acer2.jpg", (0.0, 0.0, 1.0, 0.99), 9),
    ("oak_pal", r"_commons\oak_palustris.jpg", None, 9),
    ("oak_pal2", r"_commons\oak_palustris2.jpg", None, 9),
    ("oak_montana", r"_commons\oak_montana.jpg", None, 9),
    ("maple_vent", r"_commons\maple_green_venation.jpg", None, 7),
    ("maple_leaves", r"_commons\maple_leaves.jpg", None, 7),
]

font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 13)


def load(rel, crop, close, cap=1900):
    im = Image.open(os.path.join(RAW, rel)).convert("RGB")
    if max(im.size) > cap:
        s = cap / max(im.size)
        im = im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS)
    if crop:
        x0, y0, x1, y1 = crop
        im = im.crop((int(x0 * im.width), int(y0 * im.height),
                      int(x1 * im.width), int(y1 * im.height)))
    pal = Q.border_palette(im)
    a = Q.key_auto(im, pal, close=close, opening=3, feather=0.8)
    rgba = im.convert("RGBA")
    rgba.putalpha(a)
    rgba = Q.decontaminate(rgba, pal[0])
    return rgba


TILE, cols = 300, 6
rows = len(TESTS)
sheet = Image.new("RGB", (cols * TILE, rows * (TILE + 18) + 24), (75, 75, 80))
D = ImageDraw.Draw(sheet)
D.text((6, 5), "whole-leaf extraction (largest components)", fill=(255, 255, 255), font=font)

for r, (name, rel, crop, close) in enumerate(TESTS):
    rgba = load(rel, crop, close)
    comps = L.label_components(rgba.getchannel("A"), max_side=460,
                               min_area_frac=0.002, thresh=100)
    kept = []
    for bb in comps[:14]:
        c = rgba.crop(bb)
        ok = Q.piece_ok(c, min_cov=0.18, max_cov=0.97, max_edge=0.62)
        kept.append((c, ok))
    n_ok = sum(1 for _, o in kept if o)
    print(f"{name}: {len(comps)} comps, kept {n_ok}/{len(kept)}")
    cy = 24 + r * (TILE + 18)
    D.text((4, cy + 2), name, fill=(255, 255, 255), font=font)
    for i, (c, ok) in enumerate(kept):
        th = c.copy()
        th.thumbnail((TILE - 10, TILE - 10), Image.LANCZOS)
        chk = Image.new("RGB", th.size, (52, 52, 56))
        dd = ImageDraw.Draw(chk)
        for yy in range(0, th.height, 16):
            for xx in range(0, th.width, 16):
                if ((xx // 16) + (yy // 16)) % 2 == 0:
                    dd.rectangle([xx, yy, xx + 15, yy + 15], fill=(115, 115, 122))
        chk.paste(th, (0, 0), th)
        cx = (i + 1) * TILE
        if cx + TILE > sheet.width:
            break
        sheet.paste(chk, (cx + (TILE - th.width) // 2, cy + (TILE - th.height) // 2))
        D.text((cx + 4, cy + TILE + 1), "OK" if ok else "rej",
               fill=(120, 255, 120) if ok else (255, 140, 140), font=font)

sheet.save(os.path.join(WORK, "diag_leaves.png"))
print("->", os.path.join(WORK, "diag_leaves.png"))