"""Crop the atlas and the zone map around a scene position, for a side-by-side.

Usage: python -I tools/crop_pair.py X Z [half_m]
Scene metres -> atlas px: px = (x + 336) * 8, py = (z + 192) * 8.
"""
import os
import sys

from PIL import Image

ROOT = "C:/Users/pc/gta-web/godot/assets/world"


def main():
    x = float(sys.argv[1])
    z = float(sys.argv[2])
    half = float(sys.argv[3]) if len(sys.argv) > 3 else 24.0
    px = (x + 336.0) * 8.0
    py = (z + 192.0) * 8.0
    r = half * 8.0
    box = (int(px - r), int(py - r), int(px + r), int(py + r))
    a = Image.open(os.path.join(ROOT, "hawkins_world.clean.png")).convert("RGB")
    b = Image.open(os.path.join(ROOT, "hawkins_ground.png")).convert("RGB")
    a_c = a.crop(box).resize((512, 512), Image.NEAREST)
    bx = (int(px / 4 - half), int(py / 4 - half),
          int(px / 4 + half), int(py / 4 + half))
    b_c = b.crop(bx).resize((512, 512), Image.NEAREST)
    out = Image.new("RGB", (1028, 512), (0, 0, 0))
    out.paste(a_c, (0, 0))
    out.paste(b_c, (516, 0))
    p = os.path.join(ROOT, "crop_pair.png")
    out.save(p)
    print(p, box, bx)


if __name__ == "__main__":
    main()