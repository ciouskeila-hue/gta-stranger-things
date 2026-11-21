"""Extract per-species piece libraries and render them for judgement."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

import compose as C  # noqa: E402
import lib_foliage as L  # noqa: E402

WORK = os.path.join(C.RAW, "_work")
font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 14)

for sid, conf in C.SPECIES.items():
    rng = random.Random(7)
    library = []
    info = []
    for kind, rel, kkw, mode, pkw in conf["sources"]:
        path = rel if os.path.isabs(rel) else os.path.join(C.RAW, rel)
        try:
            src = C.keyed_source(path, kind, **kkw)
            ps = C.source_pieces(src, mode, rng, **pkw)
            library.extend(ps)
            info.append(f"{os.path.basename(rel)}:{len(ps)}")
        except Exception as e:  # noqa: BLE001
            info.append(f"{os.path.basename(rel)}:FAIL({e})")
    print(f"{sid}: {len(library)} pieces  [{', '.join(info)}]")
    # biggest pieces first
    library.sort(key=lambda p: -p.width * p.height)
    TILE, cols = 260, 8
    rows = max(1, (min(len(library), 32) + cols - 1) // cols)
    sheet = Image.new("RGB", (cols * TILE, rows * (TILE + 20) + 30), (70, 70, 74))
    d = ImageDraw.Draw(sheet)
    d.text((6, 6), f"{sid}  n={len(library)}  {' | '.join(info)}", fill=(255, 255, 255), font=font)
    for i, p in enumerate(library[:32]):
        th = p.copy()
        th.thumbnail((TILE - 10, TILE - 10), L.LANC)
        chk = Image.new("RGB", th.size, (52, 52, 56))
        d2 = ImageDraw.Draw(chk)
        for yy in range(0, chk.height, 14):
            for xx in range(0, chk.width, 14):
                if ((xx // 14) + (yy // 14)) % 2 == 0:
                    d2.rectangle([xx, yy, xx + 13, yy + 13], fill=(105, 105, 112))
        chk.paste(th, (0, 0), th)
        cx = (i % cols) * TILE
        cy = 30 + (i // cols) * (TILE + 20)
        sheet.paste(chk, (cx + (TILE - th.width) // 2, cy + (TILE - th.height) // 2))
        d.text((cx + 4, cy + TILE + 2), f"{p.width}x{p.height}", fill=(220, 220, 220), font=font)
    sheet.save(os.path.join(WORK, f"pieces_{sid}.png"))
    print("  ->", os.path.join(WORK, f"pieces_{sid}.png"))