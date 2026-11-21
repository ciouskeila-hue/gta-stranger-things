"""Compose 1024x1024 alpha-cut foliage cards from real photographic sources.

Sources are cut out, decontaminated against their background, then scattered on
a density field so the silhouette is irregular and the frame edge stays clear.

Roles:
  leaf    - whole isolated leaves (one component each) -> detail + bulk
  sprig   - a whole branch/leaf cluster -> used rarely, large, behind
  patch   - random crops from a needle/twig texture -> conifers
"""
from __future__ import annotations

import argparse
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageChops, ImageFilter, ImageStat  # noqa: E402

import lib_foliage as L  # noqa: E402

RAW = r"C:\Users\pc\gta-web\trees_raw"
OUTDIR = r"C:\Users\pc\gta-web\web\assets\foliage"
WORK = os.path.join(RAW, "_work")
SIZE = 1024
LANC = Image.LANCZOS
BIC = Image.BICUBIC


def _cap(im, cap=1600):
    if max(im.size) > cap:
        s = cap / max(im.size)
        im = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), LANC)
    return im


# ------------------------------------------------------------------ keying
def keyed(path, kind, alpha_path=None, bg=None, crop=None, cap=1600, **kw):
    im = _cap(L.load_rgb(path), cap)
    if crop:
        x0, y0, x1, y1 = crop
        im = im.crop((int(x0 * im.width), int(y0 * im.height),
                      int(x1 * im.width), int(y1 * im.height)))
    if kind == "alpha":
        a = L.from_alpha(alpha_path, im.size)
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


# ------------------------------------------------------------------ pieces
def leaf_pieces(rgba, min_px=70, max_px=2200, max_count=12, min_area_frac=0.0015):
    """Whole leaves. Drops the ruler strip and any specks."""
    out = []
    for bb in L.label_components(rgba.getchannel("A"), min_area_frac=min_area_frac):
        w, h = bb[2] - bb[0], bb[3] - bb[1]
        if min(w, h) < min_px or max(w, h) < min_px or max(w, h) > max_px:
            continue
        # ruler / edge artifacts are long and thin
        if max(w, h) / max(1.0, min(w, h)) > 3.2:
            continue
        crop = rgba.crop(bb)
        if ImageStat.Stat(crop.getchannel("A")).mean[0] < 60:
            continue
        out.append(crop)
        if len(out) >= max_count:
            break
    return out


def sprig_pieces(rgba, count=4, side_range=(0.45, 0.8), rng=None, min_density=0.05):
    rng = rng or random.Random(0)
    ps = L.extract_patches(rgba, count=count, side_range=side_range, rng=rng,
                           min_density=min_density, edge_frac=0.0,
                           attempts_factor=14)
    return ps


def patch_pieces(rgba, count, side_range, rng, min_density=0.2):
    return L.extract_patches(rgba, count=count, side_range=side_range, rng=rng,
                             min_density=min_density, edge_frac=0.0,
                             attempts_factor=10)


def prep(pieces):
    return [L.bleed_rgb(p, iters=4, radius=1.2) for p in pieces]


# ------------------------------------------------------------------ density
def density_field(seed, lobes=3, flat=0.75, edge=0.28, squash=1.0):
    rng = random.Random(seed)
    n = 80
    acc = [0.0] * (n * n)
    for _ in range(lobes):
        cx = rng.uniform(0.30, 0.70) * n
        cy = rng.uniform(0.28, 0.68) * n
        sx = rng.uniform(0.15, 0.24) * n
        sy = rng.uniform(0.15, 0.24) * n * squash
        ang = rng.uniform(-0.9, 0.9)
        ca, sa = math.cos(ang), math.sin(ang)
        amp = rng.uniform(0.75, 1.0)
        for y in range(n):
            dy = y - cy
            for x in range(n):
                dx = x - cx
                xr = dx * ca + dy * sa
                yr = -dx * sa + dy * ca
                acc[y * n + x] += amp * math.exp(-((xr / sx) ** 2 + (yr / sy) ** 2))
    mx = max(acc) or 1.0
    vals = [max(0.0, v / mx - edge) / (1.0 - edge) for v in acc]
    vals = [v ** flat for v in vals]
    m = Image.new("L", (n, n))
    m.putdata([int(255 * v) for v in vals])
    return m.resize((SIZE, SIZE), BIC)


def sample_points(mask, count, rng, cells=88):
    small = mask.resize((cells, cells), Image.BOX)
    data = list(small.getdata())
    pts = [(i % cells, i // cells, v) for i, v in enumerate(data) if v > 3]
    if not pts:
        pts = [(cells // 2, cells // 2, 255)]
    wts = [p[2] ** 2 + 1 for p in pts]
    out = []
    for _ in range(count):
        bx, by, v = rng.choices(pts, weights=wts, k=1)[0]
        out.append(((bx + rng.uniform(0.08, 0.92)) * SIZE / cells,
                    (by + rng.uniform(0.08, 0.92)) * SIZE / cells,
                    v / 255.0))
    return out


# ------------------------------------------------------------------ graders
def _mul_lut(m):
    return [max(0, min(255, int(i * m))) for i in range(256)]


def grade_piece(p, bright, tint, contrast=1.0, saturation=1.0):
    r, g, b, a = p.split()
    if contrast != 1.0:
        lut = [max(0, min(255, int((v - 128) * contrast + 128))) for v in range(256)]
        r, g, b = (c.point(lut) for c in (r, g, b))
    if saturation != 1.0:
        lum = ImageChops.add(ImageChops.add(r, g), b).point(lambda v: v // 3)
        luts = []
        for c in (r, g, b):
            pass
        nr = Image.blend(lum, r, saturation)
        ng = Image.blend(lum, g, saturation)
        nb = Image.blend(lum, b, saturation)
        r, g, b = nr, ng, nb
    r = r.point(_mul_lut(bright * tint[0]))
    g = g.point(_mul_lut(bright * tint[1]))
    b = b.point(_mul_lut(bright * tint[2]))
    return Image.merge("RGBA", (r, g, b, a))


def stamp(canvas, piece, cx, cy, height_px, angle, bright=1.0, tint=(1, 1, 1),
          opacity=1.0, blur=0.0, contrast=1.0, saturation=1.0, flip=False):
    if flip:
        piece = piece.transpose(Image.FLIP_LEFT_RIGHT)
    s = height_px / float(piece.height)
    nw, nh = int(piece.width * s), int(max(1, piece.height * s))
    if nw < 3 or nh < 3 or nw > 2000 or nh > 2000:
        return
    p = piece.resize((nw, nh), LANC)
    if abs(angle) > 0.5:
        p = p.rotate(angle, resample=BIC, expand=True)
    p = grade_piece(p, bright, tint, contrast, saturation)
    if blur > 0.05:
        p = p.filter(ImageFilter.GaussianBlur(blur))
    if opacity < 0.999:
        p.putalpha(p.getchannel("A").point(_mul_lut(opacity)))
    canvas.alpha_composite(p, (int(cx - p.width / 2), int(cy - p.height / 2)))


# ------------------------------------------------------------------ config
def src(path, kind="white", role="leaf", crop=None, bg=None, cap=1600, **kw):
    d = dict(path=path, kind=kind, role=role, crop=crop, bg=bg, cap=cap)
    d.update(kw)
    d["key"] = {k: v for k, v in kw.items()}
    return d


def species(**kw):
    d = dict(
        sources=[],
        leaves=None, sprigs=None, patches=None,
        seed=1, lobes=3, flat=0.75, edge=0.28,
        n_back=18, n_mid=40, n_front=30,
        h_leaf=(56, 132),
        leaf_tint=(1.0, 1.0, 1.0),
        back=(0.42, 0.60), mid=(0.62, 0.86), front=(0.95, 1.18),
        sat_back=0.72, sat_front=1.05,
        opacity=(0.62, 1.0),
        n_sprig=0, sprig_h=(300, 560),
        grade=(1.0, 1.0, 1.0), gamma=1.0,
    )
    d.update(kw)
    return d


def leafsrc(path, kind="white", crop=None, bg=None, lo=90, hi=900, n=12, **kw):
    d = dict(path=path, kind=kind, crop=crop, bg=bg, lo=lo, hi=hi, n=n)
    d.update(kw)
    return d


def sprigsrc(path, kind="white", crop=None, bg=None, n=3, side=(0.5, 0.85), **kw):
    d = dict(path=path, kind=kind, crop=crop, bg=bg, n=n, side=side)
    d.update(kw)
    return d


def patchsrc(path, kind="dark", crop=None, alpha_path=None, n=24,
             side=(0.16, 0.42), dens=0.2, **kw):
    d = dict(path=path, kind=kind, crop=crop, alpha_path=alpha_path, n=n,
             side=side, dens=dens)
    d.update(kw)
    return d


SPECIES = {
    "oak": species(
        leaves=[
            leafsrc(r"_commons\oak_palustris.jpg", lo=700, hi=2400, n=4,
                    close=9, opening=3),
            leafsrc(r"_commons\oak_palustris2.jpg", lo=700, hi=2400, n=4,
                    close=9, opening=3),
            leafsrc(r"_commons\oak_montana.jpg", lo=700, hi=2400, n=4,
                    close=9, opening=3),
        ],
        sprigs=[
            sprigsrc(r"_commons\generic_leaves.jpg", n=4, side=(0.45, 0.7),
                     close=7, opening=3),
            sprigsrc(r"_commons\oak_alba_spring.jpg", n=3, side=(0.45, 0.7),
                     close=7, opening=3),
        ],
        seed=1101, lobes=3, h_leaf=(70, 170), n_sprig=5,
        leaf_tint=(0.93, 1.0, 0.92), back=(0.36, 0.56), mid=(0.60, 0.86),
        front=(0.96, 1.16), grade=(0.90, 0.99, 0.88),
    ),
    "maple": species(
        leaves=[
            leafsrc(r"_commons\maple_leaves.jpg", kind="dist", lo=110, hi=2200, n=8,
                    close=7, opening=3),
            leafsrc(r"_commons\maple_green_venation.jpg", lo=300, hi=2200, n=4,
                    close=7, opening=3),
        ],
        sprigs=[
            sprigsrc(r"_commons\maple_green_auburn.jpg", kind="dist", n=5,
                     side=(0.45, 0.72), close=7, opening=3),
            sprigsrc(r"_commons\maple_leaves.jpg", kind="dist", n=3,
                     side=(0.45, 0.7), close=7, opening=3),
        ],
        seed=2203, lobes=3, h_leaf=(64, 150), n_sprig=5,
        leaf_tint=(0.98, 1.03, 0.90), back=(0.40, 0.60), mid=(0.64, 0.90),
        front=(0.98, 1.18), grade=(0.94, 1.02, 0.88),
    ),
    "elm": species(
        leaves=[
            leafsrc(r"_commons\herb_ulmus.jpg", lo=700, hi=2400, n=4,
                    crop=(0.0, 0.02, 1.0, 0.945), close=9, opening=3),
            leafsrc(r"_commons\ulmus_americana_leaf.jpg", kind="dark", lo=100, hi=2400,
                    n=4, close=5, opening=3),
            leafsrc(r"_commons\elm_princeton.jpg", kind="dist", lo=100, hi=1600, n=8,
                    close=5, opening=3),
        ],
        sprigs=[
            sprigsrc(r"_commons\elm_princeton_002.jpg", kind="dist", n=4,
                     side=(0.45, 0.7), close=5, opening=3),
        ],
        seed=3307, lobes=3, h_leaf=(58, 140), n_sprig=4,
        leaf_tint=(0.97, 1.02, 0.90), back=(0.38, 0.58), mid=(0.62, 0.88),
        front=(0.98, 1.18), grade=(0.92, 1.00, 0.86),
    ),
    "birch": species(
        leaves=[
            leafsrc(r"_commons\herb_betula.jpg", lo=700, hi=2400, n=4,
                    crop=(0.0, 0.01, 1.0, 0.95), close=9, opening=3),
            leafsrc(r"_commons\birch_river.jpg", kind="dist", lo=90, hi=900, n=10,
                    close=5, opening=3),
        ],
        sprigs=[
            sprigsrc(r"_commons\branch_white.jpg", n=5, side=(0.42, 0.68),
                     close=7, opening=3),
            sprigsrc(r"_commons\birch_river.jpg", kind="dist", n=3,
                     side=(0.45, 0.72), close=5, opening=3),
        ],
        seed=4409, lobes=3, h_leaf=(52, 120), n_sprig=6,
        leaf_tint=(1.02, 1.06, 0.94), back=(0.42, 0.62), mid=(0.66, 0.92),
        front=(1.0, 1.20), grade=(0.96, 1.05, 0.88),
    ),
    "pine": species(
        patches=[
            patchsrc(r"_commons\pine_strobus.jpg", kind="dark", lo=40, hi=92,
                     n=30, side=(0.14, 0.40), dens=0.22, close=5),
        ],
        seed=5501, lobes=2, h_leaf=(150, 330), n_back=14, n_mid=28, n_front=20,
        leaf_tint=(0.92, 1.0, 1.03), back=(0.40, 0.58), mid=(0.62, 0.86),
        front=(0.96, 1.14), grade=(0.88, 1.0, 0.97), sat_front=1.0,
    ),
    "spruce": species(
        patches=[
            patchsrc(r"_commons\spruce_pungens.jpg", kind="dark", lo=26, hi=72,
                     n=26, side=(0.14, 0.38), dens=0.18, close=5),
            patchsrc(r"_fir_sapling\twigs_diff_2k.jpg", kind="alpha",
                     alpha_path=os.path.join(RAW, r"_fir_sapling\twigs_alpha_2k.png"),
                     n=20, side=(0.13, 0.32), dens=0.16),
        ],
        seed=6607, lobes=2, h_leaf=(135, 300), n_back=14, n_mid=26, n_front=19,
        leaf_tint=(0.84, 0.97, 1.05), back=(0.38, 0.56), mid=(0.60, 0.84),
        front=(0.94, 1.12), grade=(0.84, 0.99, 1.07), sat_front=1.02,
    ),
    "shrub": species(
        leaves=[
            leafsrc(r"island_tree_01\textures\island_tree_01_leaves_diff_1k.jpg",
                    kind="dark", lo=14, hi=2000, n=26, close=3, opening=3),
        ],
        sprigs=[],
        patches=[
            patchsrc(r"tree_small_02\textures\tree_small_02_leaves_diff_1k.jpg",
                     kind="dark", lo=45, hi=100, n=16,
                     side=(0.16, 0.38), dens=0.2, close=3),
        ],
        seed=7703, lobes=3, h_leaf=(44, 100), n_back=24, n_mid=44, n_front=30,
        leaf_tint=(0.96, 1.04, 0.88), back=(0.42, 0.62), mid=(0.64, 0.90),
        front=(0.98, 1.16), grade=(0.93, 1.02, 0.86),
    ),
    "bare": species(
        patches=[
            patchsrc(r"_commons\bare_tree.jpg", kind="objdark", lo=118, hi=190,
                     n=40, side=(0.18, 0.46), dens=0.05, close=5),
        ],
        seed=8809, lobes=2, h_leaf=(160, 380), n_back=16, n_mid=30, n_front=20,
        leaf_tint=(1.0, 0.99, 0.95), back=(0.52, 0.68), mid=(0.74, 0.92),
        front=(0.98, 1.10), grade=(0.98, 0.97, 0.93), sat_front=0.55,
    ),
}


# ------------------------------------------------------------------ library
def build_library(conf, rng, verbose=True):
    leaves, sprigs, patches = [], [], []
    for group, bucket in (("leaves", leaves), ("sprigs", sprigs), ("patches", patches)):
        for spec in conf.get(group) or []:
            if spec is None:
                continue
            path = spec["path"]
            if not os.path.isabs(path):
                path = os.path.join(RAW, path)
            if not os.path.exists(path):
                print("  ! missing", path)
                continue
            kv = {k: v for k, v in spec.items()
                  if k not in ("path", "kind", "crop", "bg", "lo", "hi", "n",
                               "side", "dens", "alpha_path")}
            try:
                rgba, bg = keyed(path, spec["kind"], alpha_path=spec.get("alpha_path"),
                                 crop=spec.get("crop"), bg=spec.get("bg"), **kv)
                if group == "leaves":
                    ps = leaf_pieces(rgba, min_px=spec["lo"], max_px=spec["hi"],
                                     max_count=spec["n"])
                elif group == "sprigs":
                    ps = sprig_pieces(rgba, spec["n"], spec["side"], rng,
                                      min_density=spec.get("dens", 0.05))
                else:
                    ps = patch_pieces(rgba, spec["n"], spec["side"], rng,
                                      min_density=spec["dens"])
                bucket.extend(prep(ps))
                if verbose:
                    print(f"  {group:7s} {os.path.basename(path):38s} {len(ps):3d}")
            except Exception as e:  # noqa: BLE001
                print("  ! failed", path, type(e).__name__, e)
    return leaves, sprigs, patches


# ------------------------------------------------------------------ compose
def compose(sid, conf, seed=None, verbose=True):
    seed = conf["seed"] if seed is None else seed
    rng = random.Random(seed)
    leaves, sprigs, patches = build_library(conf, rng, verbose)
    detail = leaves + patches
    if not detail and not sprigs:
        raise RuntimeError(f"no sources for {sid}")

    field = density_field(seed, lobes=conf["lobes"], flat=conf["flat"],
                          edge=conf["edge"])
    canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    tint = conf["leaf_tint"]

    def pick(lst):
        return rng.choice(lst)

    # 1) structural sprigs, big and dim, behind everything
    if sprigs and conf["n_sprig"]:
        for (x, y, d) in sample_points(field, conf["n_sprig"], rng):
            h = rng.uniform(*conf["sprig_h"]) * (0.7 + 0.5 * d)
            stamp(canvas, pick(sprigs), x, y, h, rng.uniform(-12, 12),
                  bright=rng.uniform(0.52, 0.72), tint=tint,
                  opacity=rng.uniform(0.55, 0.85), contrast=0.92,
                  saturation=0.8, flip=rng.random() < 0.5)

    # 2) back layer detail
    for (x, y, d) in sample_points(field, conf["n_back"], rng):
        h = rng.uniform(*conf["h_leaf"]) * (0.72 + 0.5 * d)
        stamp(canvas, pick(detail), x, y, h, rng.uniform(-55, 55),
              bright=rng.uniform(*conf["back"]), tint=tint,
              opacity=rng.uniform(*conf["opacity"]),
              contrast=0.90, saturation=conf["sat_back"],
              blur=rng.uniform(0.6, 1.4), flip=rng.random() < 0.5)

    # 3) mid layer
    for (x, y, d) in sample_points(field, conf["n_mid"], rng):
        h = rng.uniform(*conf["h_leaf"]) * (0.80 + 0.5 * d)
        stamp(canvas, pick(detail), x, y, h, rng.uniform(-70, 70),
              bright=rng.uniform(*conf["mid"]), tint=tint,
              opacity=rng.uniform(0.85, 1.0),
              contrast=0.98, saturation=0.95,
              blur=rng.uniform(0.15, 0.45), flip=rng.random() < 0.5)

    # 4) front layer, crisp
    for (x, y, d) in sample_points(field, conf["n_front"], rng):
        h = rng.uniform(*conf["h_leaf"]) * (0.85 + 0.45 * d)
        stamp(canvas, pick(detail), x, y, h, rng.uniform(-80, 80),
              bright=rng.uniform(*conf["front"]), tint=tint,
              opacity=1.0, contrast=1.04, saturation=conf["sat_front"],
              flip=rng.random() < 0.5)

    canvas = L.apply_border_fade(canvas, inner=3, outer=58)
    canvas = grade(canvas, conf["grade"], conf["gamma"])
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


# ------------------------------------------------------------------ cli
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("ids", nargs="*")
    ap.add_argument("--out", default=OUTDIR)
    ap.add_argument("--tries", type=int, default=1)
    args = ap.parse_args()
    ids = args.ids or list(SPECIES)
    os.makedirs(args.out, exist_ok=True)
    for sid in ids:
        print(f"[{sid}]")
        best = None
        for t in range(args.tries):
            img = compose(sid, SPECIES[sid], seed=SPECIES[sid]["seed"] + t * 97)
            cov = L.coverage(img)
            score = abs(cov * 100 - 70)
            print(f"  try {t}: coverage {cov*100:.1f}%")
            if best is None or score < best[0]:
                best = (score, img)
        img = best[1]
        p = os.path.join(args.out, f"{sid}_card.png")
        img.save(p)
        print(f"  -> {p}\n     cov={L.coverage(img)*100:.1f}%  "
              f"border={L.border_opaque_fraction(img)*100:.2f}%  "
              f"mean={L.mean_colour(img)}  bytes={os.path.getsize(p)}")


if __name__ == "__main__":
    main()