"""Remove snow from the Poly Haven sapling twigs using exact alpha + colour."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageChops, ImageFilter  # noqa: E402

import cutout as Q  # noqa: E402

RAW = r"C:\Users\pc\gta-web\trees_raw"
WORK = os.path.join(RAW, "_work")

PAIRS = [
    ("pine", r"_pine_sapling\twig_diff_4k.jpg", r"_pine_sapling\twig_alpha_4k.png", 1024, 0, 0),
    ("fir", r"_fir_sapling\twigs_diff_2k.jpg", r"_fir_sapling\twigs_alpha_2k.png", 1024, 0, 0),
    ("fir_mid", r"_fir_sapling\twigs_diff_2k.jpg", r"_fir_sapling\twigs_alpha_2k.png", 1024, 1024, 200),
]


def snow_free(diff, alpha, sat_lo=26, sat_hi=72, dark_lo=30, dark_hi=105):
    """Keep only green/dark pixels: snow is pale and desaturated."""
    r, g, b = diff.split()
    mx = ImageChops.lighter(ImageChops.lighter(r, g), b)
    mn = ImageChops.darker(ImageChops.darker(r, g), b)
    sat = ImageChops.subtract(mx, mn).point(Q._ramp(sat_lo, sat_hi))
    lum = diff.convert("L")
    dark = lum.point(list(reversed(Q._ramp(dark_lo, dark_hi))))
    greenness = ImageChops.subtract(g, ImageChops.add(r, b).point(lambda v: v // 2))
    green = greenness.point(Q._ramp(4, 34))
    keep = ImageChops.lighter(ImageChops.lighter(sat, dark), green)
    a = ImageChops.multiply(alpha, keep)
    a = a.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
    return a


for name, dpath, apath, size, ox, oy in PAIRS:
    diff = Image.open(os.path.join(RAW, dpath)).convert("RGB")
    am = Image.open(os.path.join(RAW, apath)).convert("L")
    a = Q.alpha_from_map(am, diff.size, lo=6, hi=70)
    a2 = snow_free(diff, a)
    rgba = diff.convert("RGBA")
    rgba.putalpha(a2)
    c = rgba.crop((ox, oy, ox + size, oy + size))
    chk = Image.new("RGB", (size, size), (56, 56, 60))
    d = ImageDraw.Draw(chk)
    for yy in range(0, size, 20):
        for xx in range(0, size, 20):
            if ((xx // 20) + (yy // 20)) % 2 == 0:
                d.rectangle([xx, yy, xx + 19, yy + 19], fill=(110, 110, 118))
    chk.paste(c, (0, 0), c)
    chk.save(os.path.join(WORK, f"snow_{name}.png"))
    print(f"{name}: alpha {Q.coverage(rgba)*100:.1f}% -> {Q.coverage(c)*100:.1f}% in crop")
    print("  ->", os.path.join(WORK, f"snow_{name}.png"))