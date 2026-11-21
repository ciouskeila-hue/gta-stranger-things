import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont

import cutout as Q

RAW = r"C:\Users\pc\gta-web\trees_raw"
WORK = os.path.join(RAW, "_work")
font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 13)

CASES = [
    (r"_commons\herb_ulmus2.jpg", (0.0, 0.0, 1.0, 0.99)),
    (r"_commons\herb_betula2.jpg", (0.0, 0.0, 1.0, 0.99)),
    (r"_commons\oak_palustris.jpg", None),
    (r"_commons\herb_acer2.jpg", (0.0, 0.0, 1.0, 0.99)),
]
TILE = 360
cols = len(CASES)
sheet = Image.new("RGB", (cols * TILE, TILE + 24), (75, 75, 80))
D = ImageDraw.Draw(sheet)

for i, (rel, crop) in enumerate(CASES):
    im = Image.open(os.path.join(RAW, rel)).convert("RGB")
    if max(im.size) > 1300:
        s = 1300 / max(im.size)
        im = im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS)
    if crop:
        x0, y0, x1, y1 = crop
        im = im.crop((int(x0 * im.width), int(y0 * im.height),
                      int(x1 * im.width), int(y1 * im.height)))
    a = Q.key_scan(im)
    rgba = im.convert("RGBA")
    rgba.putalpha(a)
    # decontaminate against pale paper
    rgba = Q.decontaminate(rgba, (250, 250, 250))
    print(f"{rel}: cov={Q.coverage(rgba)*100:.1f}%")
    th = im.copy()
    th.thumbnail((TILE - 8, TILE - 8), Image.LANCZOS)
    chk = Image.new("RGB", th.size, (52, 52, 56))
    dd = ImageDraw.Draw(chk)
    for yy in range(0, th.height, 16):
        for xx in range(0, th.width, 16):
            if ((xx // 16) + (yy // 16)) % 2 == 0:
                dd.rectangle([xx, yy, xx + 15, yy + 15], fill=(115, 115, 122))
    chk.paste(th, (0, 0), a.resize(th.size, Image.LANCZOS))
    cx = i * TILE
    sheet.paste(chk, (cx + (TILE - th.width) // 2, (TILE - th.height) // 2))
    D.text((cx + 4, TILE + 2), os.path.basename(rel), fill=(255, 255, 255), font=font)

sheet.save(os.path.join(WORK, "diag_scan.png"))
print("->", os.path.join(WORK, "diag_scan.png"))