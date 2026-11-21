"""Robust cutout helpers: background modelling, alpha maps, organic masking.

Pure Pillow.  No numpy in this environment.
"""
from __future__ import annotations

import math
import random

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageStat

LANC = Image.LANCZOS
BIC = Image.BICUBIC


# ------------------------------------------------------------------ background
def border_palette(im, n_clusters=6, strip=0.035, samples=4000):
    """Dominant background colours sampled from the image border.

    Sky gradients and studio-white both fall out of this: every border pixel is
    a legitimate background sample, so clustering them covers the gradient.
    """
    im = im.convert("RGB")
    w, h = im.size
    sw = max(2, int(min(w, h) * strip))
    strips = [
        im.crop((0, 0, w, sw)), im.crop((0, h - sw, w, h)),
        im.crop((0, 0, sw, h)), im.crop((w - sw, 0, w, h)),
    ]
    pts = []
    per = max(1, samples // len(strips))
    for s in strips:
        sw_, sh_ = s.size
        k = max(1, int(math.sqrt(per)))
        small = s.resize((k, k), Image.BOX)
        pts.extend(list(small.getdata()))
    # k-means++-lite: deterministic spread seeding
    pts = list(dict.fromkeys(pts))
    rng = random.Random(1234)
    if len(pts) <= n_clusters:
        centres = pts
    else:
        centres = [max(pts, key=lambda p: p[0] + p[1] + p[2])]
        while len(centres) < n_clusters:
            best, bd = None, -1
            for p in rng.sample(pts, min(len(pts), 600)):
                d = min(sum((a - b) ** 2 for a, b in zip(p, c)) for c in centres)
                if d > bd:
                    bd, best = d, p
            centres.append(best)
        for _ in range(8):
            groups = [[] for _ in centres]
            for p in pts:
                i = min(range(len(centres)),
                        key=lambda j, p=p: sum((a - b) ** 2 for a, b in zip(p, centres[j])))
                groups[i].append(p)
            centres = [tuple(sum(c[k] for c in g) // max(1, len(g)) for k in range(3))
                       for g in groups]
    return centres


def _dist_to_palette(im, palette):
    """Min per-pixel colour distance to any palette colour (L image)."""
    best = None
    r, g, b = im.split()
    for (pr, pg, pb) in palette:
        dr = ImageChops.difference(r, Image.new("L", im.size, int(pr)))
        dg = ImageChops.difference(g, Image.new("L", im.size, int(pg)))
        db = ImageChops.difference(b, Image.new("L", im.size, int(pb)))
        d = ImageChops.lighter(ImageChops.lighter(dr, dg), db)
        best = d if best is None else ImageChops.darker(best, d)
    return best


def _ramp(lo, hi):
    lo = max(0, int(lo))
    hi = max(lo + 1, int(hi))
    return [0 if v <= lo else (255 if v >= hi else int(255 * (v - lo) / (hi - lo)))
            for v in range(256)]


def _otsu(hist):
    total = sum(hist)
    if not total:
        return 30
    sa = sum(i * v for i, v in enumerate(hist))
    wb = sb = 0
    best, bt = -1.0, 30
    for t in range(256):
        wb += hist[t]
        if not wb:
            continue
        wf = total - wb
        if not wf:
            break
        sb += t * hist[t]
        mb = sb / wb
        mf = (sa - sb) / wf
        v = wb * wf * (mb - mf) ** 2
        if v > best:
            best, bt = v, t
    return bt


def key_auto(im, palette=None, close=3, opening=3, feather=1.0,
             lo_frac=0.40, hi_frac=1.10, min_lo=10, floor=0.0):
    """Alpha via distance from a palette of border background colours.

    floor  - fraction of the Otsu threshold used as a hard noise gate. Paper
             grain and JPEG block noise sit well below the foliage distance, so
             this removes the speckle halo around a leaf scanned on white.
    """
    im = im.convert("RGB")
    palette = palette or border_palette(im)
    d = _dist_to_palette(im, palette)
    t = max(min_lo, _otsu(d.histogram()))
    # floor lifts the ramp's toe above paper grain / JPEG block noise
    lo_frac = max(lo_frac, floor)
    a = d.point(_ramp(t * lo_frac, t * hi_frac))
    if close >= 3:
        a = a.filter(ImageFilter.MaxFilter(close)).filter(ImageFilter.MinFilter(close))
    if opening >= 3:
        a = a.filter(ImageFilter.MinFilter(opening)).filter(ImageFilter.MaxFilter(opening))
    if feather > 0:
        a = a.filter(ImageFilter.GaussianBlur(feather))
    return a


def key_luma(im, lo=30, hi=95, close=3, opening=3, feather=1.0, invert=False):
    """Alpha from brightness. Bright object on black by default; invert=True
    for a dark object on a bright background."""
    im = im.convert("RGB")
    r, g, b = im.split()
    l = ImageChops.lighter(ImageChops.lighter(r, g), b)
    ramped = l.point(_ramp(lo, hi))
    if invert:
        ramped = ramped.point([255 - v for v in range(256)])
    a = ramped
    if close >= 3:
        a = a.filter(ImageFilter.MaxFilter(close)).filter(ImageFilter.MinFilter(close))
    if opening >= 3:
        a = a.filter(ImageFilter.MinFilter(opening)).filter(ImageFilter.MaxFilter(opening))
    if feather > 0:
        a = a.filter(ImageFilter.GaussianBlur(feather))
    return a


def key_scan(im, sat_lo=14, sat_hi=60, dark_lo=26, dark_hi=95,
             close=5, opening=3, feather=0.8, fill=True):
    """Key a leaf photographed/scanned on pale neutral paper.

    Two independent cues, OR-ed:
      * chroma  - the leaf is saturated, the paper is not
      * darkness - veins and shadowed parts are darker than the paper
    Specular sheen (desaturated and bright) is repaired afterwards by
    hole-filling, so it does not punch holes in the leaf.
    """
    im = im.convert("RGB")
    r, g, b = im.split()
    mx = ImageChops.lighter(ImageChops.lighter(r, g), b)
    mn = ImageChops.darker(ImageChops.darker(r, g), b)
    sat = ImageChops.subtract(mx, mn).point(_ramp(sat_lo, sat_hi))

    lum = im.convert("L")
    edge = Image.new("L", (im.width, im.height), 0)
    d0 = ImageDraw.Draw(edge)
    t = max(2, min(im.width, im.height) // 30)
    d0.rectangle([0, 0, im.width - 1, im.height - 1], outline=255, width=t)
    base = ImageStat.Stat(lum, mask=edge).mean[0]
    # dark pixels -> opaque, so the ramp runs backwards
    dark = lum.point(list(reversed(_ramp(base - dark_hi, base - dark_lo))))

    a = ImageChops.lighter(sat, dark)
    if close >= 3:
        a = a.filter(ImageFilter.MaxFilter(close)).filter(ImageFilter.MinFilter(close))
    if opening >= 3:
        a = a.filter(ImageFilter.MinFilter(opening)).filter(ImageFilter.MaxFilter(opening))
    if fill:
        a = fill_holes(a, thresh=90)
    if feather > 0:
        a = a.filter(ImageFilter.GaussianBlur(feather))
    return a


def fill_holes(alpha, thresh=90, max_side=520):
    """Set alpha=255 anywhere the 'empty' region is not connected to the border."""
    w, h = alpha.size
    s = min(1.0, max_side / max(w, h))
    gw, gh = max(8, int(w * s)), max(8, int(h * s))
    small = alpha.resize((gw, gh), Image.BOX)
    bg = small.point(lambda v: 1 if v < thresh else 0)
    px = bytearray(bg.getdata())
    seen = bytearray(gw * gh)
    stack = []
    for x in range(gw):
        for y in (0, gh - 1):
            i = y * gw + x
            if px[i] and not seen[i]:
                seen[i] = 1
                stack.append(i)
    for y in range(gh):
        for x in (0, gw - 1):
            i = y * gw + x
            if px[i] and not seen[i]:
                seen[i] = 1
                stack.append(i)
    while stack:
        i = stack.pop()
        x, y = i % gw, i // gw
        for dy in (-1, 0, 1):
            ny = y + dy
            if ny < 0 or ny >= gh:
                continue
            for dx in (-1, 0, 1):
                nx = x + dx
                if nx < 0 or nx >= gw:
                    continue
                j = ny * gw + nx
                if px[j] and not seen[j]:
                    seen[j] = 1
                    stack.append(j)
    holes = Image.new("L", (gw, gh))
    holes.putdata([0 if (px[i] and seen[i]) else 255 for i in range(gw * gh)])
    # only fill enclosed empty pixels, not the leaf itself
    holes = Image.composite(holes, Image.new("L", (gw, gh), 0),
                            bg.point(lambda v: 255 if v else 0))
    holes = holes.resize((w, h), BIC)
    return ImageChops.lighter(alpha, holes)


def alpha_from_map(mask_img, size, lo=8, hi=80):
    """Normalise a white/black mask PNG into an alpha channel."""
    m = mask_img.convert("L")
    if m.size != size:
        m = m.resize(size, LANC)
    return m.point(_ramp(lo, hi))


# ------------------------------------------------------------------ decontaminate
def decontaminate(rgba, bg, buckets=10):
    """obs = a*C + (1-a)*bg  ->  recover C for partially transparent pixels."""
    bg = [float(v) for v in bg]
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
        out = Image.composite(Image.merge("RGBA", (*chans, a)), out, mask)
    return out


def bleed(rgba, iters=4, radius=1.2):
    rgb = rgba.convert("RGB")
    a = rgba.getchannel("A")
    known = a.point(lambda v: 255 if v > 6 else 0)
    inv = known.point(lambda v: 255 - v)
    for _ in range(iters):
        blur = rgb.filter(ImageFilter.GaussianBlur(radius))
        rgb = Image.composite(blur, rgb, inv)
        known = ImageChops.lighter(known, blur.convert("L").point(lambda v: 255 if v > 2 else 0))
        known = ImageChops.lighter(known, a.point(lambda v: 255 if v > 6 else 0))
        inv = known.point(lambda v: 255 - v)
    out = rgb.convert("RGBA")
    out.putalpha(a)
    return out


# ------------------------------------------------------------------ shapes
def blob_mask(size, seed, lobes=5, jitter=0.30, softness=0.16):
    """An irregular organic silhouette, white inside / black outside."""
    rng = random.Random(seed)
    w, h = size
    n = 96
    m = Image.new("L", (n, n), 0)
    d = ImageDraw.Draw(m)
    # radial polygon with jittered radius
    cx, cy = n * 0.5, n * 0.5
    pts = []
    steps = 28
    for i in range(steps):
        ang = 2 * math.pi * i / steps
        rr = 0.5 * (1.0 - jitter * 0.5 + rng.random() * jitter)
        # squash vertically a bit and add lobes
        lobe = 1.0 + 0.12 * math.sin(ang * lobes + rng.random())
        pts.append((cx + math.cos(ang) * rr * n * lobe,
                    cy + math.sin(ang) * rr * n * 0.92 * lobe))
    d.polygon(pts, fill=255)
    # a couple of internal holes so the cluster is not a solid blob
    for _ in range(2):
        hx = rng.uniform(0.3, 0.7) * n
        hy = rng.uniform(0.3, 0.7) * n
        hr = rng.uniform(0.05, 0.11) * n
        d.ellipse([hx - hr, hy - hr, hx + hr, hy + hr], fill=0)
    m = m.resize((w, h), BIC)
    if softness > 0:
        m = m.filter(ImageFilter.GaussianBlur(max(1.0, softness * min(w, h))))
    return m


def radial_patch(rgba, rng, side_px, inner=0.34, power=1.5, wobble=0.18):
    """Crop a square then fade its alpha to zero before the crop border.

    Any needle cut by the crop is multiplied out, so the patch reads as a
    naturally thinning sprig end rather than a rectangle.
    """
    w, h = rgba.size
    s = int(min(side_px, min(w, h)))
    if s < 24:
        return None
    x0 = rng.randint(0, max(0, w - s))
    y0 = rng.randint(0, max(0, h - s))
    crop = rgba.crop((x0, y0, x0 + s, y0 + s))
    n = 72
    m = Image.new("L", (n, n))
    px = m.load()
    seed = rng.random()
    for yy in range(n):
        for xx in range(n):
            dx = (xx + 0.5) / n * 2 - 1
            dy = (yy + 0.5) / n * 2 - 1
            r = math.sqrt(dx * dx + dy * dy)
            # wobble the radius so the falloff is not a perfect circle
            ang = math.atan2(dy, dx)
            rr = r * (1.0 + wobble * math.sin(ang * 3.0 + seed * 6.28)
                      * math.sin(ang * 2.0 - seed * 3.1))
            if rr <= inner:
                v = 1.0
            elif rr >= 1.0:
                v = 0.0
            else:
                t = (rr - inner) / (1.0 - inner)
                v = (1.0 - t) ** power
            px[xx, yy] = int(255 * v)
    m = m.resize((s, s), BIC)
    crop.putalpha(ImageChops.multiply(crop.getchannel("A"), m))
    return crop


def organic_patch(rgba, rng, side_px, blob_lobes=None):
    """Crop a square from a texture and multiply alpha by an organic blob."""
    w, h = rgba.size
    s = min(side_px, min(w, h))
    x0 = rng.randint(0, max(0, w - s))
    y0 = rng.randint(0, max(0, h - s))
    crop = rgba.crop((x0, y0, x0 + s, y0 + s))
    bm = blob_mask((s, s), rng.getrandbits(32),
                   lobes=blob_lobes or rng.randint(4, 7),
                   jitter=0.34, softness=0.10)
    crop.putalpha(ImageChops.multiply(crop.getchannel("A"), bm))
    return crop


def trim_alpha(rgba, margin=1, thresh=8):
    """Crop to the opaque bbox so a piece is not padded by dead space."""
    bb = rgba.getchannel("A").point(lambda v: 255 if v > thresh else 0).getbbox()
    if bb is None:
        return None
    x0, y0, x1, y1 = bb
    x0 = max(0, x0 - margin)
    y0 = max(0, y0 - margin)
    x1 = min(rgba.width, x1 + margin)
    y1 = min(rgba.height, y1 + margin)
    return rgba.crop((x0, y0, x1, y1))


# ------------------------------------------------------------------ quality
def edge_fraction(rgba, thresh=128):
    """Fraction of the outermost ring that is opaque."""
    a = rgba.getchannel("A")
    w, h = a.size
    t = max(1, min(w, h) // 40)
    ring = Image.new("L", (w, h), 0)
    ImageDraw.Draw(ring).rectangle([0, 0, w - 1, h - 1], outline=255, width=t)
    rh = ImageChops.multiply(a, ring).histogram()
    ring_px = max(1, 2 * (w + h) * t - 4 * t * t)
    return sum(rh[thresh:]) / float(ring_px)


def piece_ok(rgba, min_cov=0.10, max_cov=0.92, max_edge=0.55):
    """Reject rectangles: a real cutout thins out toward its crop border."""
    a = rgba.getchannel("A")
    w, h = a.size
    if w < 16 or h < 16:
        return False
    hist = a.histogram()
    cov = sum(hist[128:]) / float(w * h)
    if cov < min_cov or cov > max_cov:
        return False
    return edge_fraction(rgba) <= max_edge


def statistic_crop(rgba, rng, lo=0.24, hi=0.62, want=(0.30, 0.80),
                   max_edge=0.5, tries=140, aspect=(0.55, 1.8)):
    """Find a window whose interior is genuinely foliage, not a rectangle of alpha.

    Scores crops by coverage, by how cleanly they are framed (low edge
    occupancy), and by colour saturation, then returns the best in range.
    """
    w, h = rgba.size
    best = None
    for _ in range(tries):
        side = int(min(w, h) * rng.uniform(lo, hi))
        if side < 48:
            continue
        x0 = rng.randint(0, max(0, w - side))
        y0 = rng.randint(0, max(0, h - side))
        c = rgba.crop((x0, y0, x0 + side, y0 + side))
        if c.width / float(c.height) > aspect[1]:
            continue
        a = c.getchannel("A")
        cov = sum(a.histogram()[128:]) / float(side * side)
        if not (want[0] <= cov <= want[1]):
            continue
        ef = edge_fraction(c)
        if ef > max_edge:
            continue
        # prefer crops framed well and reasonably dense
        score = cov * (1.0 - 0.9 * ef)
        if best is None or score > best[0]:
            best = (score, c)
        if best[0] > 0.45:
            break
    return best[1] if best else None


def coverage(rgba, thresh=128):
    a = rgba.getchannel("A")
    h = a.histogram()
    return sum(h[thresh:]) / float(a.width * a.height)


def border_opaque(rgba, thresh=128):
    a = rgba.getchannel("A")
    w, h = a.size
    strips = [a.crop((0, 0, w, 1)), a.crop((0, h - 1, w, h)),
              a.crop((0, 0, 1, h)), a.crop((w - 1, 0, w, h))]
    tot = op = 0
    for s in strips:
        hh = s.histogram()
        tot += s.width * s.height
        op += sum(hh[thresh:])
    return op / float(tot)


def mean_rgb(rgba, thresh=128):
    a = rgba.getchannel("A").point(lambda v: 255 if v >= thresh else 0)
    out = []
    for ch in rgba.convert("RGB").split():
        h = ImageChops.multiply(ch, a).histogram()
        n = sum(h[1:])
        out.append(int(sum(i * v for i, v in enumerate(h)) / n) if n else 0)
    return tuple(out)
