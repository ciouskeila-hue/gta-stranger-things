import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import compose2 as C  # noqa: E402
from PIL import Image  # noqa: E402

outdir = os.path.join(C.WORK, "alpha")
os.makedirs(outdir, exist_ok=True)
tests = [
    (r"_commons\oak_palustris.jpg", "white", dict(close=9, opening=3)),
    (r"_commons\oak_palustris2.jpg", "white", dict(close=9, opening=3)),
    (r"_commons\oak_montana.jpg", "white", dict(close=9, opening=3)),
    (r"_commons\herb_ulmus.jpg", "white", dict(close=9, opening=3, crop=(0.0, 0.02, 1.0, 0.945))),
]
for rel, kind, kw in tests:
    rgba, bg = C.keyed(os.path.join(C.RAW, rel), kind, **kw)
    a = rgba.getchannel("A")
    # binarize-ish view
    a.point(lambda v: 255 if v >= 110 else 0).resize((400, int(400 * a.height / a.width))).save(
        os.path.join(outdir, os.path.basename(rel).replace(".jpg", "_mask.png")))
    print(rel, "saved")