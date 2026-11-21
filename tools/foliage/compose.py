"""Compose alpha-cut foliage cards from real CC0/CC photographic sources.

Usage:
    python -I compose.py [--preview] [id ...]
"""
from __future__ import annotations

import argparse
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageStat  # noqa: E402

import lib_foliage as L  # noqa: E402

RAW = r"C:\Users\pc\gta-web\trees_raw"
OUTDIR = r"C:\Users\pc\gta-web\web\assets\foliage"
WORK = os.path.join(RAW, "_work")
SIZE = 1024
LANC = Image.LANCZOS


# ---------------------------------------------------------------- source loading
def _resize_cap(im, cap=1800):
    if max(im.size) > cap:
        s = cap / max(im.size)
        im = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), LANC)
    return im


def keyed_source(path, kind, bg=None, **kw):
    """Return (rgba, effective_bg)."""
    im = _resize_cap(L.load_rgb(path))
    if kind == "alpha":
        a = L.from_alpha(kw.pop("alpha_path"), im.size)
        rgba = im.convert("RGBA")
        rgba.putalpha(a)
        return rgba, (255, 255, 255)
    bg = bg if bg is not None else L.sample_bg(im)
    if kind in ("white", "dist"):
        a = L.key_distance(im, bg, **kw)
    elif kind == "dark":
        a = L.key_dark(im, **kw)
    elif kind == "objdark":
        a = L.key_object_dark(im, **kw)
    else:
        raise ValueError(kind)
    rgba = im.convert("RGBA")
    rgba.putalpha(a)
    rgba = L.decontaminate(rgba, bg)
    return rgba, bg


def source_pieces(src, mode, rng, **kw):
    """Extract pieces from one keyed source."""
    rgba, bg = src
    if mode == "comp":
        pieces = L.pieces_from_components(rgba, **kw)
    elif mode == "patch":
        pieces = L.extract_patches(rgba, rng=rng, **kw)
    else:
        raise ValueError(mode)
    out = []
    for p in pieces:
        p = L.bleed_rgb(p, iters=4, radius=1.2)
        out.append(p)
    return out


# ---------------------------------------------------------------- density field
def make_density(seed, w=SIZE, h=SIZE, lobes=3, edge=0.30):
    """Sum-of-gaussians cluster silhouette used to bias piece placement."""
    rng = random.Random(seed)
    n = 72
    acc = [0.0] * (n * n)
    for _ in range(lobes):
        cx = rng.uniform(0.28, 0.72) * n
        cy = rng.uniform(0.28, 0.72) * n
        sx = rng.uniform(0.13, 0.21) * n
        sy = rng.uniform(0.13, 0.21) * n
        ang = rng.uniform(0, math.pi)
        ca, sa = math.cos(ang), math.sin(ang)
        amp = rng.uniform(0.7, 1.0)
        for y in range(n):
            dy = y - cy
            for x in range(n):
                dx = x - cx
                xr = dx * ca + dy * sa
                yr = -dx * sa + dy * ca
                acc[y * n + x] += amp * math.exp(-((xr / sx) ** 2 + (yr / sy) ** 2))
    mx = max(acc) or 1.0
    acc = [v / mx for v in acc]
    # flatten top a little with a gentle power curve, then cut the tail
    vals = [max(0.0, v - edge) / (1.0 - edge) for v in acc]
    vals = [v ** 0.75 for v in vals]
    m = Image.new("L", (n, n))
    m.putdata([int(255 * v) for v in vals])
    return m.resize((w, h), L.BIC)


def sample_points(mask, count, rng, jitter=0.6, cells=96):
    """Weighted random sample of positions from a density mask."""
    small = mask.resize((cells, cells), Image.BOX)
    data = list(small.get_flattened_data() if hasattr(small, "get_flattened_data")
                else small.getdata())
    pts = [(i % cells, i // cells, v) for i, v in enumerate(data) if v > 4]
    if not pts:
        pts = [(cells // 2, cells // 2, 255)]
    wts = [p[2] ** 2 for p in pts]
    w = mask.width
    out = []
    for _ in range(count):
        bx, by, v = rng.choices(pts, weights=wts, k=1)[0]
        x = (bx + rng.uniform(0.1, 0.9)) * w / cells
        y = (by + rng.uniform(0.1, 0.9)) * w / cells
        out.append((x, y, v / 255.0))
    return out


# ---------------------------------------------------------------- depth shading
def shade(piece, brightness, tint, blur=0.0, contrast=1.0):
    """Blur then grade. RGB was already bled into transparent pixels upstream,
    so a plain RGBA blur cannot pull a dark halo in from empty space."""
    p = piece
    if blur > 0.05:
        p = p.filter(ImageFilter.GaussianBlur(blur))
    if brightness != 1.0 or tint != (1.0, 1.0, 1.0) or contrast != 1.0:
        r, g, b, a = p.split()
        def ch(c, mult):
            if contrast != 1.0:
                lut = [max(0, min(255, int((v - 128) * contrast + 128))) for v in range(256)]
                c = c.point(lut)
            return c.point([max(0, min(255, int(v * mult))) for v in range(256)])
        p = Image.merge("RGBA", (ch(r, brightness * tint[0]),
                                 ch(g, brightness * tint[1]),
                                 ch(b, brightness * tint[2]), a))
    return p




# ---------------------------------------------------------------- stamping
def place_piece(canvas, piece, centre, height_px, angle, brightness=1.0,
                tint=(1, 1, 1), opacity=1.0, blur=0.0, contrast=1.0, flip=False):
    if flip:
        piece = piece.transpose(Image.FLIP_LEFT_RIGHT)
    scale = height_px / float(piece.height)
    nw = max(2, int(round(piece.width * scale)))
    nh = max(2, int(round(piece.height * scale)))
    if nw > 4096 or nh > 4096:
        return
    p = piece.resize((nw, nh), LANC)
    if abs(angle) > 0.2:
        p = p.rotate(angle, resample=Image.BICUBIC, expand=True)
    p = shade(p, brightness, tint, blur=blur, contrast=contrast)
    if opacity < 0.999:
        a = p.getchannel("A").point(lambda v: int(v * opacity))
        p.putalpha(a)
    canvas.alpha_composite(p, (int(round(centre[0] - p.width / 2)),
                               int(round(centre[1] - p.height / 2))))


# ---------------------------------------------------------------- species configs
def cfg(**kw):
    d = dict(
        sources=[], pieces_comp=None, pieces_patch=None,
        lobes=3, seeds=(1,), n_back=14, n_mid=30, n_front=22,
        h_back=(110, 220), h_mid=(130, 300), h_front=(150, 360),
        tint=(1.0, 1.0, 1.0), back_dark=0.55, mid_dark=0.82,
        opacity=(0.55, 0.92), contrast_back=0.85,
        grade=(1.0, 1.0, 1.0), grade_gamma=1.0,
    )
    d.update(kw)
    return d


def rgb(hexs):
    hexs = hexs.lstrip("#")
    return tuple(int(hexs[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


SPECIES = {
    # ---------------------------------------------------------------- oak
    "oak": cfg(
        sources=[
            ("white", r"_commons\oak_alba_spring.jpg", dict(close=7, opening=3),
             "comp", dict(min_area_frac=0.02, max_pieces=24)),
            ("white", r"_commons\oak_palustris.jpg", dict(close=9, opening=3),
             "comp", dict(min_area_frac=0.004, max_pieces=40)),
            ("white", r"_commons\generic_leaves.jpg", dict(close=7, opening=3),
             "comp", dict(min_area_frac=0.0015, max_pieces=60)),
        ],
        lobes=3, seeds=(11,), n_back=16, n_mid=34, n_front=24,
        tint=(0.94, 1.0, 0.90), grade=(0.90, 0.99, 0.86),
    ),
    # ---------------------------------------------------------------- maple
    "maple": cfg(
        sources=[
            ("dist", r"_commons\maple_green_auburn.jpg", dict(close=7, opening=3),
             "comp", dict(min_area_frac=0.004, max_pieces=40)),
            ("dist", r"_commons\maple_leaves.jpg", dict(close=7, opening=3),
             "comp", dict(min_area_frac=0.0015, max_pieces=60)),
            ("white", r"_commons\maple_green_venation.jpg", dict(close=7, opening=3),
             "comp", dict(min_area_frac=0.004, max_pieces=24)),
        ],
        lobes=3, seeds=(23,), n_back=15, n_mid=33, n_front=23,
        tint=(0.98, 1.02, 0.92), grade=(0.94, 1.02, 0.88),
    ),
    # ---------------------------------------------------------------- elm
    "elm": cfg(
        sources=[
            ("dist", r"_commons\elm_princeton.jpg", dict(close=5, opening=3),
             "comp", dict(min_area_frac=0.0015, max_pieces=70)),
            ("dark", r"_commons\ulmus_americana_leaf.jpg", dict(lo=52, hi=110, close=5),
             "comp", dict(min_area_frac=0.004, max_pieces=40)),
            ("dist", r"_commons\elm_princeton_003.jpg", dict(close=5, opening=3),
             "comp", dict(min_area_frac=0.0015, max_pieces=60)),
        ],
        lobes=3, seeds=(37,), n_back=16, n_mid=34, n_front=24,
        tint=(0.97, 1.02, 0.90), grade=(0.92, 1.00, 0.86),
    ),
    # ---------------------------------------------------------------- birch
    "birch": cfg(
        sources=[
            ("white", r"_commons\branch_white.jpg", dict(close=7, opening=3),
             "comp", dict(min_area_frac=0.0015, max_pieces=60)),
            ("dist", r"_commons\birch_river.jpg", dict(close=5, opening=3),
             "comp", dict(min_area_frac=0.0015, max_pieces=70)),
        ],
        lobes=3, seeds=(41,), n_back=16, n_mid=34, n_front=24,
        tint=(1.02, 1.06, 0.93), grade=(0.96, 1.05, 0.88),
    ),
    # ---------------------------------------------------------------- pine
    "pine": cfg(
        sources=[
            ("dark", r"_commons\pine_strobus.jpg", dict(lo=40, hi=92, close=5),
             "patch", dict(min_density=0.24, edge_frac=0.0,
                           count=26, side_range=(0.16, 0.44))),
        ],
        lobes=2, seeds=(53,), n_back=12, n_mid=25, n_front=18,
        h_back=(150, 280), h_mid=(170, 340), h_front=(190, 420),
        tint=(0.93, 1.0, 1.02), grade=(0.88, 1.0, 0.97),
    ),
    # ---------------------------------------------------------------- spruce
    "spruce": cfg(
        sources=[
            ("dark", r"_commons\spruce_pungens.jpg", dict(lo=28, hi=74, close=5),
             "patch", dict(min_density=0.20, edge_frac=0.0,
                           count=22, side_range=(0.16, 0.40))),
            ("alpha", r"_fir_sapling\twigs_diff_2k.jpg",
             dict(alpha_path=os.path.join(RAW, r"_fir_sapling\twigs_alpha_2k.png")),
             "patch", dict(min_density=0.16, edge_frac=0.0,
                           count=18, side_range=(0.14, 0.34))),
        ],
        lobes=2, seeds=(61,), n_back=12, n_mid=24, n_front=17,
        h_back=(140, 260), h_mid=(160, 320), h_front=(180, 400),
        tint=(0.86, 0.97, 1.04), grade=(0.84, 0.99, 1.06),
    ),
    # ---------------------------------------------------------------- shrub
    "shrub": cfg(
        sources=[
            ("dark", r"tree_small_02\textures\tree_small_02_leaves_diff_1k.jpg",
             dict(lo=36, hi=88, close=5),
             "comp", dict(min_area_frac=0.0012, max_pieces=90)),
            ("dark", r"tree_small_02\textures\tree_small_02_branch_diff_1k.jpg",
             dict(lo=58, hi=120, close=5),
             "patch", dict(min_density=0.25, edge_frac=0.0,
                           count=14, side_range=(0.14, 0.36))),
        ],
        lobes=3, seeds=(71,), n_back=18, n_mid=38, n_front=26,
        h_back=(90, 190), h_mid=(110, 250), h_front=(120, 280),
        tint=(0.97, 1.03, 0.88), grade=(0.93, 1.02, 0.85),
    ),
    # ---------------------------------------------------------------- bare
    "bare": cfg(
        sources=[
            ("objdark", r"_commons\bare_tree.jpg", dict(lo=120, hi=190, close=5),
             "patch", dict(min_density=0.08, edge_frac=0.02,
                           count=34, side_range=(0.18, 0.46))),
        ],
        lobes=2, seeds=(83,), n_back=16, n_mid=30, n_front=20,
        h_back=(150, 300), h_mid=(180, 380), h_front=(200, 440),
        tint=(1.0, 0.99, 0.96), grade=(0.98, 0.97, 0.94),
        back_dark=0.72, mid_dark=0.92,
    ),
}


# ---------------------------------------------------------------- compose
def compose(sid, conf, seed_override=None, verbose=True):
    rng = random.Random(seed_override if seed_override is not None else hash(sid) & 0xffff)
    rng.seed(conf["seeds"][0] if seed_override is None else seed_override)

    # --- gather pieces per depth class (re-use same library for all depths)
    library = []
    for kind, rel, kkw, mode, pkw in conf["sources"]:
        path = rel if os.path.isabs(rel) else os.path.join(RAW, rel)
        if not os.path.exists(path):
            print("  ! missing", path)
            continue
        try:
            src = keyed_source(path, kind, **kkw)
            ps = source_pieces(src, mode, rng, **pkw)
            library.extend(ps)
            if verbose:
                print(f"  source {os.path.basename(rel)}: {len(ps)} pieces")
        except Exception as e:  # noqa: BLE001
            print("  ! failed", path, e)
    if not library:
        raise RuntimeError(f"no pieces for {sid}")

    mask = make_density(conf["seeds"][0], lobes=conf["lobes"])
    canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    tint = conf["tint"]

    bands = [
        # (count, height range, brightness lo/hi, opacity lo/hi, blur, contrast)
        (conf["n_back"], conf["h_back"], (conf["back_dark"], conf["back_dark"] + 0.12),
         (conf["opacity"][0], conf["opacity"][1] - 0.1), 1.1, conf["contrast_back"]),
        (conf["n_mid"], conf["h_mid"], (conf["mid_dark"], conf["mid_dark"] + 0.14),
         (conf["opacity"][0] + 0.1, 1.0), 0.25, 1.0),
        (conf["n_front"], conf["h_front"], (0.98, 1.16), (0.95, 1.0), 0.0, 1.04),
    ]
    for bi, (count, hr, br, op, blur, contrast) in enumerate(bands):
        pts = sample_points(mask, count, rng)
        for (x, y, dens) in pts:
            p = rng.choice(library)
            hpx = rng.uniform(*hr) * (0.72 + 0.55 * dens)
            ang = rng.uniform(-28, 28) + (rng.choice((0, 90, 180, 270)) if rng.random() < 0.12 else 0)
            b = rng.uniform(*br)
            place_piece(canvas, p, (x, y), hpx, ang,
                        brightness=b, tint=tint,
                        opacity=rng.uniform(*op),
                        blur=blur * rng.uniform(0.7, 1.25),
                        contrast=contrast,
                        flip=rng.random() < 0.5)

    canvas = L.apply_border_fade(canvas, inner=4, outer=64)
    canvas = grade(canvas, conf["grade"], conf["grade_gamma"])
    canvas = L.bleed_rgb(canvas, iters=3, radius=1.0)
    return canvas


def grade(rgba, mult, gamma=1.0):
    r, g, b, a = rgba.split()
    out = []
    for c, m in zip((r, g, b), mult):
        lut = []
        for v in range(256):
            x = (v / 255.0) ** gamma * m * 255.0
            lut.append(0 if x < 0 else (255 if x > 255 else int(x)))
        out.append(c.point(lut))
    return Image.merge("RGBA", (*out, a))


# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ids", nargs="*")
    ap.add_argument("--out", default=OUTDIR)
    ap.add_argument("--seeds", type=int, default=1)
    args = ap.parse_args()
    ids = args.ids or list(SPECIES)
    os.makedirs(args.out, exist_ok=True)
    for sid in ids:
        print(f"[{sid}]")
        best = None
        for s in range(args.seeds):
            seed = hash((sid, s)) & 0xffff
            img = compose(sid, SPECIES[sid], seed_override=seed)
            cov = L.coverage(img)
            print(f"  seed {s}: coverage {cov*100:.1f}%")
            if best is None or abs(cov * 100 - 70) < abs(best[0] * 100 - 70):
                best = (cov, img)
        img = best[1]
        p = os.path.join(args.out, f"{sid}_card.png")
        img.save(p)
        print(f"  -> {p}  cov={L.coverage(img)*100:.1f}%  "
              f"border={L.border_opaque_fraction(img)*100:.2f}%  "
              f"mean={L.mean_colour(img)}")


if __name__ == "__main__":
    main()
