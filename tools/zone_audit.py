"""Is the zone map actually flat? List every colour it contains, and every
colour that is not one of the eight authored ones."""
import os
import sys
from collections import Counter

import numpy as np
from PIL import Image

ROOT = "C:/Users/pc/gta-web/godot/assets/world"
PALETTE = {
    (78, 80, 84): "asphalt", (150, 148, 143): "pavement",
    (96, 124, 66): "grass", (139, 121, 92): "dirt",
    (188, 176, 148): "sand", (34, 78, 104): "water",
    (226, 226, 220): "paint_white", (214, 182, 70): "paint_yellow",
}


def main():
    p = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "hawkins_ground.png")
    a = np.asarray(Image.open(p).convert("RGB"))
    flat = a.reshape(-1, 3)
    c = Counter(map(tuple, flat.tolist()))
    print("distinct colours: %d  of %d px" % (len(c), flat.shape[0]))
    for col, n in c.most_common(20):
        tag = PALETTE.get(col, "*** NOT IN PALETTE ***")
        print("  %-18s %8d  %5.2f%%  %s" % (str(col), n, 100.0 * n / flat.shape[0], tag))


if __name__ == "__main__":
    main()