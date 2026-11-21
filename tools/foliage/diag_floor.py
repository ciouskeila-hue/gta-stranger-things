import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont

import cutout as Q

RAW = r"C:\Users\pc\gta-web\trees_raw"
WORK = os.path.join(RAW, "_work")
font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 13)

CASES = [
    (r"_commons\oak_palustris.jpg", None),
    (r"_commons\herb_ulmus2.jpg", None),
    (r"_commons\herb_betula2.jpg", None),
]
FLOORS = [0.4, 0.7, 1.0, 1.35]
TILE = 300

rows = len(CASES)
sheet = Image.new("RGB", ((len(FLOORS) + 1) * TILE, rows * (TILE + 20)), (75, 75, 80))
D = ImageDraw.Draw(sheet)
for i, f in enumerate(FLOORS):
    D.text((TILE * (i + 1) + 6, 4), f"floor={f}", fill=(255, 255, 255), font=font)

for r, (rel, _c) in enumerate(CASES):
    im = Image.open(os.path.join(RAW, rel)).convert("RGB")
    if max(im.size) > 1300:
        s = 1300 / max(im.size)
        im = im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS)
    pal = Q.border_palette(im)
    cy = 20 + r * (TILE + 20)
    D.text((4, cy + 2), os.path.basename(rel), fill=(255, 255, 255), font=font)
    for i, f in enumerate([0.0] + FLOORS):
        pass
    for i, f in enumerate(FLOORS):
        a = Q.key_auto(im, pal, close=9, opening=3, feather=0.8, floor=f)
        rgba = im.convert("RGBA")
        rgba.putalpha(a)
        rgba = Q.decontaminate(rgba, pal[0])
        # report speckle: opaque px not in the largest component
        from lib_foliage import label_components
        comps = label_components(a, max_side=400, min_area_frac=0.0, thresh=100)
        tot = Q.coverage(rgba)
        print(f"{rel} floor={f}: cov={tot*100:.1f}% comps={len(comps)}")
        th = im.copy()
        th.thumbnail((TILE - 8, TILE - 8), Image.LANCZOS)
        chk = Image.new("RGB", th.size, (52, 52, 56))
        dd = ImageDraw.Draw(chk)
        for yy in range(0, th.height, 16):
            for xx in range(0, th.width, 16):
                if ((xx // 16) + (yy // 16)) % 2 == 0:
                    dd.rectangle([xx, yy, xx + 15, yy + 15], fill=(115, 115, 122))
        chk.paste(th, (0, 0), a.resize(th.size, Image.LANCZOS))
        cx = (i + 1) * TILE
        sheet.paste(chk, (cx + (TILE - th.width) // 2, cy + (TILE - th.height) // 2))

sheet.save(os.path.join(WORK, "diag_floor.png"))
print("->", os.path.join(WORK, "diag_floor.png"))