import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import compose2 as C  # noqa: E402
import lib_foliage as L  # noqa: E402

tests = [
    (r"_commons\oak_palustris.jpg", dict(close=9, opening=3)),
    (r"_commons\oak_palustris2.jpg", dict(close=9, opening=3)),
    (r"_commons\oak_montana.jpg", dict(close=9, opening=3)),
]
for rel, kw in tests:
    rgba, bg = C.keyed(os.path.join(C.RAW, rel), "white", **kw)
    comps = L.label_components(rgba.getchannel("A"), min_area_frac=0.0005)
    print(rel, rgba.size, "bg", bg, "components", len(comps))
    for bb in comps[:8]:
        print("   ", bb, "wh=", bb[2] - bb[0], bb[3] - bb[1])