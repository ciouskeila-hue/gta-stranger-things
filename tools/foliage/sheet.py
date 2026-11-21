"""Contact sheet of card PNGs on mid-grey for visual judgement."""
import argparse
import os
import sys

from PIL import Image, ImageDraw, ImageFont

IDS = ["oak", "maple", "elm", "birch", "pine", "spruce", "shrub", "bare"]
TILE = 512


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=r"C:\Users\pc\gta-web\web\assets\foliage")
    ap.add_argument("--out", default=r"C:\Users\pc\gta-web\foliage_sheet.png")
    ap.add_argument("--scale", type=int, default=512)
    args = ap.parse_args()
    TILE = args.scale
    cols, rows = 4, 2
    pad = 8
    lab = 22
    sheet = Image.new("RGB", (cols * (TILE + pad) + pad,
                             rows * (TILE + lab + pad) + pad), (128, 128, 128))
    d = ImageDraw.Draw(sheet)
    font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 15)
    for i, sid in enumerate(IDS):
        p = os.path.join(args.dir, f"{sid}_card.png")
        cx = pad + (i % cols) * (TILE + pad)
        cy = pad + (i // cols) * (TILE + lab + pad)
        if os.path.exists(p):
            im = Image.open(p).convert("RGBA").resize((TILE, TILE), Image.LANCZOS)
            sheet.paste(im, (cx, cy), im)
            txt = f"{sid}  {os.path.getsize(p)//1024}KB"
        else:
            d.rectangle([cx, cy, cx + TILE, cy + TILE], fill=(90, 40, 40))
            txt = f"{sid}  MISSING"
        d.text((cx + 4, cy + TILE + 3), txt, fill=(20, 20, 20), font=font)
    sheet.save(args.out, optimize=True)
    print("saved", args.out, sheet.size)


if __name__ == "__main__":
    main()