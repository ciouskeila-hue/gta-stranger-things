"""Key candidate conifer sources and show the resulting usable components."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

import build_cards as B  # noqa: E402
import lib_foliage as L  # noqa: E402

WORK = os.path.join(B.RAW, "_work")
font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 13)

CASES = [
    ("pine_strobus", r"_commons\pine_strobus.jpg", "luma", dict(lo=45, hi=105, close=5, opening=3)),
    ("spruce_pungens", r"_commons\spruce_pungens.jpg", "luma", dict(lo=28, hi=80, close=5, opening=3)),
    ("spruce_blue114", r"_commons\spruce_blue114.jpg", "luma", dict(lo=24, hi=70, close=5, opening=3)),
    ("fir_twig", r"fir_tree_01\textures\fir_tree_01_twig_diff_1k.jpg", "auto", dict(close=5, opening=3)),
    ("pine_needles01", r"_commons\pine_needles01.jpg", "auto", dict(close=5, opening=3)),
    ("ts02_branch", r"tree_small_02\textures\tree_small_02_branch_diff_1k.jpg", "auto", dict(close=5, opening=3)),
]

TILE, cols = 320, 6
for name, rel, mode, kw in CASES:
    rgba = B.cutout(os.path.join(B.RAW, rel), mode, **kw)
    comps = L.label_components(rgba.getchannel("A"), max_side=440,
                               min_area_frac=0.0012, thresh=100)
    good = []
    for bb in comps[:40]:
        c = Q = rgba.crop(bb)
        if min(c.size) < 30:
            continue
        if B.Q.piece_ok(c, min_cov=0.10, max_cov=0.95, max_edge=0.72):
            good.append(c)
        if len(good) >= 8:
            break
    print(f"{name}: {len(comps)} comps, {len(good)} pass piece_ok")
    rows = 2
    sheet = Image.new("RGB", (cols * TILE, rows * (TILE + 18) + 22), (72, 72, 78))
    D = ImageDraw.Draw(sheet)
    D.text((6, 4), f"{name}  comps={len(comps)} pass={len(good)}",
           fill=(255, 255, 255), font=font)
    for i, c in enumerate(good[:10]):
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
        D.text((cx + 3, cy + TILE + 1), f"{c.width}x{c.height}",
               fill=(225, 225, 225), font=font)
    sheet.save(os.path.join(WORK, f"con_{name}.png"))
    print("  ->", os.path.join(WORK, f"con_{name}.png"))