"""Tile the eight shipped frames into one contact sheet for eyeballing."""
import os
import sys

from PIL import Image

names = [
    "hawkins_01_street.png", "hawkins_02_blocks.png",
    "hawkins_03_corner.png", "hawkins_04_frontage.png",
    "hawkins_05_square.png", "hawkins_06_spawn.png",
    "hawkins_07_night.png", "hawkins_08_driving.png",
]


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else r"C:\Users\pc\Desktop"
    out = sys.argv[2] if len(sys.argv) > 2 else \
        r"C:\Users\pc\gta-web\godot\shots\contact_now.jpg"
    tw, th = 760, 428
    sheet = Image.new("RGB", (tw * 2, th * 4), (0, 0, 0))
    for i, n in enumerate(names):
        p = os.path.join(src, n)
        im = Image.open(p).convert("RGB").resize((tw, th), Image.LANCZOS)
        sheet.paste(im, ((i % 2) * tw, (i // 2) * th))
    sheet.save(out, quality=88)
    print(out, sheet.size)


if __name__ == "__main__":
    main()
