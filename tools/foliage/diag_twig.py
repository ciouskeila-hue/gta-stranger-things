import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw  # noqa: E402

import cutout as Q  # noqa: E402

RAW = r"C:\Users\pc\gta-web\trees_raw"
WORK = os.path.join(RAW, "_work")

pairs = [
    ("pine4k", r"_pine_sapling\twig_diff_4k.jpg", r"_pine_sapling\twig_alpha_4k.png", 900),
    ("fir2k", r"_fir_sapling\twigs_diff_2k.jpg", r"_fir_sapling\twigs_alpha_2k.png", 900),
]
for name, dpath, apath, size in pairs:
    diff = Image.open(os.path.join(RAW, dpath)).convert("RGB")
    am = Image.open(os.path.join(RAW, apath)).convert("L")
    if am.size != diff.size:
        am = am.resize(diff.size, Image.LANCZOS)
    a = Q.alpha_from_map(am, diff.size, lo=6, hi=70)
    rgba = diff.convert("RGBA")
    rgba.putalpha(a)
    cov = Q.coverage(rgba)
    # crop a representative quadrant
    c = rgba.crop((0, 0, size, size))
    chk = Image.new("RGB", c.size, (50, 50, 54))
    d = ImageDraw.Draw(chk)
    for yy in range(0, c.height, 18):
        for xx in range(0, c.width, 18):
            if ((xx // 18) + (yy // 18)) % 2 == 0:
                d.rectangle([xx, yy, xx + 17, yy + 17], fill=(120, 120, 128))
    chk.paste(c, (0, 0), c)
    chk.save(os.path.join(WORK, f"twig_{name}.png"))
    print(name, "size", diff.size, "cov", f"{cov*100:.1f}%", "->", os.path.join(WORK, f"twig_{name}.png"))