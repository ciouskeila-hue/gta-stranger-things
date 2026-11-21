"""Render the piece library each card draws from, on checkerboard."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

import build_cards as B  # noqa: E402

WORK = os.path.join(B.RAW, "_work")
font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 13)

only = sys.argv[1:] or list(B.CARDS)
for sid in only:
    conf = B.CARDS[sid]
    rng = random.Random(conf["seed"])
    detail, sprigs = B.make_library(conf, rng)
    allp = detail + sprigs
    print(f"{sid}: detail={len(detail)} sprig={len(sprigs)}")
    TILE, cols = 210, 8
    shown = allp[:32]
    rows = max(1, (len(shown) + cols - 1) // cols)
    sheet = Image.new("RGB", (cols * TILE, rows * (TILE + 18) + 22), (72, 72, 78))
    D = ImageDraw.Draw(sheet)
    D.text((6, 4), f"{sid}  detail={len(detail)} sprig={len(sprigs)}",
           fill=(255, 255, 255), font=font)
    for i, p in enumerate(shown):
        th = p.copy()
        th.thumbnail((TILE - 8, TILE - 8), Image.LANCZOS)
        chk = Image.new("RGB", th.size, (52, 52, 56))
        dd = ImageDraw.Draw(chk)
        for yy in range(0, th.height, 14):
            for xx in range(0, th.width, 14):
                if ((xx // 14) + (yy // 14)) % 2 == 0:
                    dd.rectangle([xx, yy, xx + 13, yy + 13], fill=(112, 112, 120))
        chk.paste(th, (0, 0), th)
        cx = (i % cols) * TILE
        cy = 22 + (i // cols) * (TILE + 18)
        sheet.paste(chk, (cx + (TILE - th.width) // 2, cy + (TILE - th.height) // 2))
        D.text((cx + 3, cy + TILE + 1), f"{p.width}x{p.height}",
               fill=(225, 225, 225), font=font)
    out = os.path.join(WORK, f"lib_{sid}.png")
    sheet.save(out)
    print("  ->", out)