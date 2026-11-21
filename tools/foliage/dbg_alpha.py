import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import compose2 as C  # noqa: E402
from PIL import Image  # noqa: E402

for rel, kw in [(r"_commons\oak_palustris.jpg", dict(close=9, opening=3)),
                (r"_commons\oak_palustris.jpg", dict(close=3, opening=3))]:
    rgba, bg = C.keyed(os.path.join(C.RAW, rel), "white", **kw)
    a = rgba.getchannel("A")
    h = a.histogram()
    print(rel, kw)
    print("  0:", h[0], "1-9:", sum(h[1:10]), "10-49:", sum(h[10:50]),
          "50-127:", sum(h[50:128]), "128+:", sum(h[128:]))
    # corner alphas
    print("  corners:", [a.getpixel(p) for p in
                         ((5, 5), (a.width - 6, 5), (5, a.height - 6), (a.width - 6, a.height - 6))])
    small = a.resize((80, 80), Image.BOX)
    vals = list(small.getdata())
    print("  downscaled>=110 frac:", sum(1 for v in vals if v >= 110) / len(vals))