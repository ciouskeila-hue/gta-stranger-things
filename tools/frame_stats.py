"""Percentile luminance of each shipped frame, so the verdict is measured."""
import os
import sys

import numpy as np
from PIL import Image

NAMES = [
    "hawkins_01_street.png", "hawkins_02_blocks.png",
    "hawkins_03_corner.png", "hawkins_04_frontage.png",
    "hawkins_05_square.png", "hawkins_06_spawn.png",
    "hawkins_07_night.png", "hawkins_08_driving.png",
]


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else r"C:\Users\pc\Desktop"
    print("%-22s %5s %5s %5s %5s %6s" % ("frame", "p10", "p50", "p90", "p99", "sat"))
    for n in NAMES:
        p = os.path.join(src, n)
        if not os.path.exists(p):
            print("%-22s missing" % n)
            continue
        a = np.asarray(Image.open(p).convert("RGB"), np.float32) / 255.0
        # Skip the HUD strip (top-left subtitle box, top-right quest box, minimap)
        a = a[260:1000, 260:1660]
        lum = a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722
        mx = a.max(axis=2)
        mn = a.min(axis=2)
        sat = float(np.mean((mx - mn) / np.maximum(mx, 1e-4)))
        q = np.percentile(lum, [10, 50, 90, 99])
        print("%-22s %5.3f %5.3f %5.3f %5.3f %6.3f"
              % (n.replace("hawkins_", "").replace(".png", ""),
                 q[0], q[1], q[2], q[3], sat))


if __name__ == "__main__":
    main()
