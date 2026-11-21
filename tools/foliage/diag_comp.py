"""Component extraction check on conifer + sky-background sources."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

import build_cards as B  # noqa: E402
import cutout as Q  # noqa: E402
import lib_foliage as L  # noqa: E402

WORK = os.path.join(B.RAW, "_work")
font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 13)

CASES = [
    ("pine_black", r"_commons\pine_strobus.jpg", "luma", dict(lo=42, hi=100, close=5, opening=3)),
    ("spruce_black", r"_commons\spruce_pungens.jpg", "luma", dict(lo=28, hi=78, close=5, opening=3)),
    ("bare_sky", r"_commons\bare_tree.jpg", "auto", dict(close=5, opening=3)),
    ("generic_oak", r"_commons\generic_leaves.jpg", "auto", dict(close=7, opening=3)),
    ("oak_spring", r"_commons\oak_alba_spring.jpg", "auto", dict(close=7, opening=3)),
    ("birch_branch", r"_commons\branch_white.jpg", "auto", dict(close=7, opening=3)),
    ("maple_auburn", r"_commons\maple_green_auburn.jpg", "auto", dict(close=7, opening=3)),
]

TILE, cols = 300, 6
for name, rel, mode, kw in CASES:
    rgba = B.cutout(os.path.join(B.RAW, rel), mode, **kw)
    comps = L.label_components(rgba.getchannel("A"), max_side=460,
                               min_area_frac=0.0015, thresh=100)
    print(f"{name}: {len(comps)} components")
    rows = max(1, (min(len(comps), 12) + cols - 1) // cols)
    sheet = Image.new("RGB", (cols * TILE, rows * (TILE + 18) + 22), (72, 72, 78))
    D = ImageDraw.Draw(sheet)
    D.text((6, 4), f"{name}  {len(comps)} comps", fill=(255, 255, 255), font=font)
    for i, bb in enumerate(comps[:12]):
        c = rgba.crop(bb)
        th = c.copy()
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
        D.text((cx + 3, cy + TILE + 1), f"{bb[2]-bb[0]}x{bb[3]-bb[1]}",
               fill=(225, 225, 225), font=font)
    sheet.save(os.path.join(WORK, f"comp_{name}.png"))
    print("  ->", os.path.join(WORK, f"comp_{name}.png"))