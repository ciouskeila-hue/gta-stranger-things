"""Foliage card toolkit - pure Pillow (this venv has no numpy/scipy).

Keying -> piece extraction -> scatter composition.
All operations are PIL C-level where possible so this stays fast.
"""
from __future__ import annotations

import math
import random

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageStat

LANC = Image.LANCZOS
BIC = Image.BICUBIC


# ---------------------------------------------------------------- basics
def _solid(size, rgb, mode="RGB"):
    return Image.new(mode, size, tuple(int(v) for v in rgb))


def load_rgb(path):
    im = Image.open(path)
    im.load()
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
        bg.alpha_composite(im)
        im = bg.convert("RGB")
    else:
        im = im.convert("RGB")
    return im


def sample_bg(im):
    """Median colour of the four border strips."""
    w, h = im.size
    bw = max(3, min(w, h) // 50)
    strips = [
        im.crop((0, 0, w, bw)),
        im.crop((0, h - bw, w, h)),
        im.crop((0, 0, bw, h)),
        im.crop((w - bw, 0, w, h)),
    ]
    meds = [ImageStat.Stat(s).median for s in strips]
    return tuple(sorted(m[i] for m in meds)[len(meds) // 2] for i in range(3))


def otsu(hist):
    total = sum(hist)
    if total == 0:
        return 24
    sum_all = sum(i * h for i, h in enumerate(hist))
    sum_b = 0.0
    w_b = 0
    best, best_t = -1.0, 24
    for t in range(256):
        w_b += hist[t]
        if w_b == 0:
            continue
        w_f = total - w_b
        if w_f == 0:
            break
        sum_b += t * hist[t]
        m_b = sum_b / w_b
        m_f = (sum_all - sum_b) / w_f
        var = w_b * w_f * (m_b - m_f) ** 2
        if var > best:
            best, best_t = var, t
    return best_t


def _ramp(lo, hi):
    lo = max(0, int(lo))
    hi = max(lo + 1, int(hi))
    span = hi - lo
    return [0 if v <= lo else (255 if v >= hi else int(255 * (v - lo) / span)) for v in range(256)]


# ---------------------------------------------------------------- keying
def key_distance(im, bg=None, close=5, opening=3, feather=1.0, lo_frac=0.42, hi_frac=1.15):
    """Alpha from per-pixel distance to a known background colour (white/sky/any flat)."""
    im = im.convert("RGB")
    bg = bg or sample_bg(im)
    r, g, b = im.split()
    dr = ImageChops.difference(r, _solid(im.size, (bg[0],), "L"))
    dg = ImageChops.difference(g, _solid(im.size, (bg[1],), "L"))
    db = ImageChops.difference(b, _solid(im.size, (bg[2],), "L"))
    d = ImageChops.lighter(ImageChops.lighter(dr, dg), db)
    t = otsu(d.histogram())
    a = d.point(_ramp(t * lo_frac, t * hi_frac))
    return _clean(a, close, opening, feather)


def key_dark(im, lo=24, hi=70, close=3, opening=3, feather=1.0):
    """Alpha from brightness: object brighter than a near-black background."""
    im = im.convert("RGB")
    r, g, b = im.split()
    l = ImageChops.lighter(ImageChops.lighter(r, g), b)
    a = l.point(_ramp(lo, hi))
    return _clean(a, close, opening, feather)


def key_object_dark(im, lo=120, hi=185, close=3, opening=3, feather=1.0):
    """Alpha from brightness: object darker than a bright background (sky/overcast)."""
    im = im.convert("RGB")
    lum = im.convert("L")
    a = lum.point(_ramp(0, 255))
    # invert ramp: dark -> 255
    inv = a.point([255 - v for v in range(256)])
    inv = inv.point(_ramp(255 - hi, 255 - lo))
    return _clean(inv, close, opening, feather)


def _clean(a, close, opening, feather):
    if close >= 3:
        a = a.filter(ImageFilter.MaxFilter(close)).filter(ImageFilter.MinFilter(close))
    if opening >= 3:
        a = a.filter(ImageFilter.MinFilter(opening)).filter(ImageFilter.MaxFilter(opening))
    if feather > 0:
        a = a.filter(ImageFilter.GaussianBlur(feather))
    return a


def from_alpha(path_alpha, size):
    im = Image.open(path_alpha).convert("L")
    im.load()
    if im.size != size:
        im = im.resize(size, LANC)
    return im


# ---------------------------------------------------------------- edge clean
def decontaminate(rgba, bg, buckets=8):
    """Remove background contamination from partially transparent pixels.

    A keyed pixel is  obs = a*C + (1-a)*bg.  Recover C so feathered edges carry
    foliage colour instead of a white/dark fringe.  Alpha is quantised to a few
    buckets so this stays C-speed (8 LUT passes rather than one per alpha level).
    """
    bg = tuple(float(v) for v in bg)
    r, g, b, a = rgba.split()
    out = rgba.copy()
    for k in range(buckets):
        lo = k * 255 // buckets
        hi = (k + 1) * 255 // buckets
        av = max(1.0, (lo + hi) / 2.0)
        mask = a.point(lambda v, lo=lo, hi=hi: 255 if lo <= v < hi else 0)
        if mask.getbbox() is None:
            continue
        chans = []
        for c, bgv in ((r, bg[0]), (g, bg[1]), (b, bg[2])):
            lut = []
            for v in range(256):
                x = (v - (1.0 - av / 255.0) * bgv) * 255.0 / av
                lut.append(0 if x < 0 else (255 if x > 255 else int(x)))
            chans.append(c.point(lut))
        corrected = Image.merge("RGBA", (chans[0], chans[1], chans[2], a))
        out = Image.composite(corrected, out, mask)
    return out


# ---------------------------------------------------------------- bleed
def bleed_rgb(rgba, iters=5, radius=1.3):
    """Push nearest opaque colour into transparent pixels so bilinear filtering
    never pulls a dark/white halo out of the alpha edge."""
    rgb = rgba.convert("RGB")
    a = rgba.getchannel("A")
    known = a.point(lambda v: 255 if v > 8 else 0)
    inv = known.point(lambda v: 255 - v)
    for _ in range(iters):
        blur = rgb.filter(ImageFilter.GaussianBlur(radius))
        rgb = Image.composite(blur, rgb, inv)
        known = ImageChops.lighter(known, blur.convert("L").point(lambda v: 255 if v > 0 else 0))
        # known set grows: re-stamp original pixels so they stay exact
        known = ImageChops.lighter(known, a.point(lambda v: 255 if v > 8 else 0))
        inv = known.point(lambda v: 255 - v)
    out = rgb.convert("RGBA")
    out.putalpha(a)
    return out


# ---------------------------------------------------------------- pieces
def _edge_vignette(size, frac=0.10, n=48):
    """Soft rounded falloff at the piece border; hides straight crop cuts."""
    w, h = size
    m = Image.new("L", (n, n), 0)
    px = m.load()
    f = max(1.5, n * frac)
    for y in range(n):
        for x in range(n):
            d = min(x, y, n - 1 - x, n - 1 - y)
            px[x, y] = 255 if d >= f else int(255 * (d / f) ** 0.85)
    return m.resize((w, h), BIC)


def feather_piece(rgba, frac=0.09, bg=None):
    """Soft edge vignette. If bg is given, the newly softened pixels are
    decontaminated against it so the feather does not glow."""
    m = _edge_vignette(rgba.size, frac)
    out = rgba.copy()
    new_a = ImageChops.multiply(rgba.getchannel("A"), m)
    out.putalpha(new_a)
    if bg is not None:
        # only clean the band the vignette actually touched
        band = ImageChops.difference(new_a, rgba.getchannel("A"))
        cleaned = decontaminate(out, bg)
        out = Image.composite(cleaned, out, band.point(lambda v: 255 if v > 2 else 0))
    return out


def density_grid(alpha, gw=40, gh=40):
    small = alpha.resize((gw, gh), Image.BOX)
    return list(small.getdata()), gw, gh


def extract_patches(rgba, count, side_range, rng, min_density=0.18,
                    edge_frac=0.09, attempts_factor=8):
    """Cut `count` square patches centred on dense areas of the keyed source."""
    w, h = rgba.size
    a = rgba.getchannel("A")
    dens, gw, gh = density_grid(a)
    cand = [(i % gw, i // gw, v) for i, v in enumerate(dens) if v >= 255 * min_density]
    if not cand:
        return []
    weights = [c[2] ** 2 for c in cand]
    out = []
    for _ in range(count * attempts_factor):
        if len(out) >= count:
            break
        bx, by, _v = rng.choices(cand, weights=weights, k=1)[0]
        cx = int((bx + rng.random()) * w / gw)
        cy = int((by + rng.random()) * h / gh)
        s = int(min(w, h) * rng.uniform(*side_range))
        x0 = max(0, min(w - s, cx - s // 2))
        y0 = max(0, min(h - s, cy - s // 2))
        crop = rgba.crop((x0, y0, x0 + s, y0 + s))
        bb = crop.getchannel("A").getbbox()
        if bb is None:
            continue
        crop = crop.crop(bb)
        if min(crop.size) < 14:
            continue
        if ImageStat.Stat(crop.getchannel("A")).mean[0] < 55:
            continue
        out.append(feather_piece(crop, edge_frac))
    return out


def label_components(alpha, max_side=420, min_area_frac=0.0006, thresh=110):
    """8-connected components of a mask, labelled on a downscaled copy.

    Returns a list of full-resolution bounding boxes (x0, y0, x1, y1) plus the
    component's share of the mask, largest first.
    """
    w, h = alpha.size
    s = max_side / max(w, h)
    gw, gh = max(8, int(w * s)), max(8, int(h * s))
    small = alpha.resize((gw, gh), Image.BOX)
    m = small.point(lambda v: 1 if v >= thresh else 0)
    px = list(m.getdata())

    seen = bytearray(gw * gh)
    comps = []
    min_area = max(4, int(gw * gh * min_area_frac))
    for start in range(gw * gh):
        if px[start] != 1 or seen[start]:
            continue
        stack = [start]
        seen[start] = 1
        cells = []
        while stack:
            i = stack.pop()
            cells.append(i)
            x, y = i % gw, i // gw
            for dy in (-1, 0, 1):
                ny = y + dy
                if ny < 0 or ny >= gh:
                    continue
                base = ny * gw
                for dx in (-1, 0, 1):
                    nx = x + dx
                    if nx < 0 or nx >= gw:
                        continue
                    j = base + nx
                    if px[j] == 1 and not seen[j]:
                        seen[j] = 1
                        stack.append(j)
        if len(cells) < min_area:
            continue
        xs = [c % gw for c in cells]
        ys = [c // gw for c in cells]
        sx, sy = w / gw, h / gh
        x0 = max(0, int(min(xs) * sx) - 2)
        y0 = max(0, int(min(ys) * sy) - 2)
        x1 = min(w, int((max(xs) + 1) * sx) + 2)
        y1 = min(h, int((max(ys) + 1) * sy) + 2)
        comps.append((x0, y0, x1, y1, len(cells)))
    comps.sort(key=lambda c: -c[4])
    return [(c[0], c[1], c[2], c[3]) for c in comps]


def pieces_from_components(rgba, min_area_frac=0.0006, max_pieces=200, feather=0.0):
    """Whole leaves / sprigs, cut at their natural outline."""
    out = []
    for bb in label_components(rgba.getchannel("A"), min_area_frac=min_area_frac)[:max_pieces]:
        crop = rgba.crop(bb)
        a = crop.getchannel("A")
        if ImageStat.Stat(a).mean[0] < 40:
            continue
        if min(crop.size) < 12:
            continue
        out.append(crop)
    return out


def solid_piece(rgba, edge_frac=0.04):
    bb = rgba.getchannel("A").getbbox()
    if bb is None:
        return None
    return feather_piece(rgba.crop(bb), edge_frac)


# ---------------------------------------------------------------- stamping
_LUT_CACHE = {}


def _mul_lut(mult):
    key = round(mult, 3)
    lut = _LUT_CACHE.get(key)
    if lut is None:
        lut = [max(0, min(255, int(i * key))) for i in range(256)]
        _LUT_CACHE[key] = lut
    return lut


def recolour(rgba, bright=1.0, tint=(1.0, 1.0, 1.0), opacity=1.0):
    r, g, b, a = rgba.split()
    if bright != 1.0 or tint != (1.0, 1.0, 1.0):
        r = r.point(_mul_lut(bright * tint[0]))
        g = g.point(_mul_lut(bright * tint[1]))
        b = b.point(_mul_lut(bright * tint[2]))
    if opacity != 1.0:
        a = a.point(_mul_lut(opacity))
    return Image.merge("RGBA", (r, g, b, a))


def stamp(canvas, piece, centre, scale, angle, bright=1.0, tint=(1, 1, 1), opacity=1.0):
    w, h = piece.size
    nw = max(2, int(round(w * scale)))
    nh = max(2, int(round(h * scale)))
    p = piece.resize((nw, nh), LANC)
    if angle:
        p = p.rotate(angle, resample=BIC, expand=True)
    if bright != 1.0 or tint != (1.0, 1.0, 1.0) or opacity != 1.0:
        p = recolour(p, bright, tint, opacity)
    canvas.alpha_composite(p, (int(round(centre[0] - p.width / 2)),
                               int(round(centre[1] - p.height / 2))))


# ---------------------------------------------------------------- metrics
def coverage(rgba, thresh=128):
    a = rgba.getchannel("A")
    hist = a.histogram()
    return sum(hist[thresh:]) / float(a.width * a.height)


def border_opaque_fraction(rgba, thresh=128):
    a = rgba.getchannel("A")
    w, h = a.size
    strips = [a.crop((0, 0, w, 1)), a.crop((0, h - 1, w, h)),
              a.crop((0, 0, 1, h)), a.crop((w - 1, 0, w, h))]
    tot = op = 0
    for s in strips:
        hist = s.histogram()
        tot += s.width * s.height
        op += sum(hist[thresh:])
    return op / float(tot)


def mean_colour(rgba, thresh=128):
    a = rgba.getchannel("A").point(lambda v: 255 if v >= thresh else 0)
    rgb = rgba.convert("RGB")
    out = []
    for ch in rgb.split():
        hist = ImageChops.multiply(ch, a).histogram()
        px = sum(hist[1:])
        s = sum(i * h for i, h in enumerate(hist))
        out.append(round(s / px) if px else 0)
    return tuple(out)


# ---------------------------------------------------------------- final mask
def _border_mask(size, inner=6, outer=44, n=128):
    w, h = size
    m = Image.new("L", (n, n), 0)
    px = m.load()
    sx, sy = w / n, h / n
    for y in range(n):
        for x in range(n):
            d = min(x * sx, y * sy, (n - 1 - x) * sx, (n - 1 - y) * sy)
            px[x, y] = 0 if d <= inner else (255 if d >= outer else int(255 * (d - inner) / (outer - inner)))
    return m.resize((w, h), BIC)


def apply_border_fade(rgba, inner=6, outer=44):
    m = _border_mask(rgba.size, inner, outer)
    out = rgba.copy()
    out.putalpha(ImageChops.multiply(rgba.getchannel("A"), m))
    return out
