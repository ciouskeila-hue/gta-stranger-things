"""Split the species-row render into 12 numbered tiles so each tree can be judged
individually rather than at thumbnail size.
"""
import os
import sys

from PIL import Image, ImageDraw

ROW = r"C:\Users\pc\gta-web\godot\shots\trees\species_row.png"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "row")
os.makedirs(OUT, exist_ok=True)

NAMES = ["pine_tall", "fir_medium", "pine_sapling", "fir_sapling",
         "oak_large", "oak_medium", "oak_young", "elm_medium",
         "shrub_bush", "shrub_small", "shrub_groundcover", "stump"]


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else ROW
    im = Image.open(src).convert("RGB")
    w, h = im.size
    # The row spans the middle band; cut 12 equal columns and crop the centre.
    colw = w / 12.0
    band = im.crop((0, int(h * 0.12), w, int(h * 0.86)))
    bw, bh = band.size
    for i, nm in enumerate(NAMES):
        x0 = int(i * colw)
        x1 = int((i + 1) * colw)
        tile = band.crop((x0, 0, x1, bh))
        tile = tile.resize((tile.width * 3, tile.height * 3), Image.LANCZOS)
        d = ImageDraw.Draw(tile)
        d.text((8, 8), "%02d %s" % (i, nm), fill=(255, 0, 0))
        tile.save(os.path.join(OUT, "%02d_%s.png" % (i, nm)))
        print("wrote", nm, tile.size)


if __name__ == "__main__":
    main()