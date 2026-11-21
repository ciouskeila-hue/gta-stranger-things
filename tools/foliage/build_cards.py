"""Build 1024x1024 alpha-cut foliage cards from real photographic sources.

Each card is a scatter of cut pieces (whole leaves, needle sprigs, branch
crops) placed on a soft density field, layered back->mid->front with depth
shading, then edge-faded and colour-graded.  RGB is bled into transparent
pixels at every stage so bilinear filtering never pulls a halo.

    python -I build_cards.py [--only oak maple] [--out DIR] [--preview]
"""
from __future__ import annotations

import argparse
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageChops, ImageDraw, ImageFilter  # noqa: E402

import cutout as Q  # noqa: E402
import lib_foliage as L  # noqa: E402

RAW = r"C:\Users\pc\gta-web\trees_raw"
OUTDIR = r"C:\Users\pc\gta-web\web\assets\foliage"
SIZE = 1024
LANC = Image.LANCZOS
BIC = Image.BICUBIC


# ================================================================== loading
def _open(path, cap=1900, crop=None):
    im = Image.open(path).convert("RGB")
    if max(im.size) > cap:
        s = cap / max(im.size)
        im = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), LANC)
    if crop:
        x0, y0, x1, y1 = crop
        im = im.crop((int(x0 * im.width), int(y0 * im.height),
                      int(x1 * im.width), int(y1 * im.height)))
    return im


def cutout(path, mode="auto", crop=None, cap=1900, bg_hint=None, **kw):
    """Key a source and decontaminate its edges. Returns RGBA."""
    im = _open(path, cap, crop)
    if mode == "scan":
        a = Q.key_scan(im, **kw)
        bg = bg_hint or (252, 252, 250)
    elif mode == "alpha":
        am = Image.open(kw.pop("alpha_path")).convert("L")
        a = Q.alpha_from_map(am, im.size, lo=kw.pop("lo", 6), hi=kw.pop("hi", 70))
        # the needle texture is authored on a mid-grey card, not white
        bg = bg_hint or (128, 128, 128)
    elif mode == "luma":
        a = Q.key_luma(im, **kw)
        bg = bg_hint or (20, 20, 20)
    else:
        pal = Q.border_palette(im)
        a = Q.key_auto(im, pal, **kw)
        bg = bg_hint or pal[0]
    rgba = im.convert("RGBA")
    rgba.putalpha(a)
    return Q.decontaminate(rgba, bg)


# ================================================================== pieces
def whole_components(rgba, min_frac=0.002, max_frac=1.0, thresh=100,
                     accept=None, limit=24):
    """Component crops that pass the cutout quality gate."""
    out = []
    total = rgba.width * rgba.height
    for bb in L.label_components(rgba.getchannel("A"), max_side=480,
                                 min_area_frac=min_frac, thresh=thresh)[:limit]:
        area = (bb[2] - bb[0]) * (bb[3] - bb[1])
        if area > max_frac * total:
            continue
        c = rgba.crop(bb)
        if accept and not accept(c):
            continue
        if not Q.piece_ok(c, min_cov=0.16, max_cov=0.97, max_edge=0.70):
            continue
        out.append(c)
    return out


def good_leaf(min_cov=0.16):
    def f(rgba):
        w, h = rgba.size
        if min(w, h) < 60:
            return False
        ar = max(w, h) / float(min(w, h))
        return Q.piece_ok(rgba, min_cov=min_cov, max_cov=0.96, max_edge=0.62) and ar < 6.0
    return f


def sprig_crops(rgba, n, rng, lo=0.28, hi=0.66, win=(0.26, 0.82), max_edge=0.55):
    """Distinct, well-framed foliage windows (no rectangular leak-through)."""
    out = []
    seen = []
    for _ in range(n * 6):
        if len(out) >= n:
            break
        c = Q.statistic_crop(rgba, rng, lo=lo, hi=hi, want=win, max_edge=max_edge)
        if c is None:
            continue
        c = Q.trim_alpha(c)
        if c is None or min(c.size) < 48:
            continue
        # avoid near-duplicate crops
        sig = (c.width // 8, c.height // 8,
               sum(c.getchannel("A").resize((8, 8), Image.BOX).getdata()))
        if any(abs(sig[2] - s[2]) < 90 and abs(sig[0] - s[0]) < 3 and
               abs(sig[1] - s[1]) < 3 for s in seen):
            continue
        seen.append(sig)
        out.append(c)
    return out


def needle_patches(rgba, n, side_range, rng, inner=0.30, power=1.6,
                   want=(0.20, 0.80)):
    """Radial windows around genuinely dense needle clusters."""
    out = []
    base = min(rgba.size)
    a = rgba.getchannel("A")
    dens = a.resize((56, 56), Image.BOX)
    cells = list(dens.getdata())
    cand = [(i % 56, i // 56, v) for i, v in enumerate(cells) if v > 255 * 0.18]
    if not cand:
        return out
    wts = [c[2] ** 2 for c in cand]
    for _ in range(n):
        bx, by, _v = rng.choices(cand, weights=wts, k=1)[0]
        s = int(base * rng.uniform(*side_range))
        cx = int((bx + rng.random()) * rgba.width / 56)
        cy = int((by + rng.random()) * rgba.height / 56)
        x0 = max(0, min(rgba.width - s, cx - s // 2))
        y0 = max(0, min(rgba.height - s, cy - s // 2))
        crop = rgba.crop((x0, y0, x0 + s, y0 + s))
        bm = _wobble_radial(s, rng, inner=inner, power=power)
        crop.putalpha(ImageChops.multiply(crop.getchannel("A"), bm))
        crop = Q.trim_alpha(crop)
        if crop is None:
            continue
        cov = Q.coverage(crop)
        if not (want[0] <= cov <= want[1]):
            continue
        out.append(crop)
    return out


def _wobble_radial(s, rng, inner=0.30, power=1.6, wobble=0.20):
    n = 64
    m = Image.new("L", (n, n))
    px = m.load()
    seed = rng.random()
    for yy in range(n):
        for xx in range(n):
            dx = (xx + 0.5) / n * 2 - 1
            dy = (yy + 0.5) / n * 2 - 1
            r = math.sqrt(dx * dx + dy * dy)
            ang = math.atan2(dy, dx)
            rr = r * (1.0 + wobble * math.sin(ang * 3.0 + seed * 6.28)
                      * math.sin(ang * 2.0 - seed * 3.1))
            if rr <= inner:
                v = 1.0
            elif rr >= 1.0:
                v = 0.0
            else:
                v = (1.0 - (rr - inner) / (1.0 - inner)) ** power
            px[xx, yy] = int(255 * v)
    return m.resize((s, s), BIC)


def finish(pieces, feather=0.0):
    out = []
    for p in pieces:
        if feather > 0.05:
            p = p.filter(ImageFilter.GaussianBlur(feather))
            p.putalpha(p.getchannel("A"))
        out.append(Q.bleed(p, iters=4, radius=1.2))
    return out


# ================================================================== density
def density_field(seed, lobes=3, flat=0.72, edge=0.26):
    rng = random.Random(seed)
    n = 84
    acc = [0.0] * (n * n)
    for _ in range(lobes):
        cx = rng.uniform(0.31, 0.69) * n
        cy = rng.uniform(0.30, 0.67) * n
        sx = rng.uniform(0.15, 0.235) * n
        sy = rng.uniform(0.15, 0.235) * n
        ang = rng.uniform(-0.8, 0.8)
        ca, sa = math.cos(ang), math.sin(ang)
        amp = rng.uniform(0.78, 1.0)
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


def sample_points(mask, count, rng, cells=90):
    small = mask.resize((cells, cells), Image.BOX)
    data = list(small.getdata())
    pts = [(i % cells, i // cells, v) for i, v in enumerate(data) if v > 3]
    if not pts:
        pts = [(cells // 2, cells // 2, 255)]
    wts = [p[2] ** 2 + 1 for p in pts]
    out = []
    for _ in range(count):
        bx, by, v = rng.choices(pts, weights=wts, k=1)[0]
        out.append(((bx + rng.uniform(0.1, 0.9)) * SIZE / cells,
                    (by + rng.uniform(0.1, 0.9)) * SIZE / cells,
                    v / 255.0))
    return out


# ================================================================== drawing
def _mul(m):
    return [max(0, min(255, int(i * m))) for i in range(256)]


def tone(p, bright, tint, contrast=1.0, saturation=1.0, gamma=1.0):
    r, g, b, a = p.split()
    if contrast != 1.0 or gamma != 1.0:
        lut = []
        for v in range(256):
            x = (v / 255.0) ** gamma
            x = (x - 0.5) * contrast + 0.5
            lut.append(max(0, min(255, int(x * 255))))
        r, g, b = (c.point(lut) for c in (r, g, b))
    if saturation != 1.0:
        lum = ImageChops.add(ImageChops.add(r, g), b).point(lambda v: v // 3)
        r = Image.blend(lum, r, saturation)
        g = Image.blend(lum, g, saturation)
        b = Image.blend(lum, b, saturation)
    r = r.point(_mul(bright * tint[0]))
    g = g.point(_mul(bright * tint[1]))
    b = b.point(_mul(bright * tint[2]))
    return Image.merge("RGBA", (r, g, b, a))


def place(canvas, piece, cx, cy, hpx, angle, bright=1.0, tint=(1, 1, 1),
          opacity=1.0, blur=0.0, contrast=1.0, saturation=1.0, gamma=1.0,
          flip=False):
    if flip:
        piece = piece.transpose(Image.FLIP_LEFT_RIGHT)
    s = hpx / float(piece.height)
    nw = int(round(piece.width * s))
    nh = int(round(piece.height * s))
    if nw < 4 or nh < 4 or nw > 1800 or nh > 1800:
        return
    p = piece.resize((nw, nh), LANC)
    if abs(angle) > 0.5:
        p = p.rotate(angle, resample=BIC, expand=True)
    p = tone(p, bright, tint, contrast, saturation, gamma)
    if blur > 0.05:
        p = p.filter(ImageFilter.GaussianBlur(blur))
    if opacity < 0.999:
        p.putalpha(p.getchannel("A").point(_mul(opacity)))
    canvas.alpha_composite(p, (int(cx - p.width / 2), int(cy - p.height / 2)))


# ================================================================== species
def spec(**kw):
    d = dict(
        pieces=[], seed=1, lobes=3, flat=0.72, edge=0.26,
        n_back=20, n_mid=44, n_front=32,
        h=(56, 140), h_sprig=(260, 520), n_sprig=6,
        tint=(1.0, 1.0, 1.0),
        back=(0.40, 0.58), mid=(0.64, 0.88), front=(0.97, 1.16),
        sat_back=0.75, sat_front=1.03,
        gamma_back=1.04, gamma_front=0.99,
        op_back=(0.60, 0.95), op_mid=(0.88, 1.0),
        grade=(1.0, 1.0, 1.0), grade_gamma=1.0,
        blur_back=(0.6, 1.3), blur_mid=(0.12, 0.38),
        angle=(-80, 80), seed_leaf=None,
    )
    d.update(kw)
    return d


# --- piece recipe: (role, path, mode, crop, kwargs)
P = lambda path, mode="auto", crop=None, **kw: dict(path=path, mode=mode, crop=crop, **kw)

CARDS = {
    # ---------------------------------------------------------------- white oak
    "oak": spec(
        pieces=[
            P(r"_commons\oak_palustris.jpg", "auto", close=9, opening=3, feather=0.8),
            P(r"_commons\oak_palustris2.jpg", "auto", close=9, opening=3, feather=0.8),
            P(r"_commons\oak_montana.jpg", "scan", close=7),
            P(r"_commons\generic_leaves.jpg", "auto", close=7, role="sprig"),
            P(r"_commons\oak_alba_spring.jpg", "auto", close=7, role="sprig"),
        ],
        seed=11013, lobes=3, h=(66, 160), n_back=20, n_mid=46, n_front=34,
        n_sprig=6, h_sprig=(280, 560),
        tint=(0.93, 1.00, 0.92),
        back=(0.36, 0.55), mid=(0.62, 0.86), front=(0.96, 1.15),
        grade=(0.90, 0.995, 0.87),
    ),
    # ---------------------------------------------------------------- red/sugar maple
    "maple": spec(
        pieces=[
            P(r"_commons\herb_acer2.jpg", "scan", crop=(0.0, 0.0, 1.0, 0.99), close=7),
            P(r"_commons\maple_green_venation.jpg", "auto", close=7, opening=3, feather=0.8),
            P(r"_commons\maple_green_auburn.jpg", "auto", close=7, opening=3, role="sprig"),
            P(r"_commons\maple_leaves.jpg", "auto", close=7, opening=3, role="sprig"),
        ],
        seed=22039, lobes=3, h=(62, 148), n_back=19, n_mid=44, n_front=33,
        n_sprig=6, h_sprig=(260, 540),
        tint=(0.98, 1.03, 0.90),
        back=(0.39, 0.58), mid=(0.64, 0.89), front=(0.98, 1.17),
        grade=(0.94, 1.02, 0.88),
    ),
    # ---------------------------------------------------------------- American elm
    "elm": spec(
        pieces=[
            P(r"_commons\herb_ulmus2.jpg", "scan", crop=(0.0, 0.0, 1.0, 0.99), close=7),
            P(r"_commons\herb_ulmus3.jpg", "scan", crop=(0.0, 0.0, 1.0, 0.99), close=7),
            P(r"_commons\herb_ulmus.jpg", "scan", crop=(0.0, 0.02, 1.0, 0.945), close=7),
            P(r"_commons\ulmus_americana_leaf.jpg", "luma", lo=60, hi=125,
              close=5, opening=3, invert=True, feather=0.8),
            P(r"_commons\elm_princeton.jpg", "auto", close=5, opening=3, role="sprig"),
        ],
        seed=33071, lobes=3, h=(56, 132), n_back=20, n_mid=45, n_front=33,
        n_sprig=6, h_sprig=(260, 540),
        tint=(0.97, 1.02, 0.90),
        back=(0.38, 0.57), mid=(0.63, 0.88), front=(0.98, 1.17),
        grade=(0.92, 1.00, 0.86),
    ),
    # ---------------------------------------------------------------- river birch
    "birch": spec(
        pieces=[
            P(r"_commons\herb_betula2.jpg", "scan", crop=(0.0, 0.0, 1.0, 0.99), close=7),
            P(r"_commons\herb_betula4.jpg", "scan", crop=(0.0, 0.0, 1.0, 0.99), close=7),
            P(r"_commons\herb_betula.jpg", "scan", crop=(0.0, 0.01, 1.0, 0.95), close=7),
            P(r"_commons\branch_white.jpg", "auto", close=7, role="sprig"),
            P(r"_commons\birch_river.jpg", "auto", close=5, opening=3, role="sprig"),
        ],
        seed=44087, lobes=3, h=(50, 116), n_back=20, n_mid=46, n_front=34,
        n_sprig=7, h_sprig=(250, 520),
        tint=(1.02, 1.06, 0.93),
        back=(0.42, 0.61), mid=(0.66, 0.91), front=(1.0, 1.19),
        grade=(0.96, 1.05, 0.88),
    ),
    # ---------------------------------------------------------------- white pine
    "pine": spec(
        pieces=[
            P(r"_pine_sapling\twig_diff_4k.jpg", "alpha", role="needle",
              alpha_path=os.path.join(RAW, r"_pine_sapling\twig_alpha_4k.png")),
            P(r"_commons\pine_strobus.jpg", "luma", lo=42, hi=100, close=5, opening=3,
              role="needle"),
        ],
        seed=55049, lobes=2, h=(150, 340), n_back=14, n_mid=30, n_front=22,
        n_sprig=0, tint=(0.92, 1.00, 1.03),
        back=(0.38, 0.56), mid=(0.60, 0.84), front=(0.95, 1.13),
        needle_side=(0.16, 0.42),
        grade=(0.88, 1.00, 0.97),
    ),
    # ---------------------------------------------------------------- blue spruce
    "spruce": spec(
        pieces=[
            P(r"_fir_sapling\twigs_diff_2k.jpg", "alpha", role="needle",
              alpha_path=os.path.join(RAW, r"_fir_sapling\twigs_alpha_2k.png")),
            P(r"_commons\spruce_pungens.jpg", "luma", lo=28, hi=78, close=5, opening=3,
              role="needle"),
        ],
        seed=66083, lobes=2, h=(135, 310), n_back=14, n_mid=28, n_front=21,
        n_sprig=0, tint=(0.84, 0.97, 1.05),
        back=(0.36, 0.54), mid=(0.58, 0.82), front=(0.93, 1.11),
        needle_side=(0.15, 0.38),
        grade=(0.84, 0.99, 1.07),
    ),
    # ---------------------------------------------------------------- shrub
    "shrub": spec(
        pieces=[
            P(r"island_tree_01\textures\island_tree_01_leaves_diff_1k.jpg", "luma",
              lo=16, hi=62, close=3, opening=3, role="leaf"),
            P(r"tree_small_02\textures\tree_small_02_leaves_diff_1k.jpg", "luma",
              lo=42, hi=100, close=3, opening=3, role="needle"),
            P(r"tree_small_02\textures\tree_small_02_branch_diff_1k.jpg", "luma",
              lo=58, hi=120, close=3, opening=3, role="sprig"),
        ],
        seed=77041, lobes=3, h=(42, 96), n_back=26, n_mid=48, n_front=34,
        n_sprig=5, h_sprig=(200, 420), tint=(0.96, 1.04, 0.88),
        back=(0.42, 0.62), mid=(0.64, 0.90), front=(0.98, 1.16),
        needle_side=(0.14, 0.36),
        grade=(0.93, 1.02, 0.86),
    ),
    # ---------------------------------------------------------------- bare / dead
    "bare": spec(
        pieces=[
            P(r"_commons\bare_tree.jpg", "auto", close=5, opening=3, role="needle"),
        ],
        seed=88069, lobes=2, h=(150, 380), n_back=16, n_mid=32, n_front=22,
        n_sprig=0, tint=(1.0, 0.99, 0.95),
        back=(0.50, 0.66), mid=(0.74, 0.92), front=(0.98, 1.10),
        sat_back=0.35, sat_front=0.60, needle_side=(0.18, 0.46),
        grade=(0.98, 0.97, 0.93), edge=0.18,
    ),
}

METADATA = {
    "oak": ("Quercus alba", "broadleaf", "White oak"),
    "maple": ("Acer rubrum / Acer saccharum", "broadleaf", "Red & sugar maple"),
    "elm": ("Ulmus americana", "broadleaf", "American elm"),
    "birch": ("Betula nigra", "broadleaf", "River birch"),
    "pine": ("Pinus strobus", "conifer", "Eastern white pine"),
    "spruce": ("Picea pungens", "conifer", "Blue spruce"),
    "shrub": ("Mixed understory", "shrub", "Generic shrub / underbrush"),
    "bare": ("Mixed deciduous", "bare", "Bare / dead branches"),
}


# ================================================================== build
def make_library(conf, rng, verbose=True):
    leaves, sprigs, needles = [], [], []
    for p in conf["pieces"]:
        path = p["path"] if os.path.isabs(p["path"]) else os.path.join(RAW, p["path"])
        if not os.path.exists(path):
            print("  ! missing", path)
            continue
        role = p.get("role", "leaf")
        kw = {k: v for k, v in p.items()
              if k not in ("path", "mode", "crop", "role", "alpha_path")}
        try:
            if p["mode"] == "alpha":
                rgba = cutout(path, "alpha", alpha_path=p["alpha_path"])
            else:
                rgba = cutout(path, p["mode"], crop=p.get("crop"), **kw)
            if role == "needle":
                ps = needle_patches(rgba, 26, conf.get("needle_side", (0.15, 0.40)),
                                    rng, inner=0.30, power=1.45)
                needle_finish = finish(ps)
                needles.extend(needle_finish)
            elif role == "sprig":
                ps = sprig_crops(rgba, 8, rng, lo=0.30, hi=0.70,
                                 win=(0.24, 0.84), max_edge=0.55)
                sprigs.extend(finish(ps))
            else:
                ps = whole_components(rgba, accept=good_leaf(), limit=20)
                if not ps:
                    ps = sprig_crops(rgba, 3, rng, lo=0.34, hi=0.62,
                                     win=(0.30, 0.88))
                leaves.extend(finish(ps, feather=0.35))
            if verbose:
                n = len(needle_finish) if role == "needle" else len(ps)
                print(f"  {role:7s} {os.path.basename(path):36s} {n:3d}")
        except Exception as e:  # noqa: BLE001
            print("  ! failed", path, type(e).__name__, e)
    detail = leaves + needles
    return detail, sprigs


def compose(sid, conf, seed=None, verbose=True):
    seed = conf["seed"] if seed is None else seed
    rng = random.Random(seed)
    detail, sprigs = make_library(conf, rng, verbose)
    if not detail and not sprigs:
        raise RuntimeError(f"{sid}: no pieces")
    if not detail:
        detail = list(sprigs)

    field = density_field(seed, lobes=conf["lobes"], flat=conf["flat"],
                          edge=conf["edge"])
    canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    tint = conf["tint"]

    if sprigs and conf["n_sprig"]:
        for (x, y, d) in sample_points(field, conf["n_sprig"], rng):
            h = rng.uniform(*conf["h_sprig"]) * (0.7 + 0.5 * d)
            place(canvas, rng.choice(sprigs), x, y, h, rng.uniform(-14, 14),
                  bright=rng.uniform(0.50, 0.70), tint=tint,
                  opacity=rng.uniform(0.50, 0.82), contrast=0.92,
                  saturation=0.82, flip=rng.random() < 0.5)

    for (x, y, d) in sample_points(field, conf["n_back"], rng):
        h = rng.uniform(*conf["h"]) * (0.70 + 0.52 * d)
        place(canvas, rng.choice(detail), x, y, h,
              rng.uniform(*conf["angle"]),
              bright=rng.uniform(*conf["back"]), tint=tint,
              opacity=rng.uniform(*conf["op_back"]),
              contrast=0.94, saturation=conf["sat_back"],
              gamma=conf["gamma_back"],
              blur=rng.uniform(*conf["blur_back"]), flip=rng.random() < 0.5)

    for (x, y, d) in sample_points(field, conf["n_mid"], rng):
        h = rng.uniform(*conf["h"]) * (0.78 + 0.52 * d)
        place(canvas, rng.choice(detail), x, y, h,
              rng.uniform(*conf["angle"]),
              bright=rng.uniform(*conf["mid"]), tint=tint,
              opacity=rng.uniform(*conf["op_mid"]),
              contrast=1.0, saturation=0.97, gamma=1.0,
              blur=rng.uniform(*conf["blur_mid"]), flip=rng.random() < 0.5)

    for (x, y, d) in sample_points(field, conf["n_front"], rng):
        h = rng.uniform(*conf["h"]) * (0.84 + 0.46 * d)
        place(canvas, rng.choice(detail), x, y, h,
              rng.uniform(*conf["angle"]),
              bright=rng.uniform(*conf["front"]), tint=tint,
              opacity=1.0, contrast=1.05, saturation=conf["sat_front"],
              gamma=conf["gamma_front"], flip=rng.random() < 0.5)

    canvas = border_fade(canvas, inner=3, outer=56)
    canvas = grade(canvas, conf["grade"], conf["grade_gamma"])
    return Q.bleed(canvas, iters=3, radius=1.0)


def _border_mask(size, inner, outer, n=140):
    w, h = size
    m = Image.new("L", (n, n), 0)
    px = m.load()
    sx, sy = w / n, h / n
    for y in range(n):
        for x in range(n):
            d = min(x * sx, y * sy, (n - 1 - x) * sx, (n - 1 - y) * sy)
            if d <= inner:
                v = 0
            elif d >= outer:
                v = 255
            else:
                v = int(255 * ((d - inner) / (outer - inner)) ** 0.8)
            px[x, y] = v
    return m.resize((w, h), BIC)


def border_fade(rgba, inner=3, outer=56):
    m = _border_mask(rgba.size, inner, outer)
    out = rgba.copy()
    out.putalpha(ImageChops.multiply(rgba.getchannel("A"), m))
    return out


def grade(rgba, mult, gamma=1.0):
    r, g, b, a = rgba.split()
    out = []
    for c, m in zip((r, g, b), mult):
        lut = []
        for v in range(256):
            x = ((v / 255.0) ** gamma) * m * 255.0
            lut.append(0 if x < 0 else (255 if x > 255 else int(x)))
        out.append(c.point(lut))
    return Image.merge("RGBA", (*out, a))


# ================================================================== cli
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*", default=None)
    ap.add_argument("--out", default=OUTDIR)
    ap.add_argument("--preview", action="store_true")
    args = ap.parse_args()
    out = args.out
    os.makedirs(out, exist_ok=True)
    ids = args.only or list(CARDS)
    for sid in ids:
        if sid not in CARDS:
            print("unknown card", sid)
            continue
        print(f"[{sid}]")
        img = compose(sid, CARDS[sid])
        p = os.path.join(out, f"{sid}_card.png")
        img.save(p, optimize=True)
        print(f"  -> {p}\n     cov={Q.coverage(img)*100:.1f}%  "
              f"border={Q.border_opaque(img)*100:.2f}%  "
              f"mean={Q.mean_rgb(img)}  bytes={os.path.getsize(p)}")


if __name__ == "__main__":
    main()