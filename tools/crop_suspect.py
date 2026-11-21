"""Zoom crops of the suspect region in the two town frames, plus a per-tile
contact sheet of the whole horizon so any hard-edged box can be located exactly.
"""
import os
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "crops")
os.makedirs(OUT, exist_ok=True)

FRAMES = [
    (r"C:\Users\pc\Desktop\hawkins_01_street.png", "f01"),
    (r"C:\Users\pc\Desktop\hawkins_02_blocks.png", "f02"),
]


def main():
    for p, tag in FRAMES:
        if not os.path.exists(p):
            print("missing", p)
            continue
        im = Image.open(p).convert("RGB")
        # Exact reported region.
        im.crop((1270, 270, 1460, 590)).resize((190 * 4, 320 * 4), Image.LANCZOS).save(
            os.path.join(OUT, tag + "_exact.png"))
        # Whole horizon band, split into 4 quarters at 2x.
        for q in range(4):
            x0 = q * 480
            im.crop((x0, 250, x0 + 480, 650)).resize((960, 800), Image.LANCZOS).save(
                os.path.join(OUT, "%s_q%d.png" % (tag, q)))
        print("wrote crops for", tag)

    # Flatness metric: a cube face is a large region of near-constant green on a
    # strict rectangular boundary. Report the most "boxy" green blob per frame.
    for p, tag in FRAMES:
        if not os.path.exists(p):
            continue
        a = np.asarray(Image.open(p).convert("RGB"), dtype=np.int16)
        g = (a[:, :, 1] > a[:, :, 0] + 10) & (a[:, :, 1] > a[:, :, 2] + 10)
        # Horizontal run lengths of green: a painted quad gives runs of tens of
        # pixels with identical colour.
        best = (0, 0, 0)
        for y in range(250, 650, 2):
            row = a[y]
            gr = g[y]
            x = 0
            while x < len(gr):
                if gr[x]:
                    x2 = x
                    while x2 < len(gr) and gr[x2]:
                        x2 += 1
                    run = x2 - x
                    if run > best[0]:
                        # colour variance across the run
                        seg = row[x:x2].astype(np.float32)
                        var = float(seg.var(axis=0).sum())
                        best = (run, y, var)
                    x = x2
                else:
                    x += 1
        print("%s longest green run: %d px at y=%d  colour variance=%.0f"
              % (tag, best[0], best[1], best[2]))


if __name__ == "__main__":
    main()