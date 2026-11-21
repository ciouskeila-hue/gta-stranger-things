"""Crop the reported bad-tree region from the rendered frames and report each
foliage atlas's BORDER opacity - a leaf card whose atlas border is opaque is a
card that will render as a solid box.
"""
import os
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
SHOTS = os.path.join(OUT, "crops")
os.makedirs(SHOTS, exist_ok=True)

FRAMES = [
    (r"C:\Users\pc\Desktop\hawkins_01_street.png", "f01"),
    (r"C:\Users\pc\Desktop\hawkins_02_blocks.png", "f02"),
]


def border_report(path):
    im = Image.open(path).convert("RGBA")
    a = np.asarray(im, dtype=np.uint8)
    h, w = a.shape[:2]
    alpha = a[:, :, 3].astype(np.float32) / 255.0
    wpx = max(2, w // 32)
    ring = np.zeros((h, w), bool)
    ring[:wpx, :] = True
    ring[-wpx:, :] = True
    ring[:, :wpx] = True
    ring[:, -wpx:] = True
    border_opq = float((alpha[ring] > 0.9).mean())
    rgb = a[:, :, :3].astype(np.float32) / 255.0
    g = (rgb[:, :, 1] > rgb[:, :, 0] + 10 / 255.0) & (rgb[:, :, 1] > rgb[:, :, 2] + 10 / 255.0)
    border_green_opq = float((g[ring] & (alpha[ring] > 0.9)).mean())
    return w, h, border_opq, border_green_opq, float(np.median(alpha))


def main():
    for p, tag in FRAMES:
        if not os.path.exists(p):
            print("missing frame", p)
            continue
        im = Image.open(p)
        print("%s size=%s" % (tag, im.size))
        im.crop((1220, 240, 1500, 640)).resize((560, 800), Image.NEAREST).save(
            os.path.join(SHOTS, tag + "_suspect.png"))
    print()
    print("%-36s %-9s %-9s %-9s %-9s" % ("atlas", "size", "borderOpq", "brdGrnOpq", "alphaP50"))
    for f in sorted(os.listdir(OUT)):
        if not f.endswith(".png") or "__" not in f:
            continue
        if not any(k in f for k in ("foliage", "leaves", "twig")):
            continue
        try:
            w, h, bo, bg, p50 = border_report(os.path.join(OUT, f))
        except Exception as exc:  # noqa: BLE001
            print("!!", f, exc)
            continue
        print("%-36s %-9s %-9.2f %-9.2f %-9.2f" % (f[:36], "%dx%d" % (w, h), bo, bg, p50))


if __name__ == "__main__":
    main()