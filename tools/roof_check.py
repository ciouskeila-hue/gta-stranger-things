"""Is the pale slab in the zone map where a BUILDING is?

The zone map's ground classes include every grey surface in the atlas, and the
atlas draws building roofs in light grey. If a block of roofs is classified as
pavement, the whole block becomes a white slab on the floor - which is exactly
the shape the 03_corner frame shows. town.json carries each building's atlas
rectangle, so this can be answered directly instead of argued.
"""
import json
import os
import sys

import numpy as np
from PIL import Image

ROOT = "C:/Users/pc/gta-web"
TOWN = os.path.join(ROOT, "godot/data/town.json")
ATLAS = os.path.join(ROOT, "godot/assets/world/hawkins_world.clean.png")
ZONE = os.path.join(ROOT, "godot/assets/world/hawkins_ground.png")
PAV = (150, 148, 143)


def main():
    x = float(sys.argv[1]) if len(sys.argv) > 1 else -91.0
    z = float(sys.argv[2]) if len(sys.argv) > 2 else -107.0
    half = float(sys.argv[3]) if len(sys.argv) > 3 else 30.0
    town = json.load(open(TOWN, encoding="utf-8"))
    blds = town["buildings"]
    print("buildings: %d" % len(blds))

    # Atlas coverage of building rectangles, whole map.
    a = np.asarray(Image.open(ATLAS).convert("RGB"))
    mask = np.zeros(a.shape[:2], bool)
    for b in blds:
        px = b.get("px")
        if not px or len(px) != 4:
            continue
        x0, y0, x1, y1 = px
        mask[max(0, y0):y1, max(0, x0):x1] = True
    print("atlas px inside building rects: %.1f%%"
          % (100.0 * mask.mean()))

    # Zone-map coverage of the same rectangles / 4.
    zn = np.asarray(Image.open(ZONE).convert("RGB"))
    mz = np.zeros(zn.shape[:2], bool)
    for b in blds:
        px = b.get("px")
        if not px or len(px) != 4:
            continue
        x0, y0, x1, y1 = px
        mz[max(0, y0 // 4):y1 // 4, max(0, x0 // 4):x1 // 4] = True
    pav = np.zeros(zn.shape[:2], bool)
    pav = np.all(zn == np.array(PAV, np.uint8), axis=2)
    print("pavement cells: %.1f%% of map, %.1f%% of building rects,"
          " %.1f%% outside them all"
          % (100.0 * pav.mean(), 100.0 * (pav & mz).sum() / max(mz.sum(), 1),
             100.0 * (pav & ~mz).sum() / max((~mz).sum(), 1)))
    print("building cells that are pavement: %.1f%%"
          % (100.0 * (pav & mz).sum() / max(mz.sum(), 1)))

    # The local window around the pose.
    cx = int((x + 336.0) * 2.0)
    cy = int((z + 192.0) * 2.0)
    r = int(half * 2.0)
    win = pav[max(0, cy - r):cy + r, max(0, cx - r):cx + r]
    print("pavement in a %g m window at (%.0f, %.0f): %.1f%%"
          % (half * 2.0, x, z, 100.0 * win.mean()))


if __name__ == "__main__":
    main()