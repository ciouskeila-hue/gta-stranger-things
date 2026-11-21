import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont

import cutout as Q

RAW = r"C:\Users\pc\gta-web\trees_raw"
WORK = os.path.join(RAW, "_work")

pairs = [
    ("pine4k", r"_pine_sapling\twig_diff_4k.jpg", r"_pine_sapling\twig_alpha_4k.png", 6, 70, 0.0),
    ("fir2k", r"_fir_sapling\twigs_diff_2k.jpg", r"_fir_sapling\twigs_alpha_2k.png", 6, 70, 0.0),
]
font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 13)
for name, dpath, apath, lo, hi, _ in pairs:
    diff = Image.open(os.path.join(RAW, dpath)).convert("RGB")
    am = Image.open(os.path.join(RAW, apath)).convert("L")
    a = Q.alpha_from_map(am, diff.size, lo=lo, hi=hi)
    rgba = diff.convert("RGBA")
    rgba.putalpha(a)
    comps = Q_comps = __import__("lib_foliage").label_components(
        a, max_side=520, min_area_frac=0.0004, thresh=90)
    print(name, "components:", len(comps))
    TILE, cols = 300, 6
    rows = max(1, (len(comps) + cols - 1) // cols)
    sheet = Image.new("RGB", (cols * TILE, rows * (TILE + 18) + 24), (75, 75, 80))
    d = ImageDraw.Draw(sheet)
    d.text((6, 5), f"{name}: {len(comps)} components", fill=(255, 255, 255), font=font)
    for i, bb in enumerate(comps[:24]):
        c = rgba.crop(bb)
        c.thumbnail((TILE - 8, TILE - 8), Image.LANCZOS)
        chk = Image.new("RGB", c.size, (52, 52, 56))
        dd = ImageDraw.Draw(chk)
        for yy in range(0, c.height, 16):
            for xx in range(0, c.width, 16):
                if ((xx // 16) + (yy // 16)) % 2 == 0:
                    dd.rectangle([xx, yy, xx + 15, yy + 15], fill=(115, 115, 122))
        chk.paste(c, (0, 0), c)
        cx = (i % cols) * TILE
        cy = 24 + (i // cols) * (TILE + 18)
        sheet.paste(chk, (cx + (TILE - c.width) // 2, cy + (TILE - c.height) // 2))
        d.text((cx + 3, cy + TILE + 1),
               f"{bb[2]-bb[0]}x{bb[3]-bb[1]}", fill=(230, 230, 230), font=font)
    sheet.save(os.path.join(WORK, f"atlas_{name}.png"))
    print(" ->", os.path.join(WORK, f"atlas_{name}.png"))