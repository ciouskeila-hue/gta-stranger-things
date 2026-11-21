"""Turn the ground art's flat hedge glyphs into 3D strips, and erase the glyphs.

The atlas is a top-down MAP drawing. A hedge or fence is drawn as a DASHED teal
line (54,143,104) inside a near-black outline (35,35,35), sometimes with a pale
rail (186,186,194). Flat-mapped at 8 px/m onto the 3D ground one texel is
12.5 cm, so at eye level the dashes read as giant green/black chevrons lying on
the road. Two things follow from "dashed", and an early version of this tool got
both wrong (it required >= 60 px components and so dropped every dash - a dash
is 16 px - and wrote 23 strips covering 151 m of the census's 585 m):

  * the dashes of one fence are ONE hedge, so they must be fused before
    anything is measured;
  * the glyph must be erased wherever it is drawn - a single leftover dash is a
    visible chevron in the frames.

This tool does both halves in one pass so the JSON runs and the erased pixels
cannot drift apart.

Usage: python -I tools/hedge_strips.py [src.png out.png out.json]
"""
import json
import sys
from collections import deque

import numpy as np
from PIL import Image

ROOT = 'C:/Users/pc/gta-web'
SRC = ROOT + '/godot/assets/world/hawkins_world.png'
OUT_PNG = ROOT + '/godot/assets/world/hawkins_world.clean.png'
OUT_JSON = ROOT + '/godot/data/hedges.json'

PX_PER_M = 8.0
TEAL = np.array([54, 143, 104])
RAIL = np.array([186, 186, 194])
RAIL_TOL = 8
DARK = 60
# Besides black and the pale rail the glyph uses two shades the brief did not
# name. Counted over every colour in the atlas, the fraction of its pixels
# within 4 px of teal: only three colours clear 60%, and two are these. Leaving
# them out left blue-grey notches standing in the spawn street after the fill.
#   (71,115,126)  5676 px  97.7% at hedges   the darker half of each dash
#   (61,215,113)   856 px  86.9% at hedges   the bright highlight
# Black is only 0.9% near teal (it outlines the whole map), so it stays a
# proximity-limited ink rather than a global one. Both extra shades sit 1-7 px
# from teal while black is drawn within ~2, so they get their own reach.
INK_EXTRA = (np.array([71, 115, 126]), np.array([61, 215, 113]))
INK_EXTRA_REACH = 8
BAND_REACH = 20   # how far black posts/bars reach out from the hedge body
# The hedge also casts a dark-green shadow strip on its shaded side: at the
# spawn hedge it is (29,62,52), 4 px wide, 10-12 px off the teal. Drawn as part
# of the glyph but outside the black band, so the fill copied it inward and left
# a 14 px dark bar down the middle of the erase - the same chevron this tool
# exists to remove. The tone is 117,408 px atlas-wide but only 1.4% of it lies
# within 12 px of a hedge body, so the reach stays local.
SHADOW = np.array([29, 62, 52])
SHADOW_REACH = 12
GROW = 2          # the teal core is drawn thin; grow it so the dashes have body
INK_REACH = 3     # a black pixel this close to the core is this glyph's ink
RAIL_REACH = 8    # the pale rail is drawn to one side of the dashes, 5-7 px out
FUSE = 4          # dashes of one run sit 1-8 px apart; 4 fuses them, not neighbours
FLANK = 1         # final grow so the antialiased edge of the glyph goes too
MIN_LEN = 2.0     # shorter than this is no hedge a 3D box can stand for
MAX_WID = 4.0     # thicker than this is a blob, not an elongated run

src, out_png, out_json = (sys.argv[1:4] if len(sys.argv) >= 4
                          else (SRC, OUT_PNG, OUT_JSON))

im = Image.open(src).convert('RGBA')
arr = np.asarray(im)
rgb = arr[..., :3].astype(np.int16)
h, w = rgb.shape[:2]


def dilate(m, r):
    """Chebyshev (square) dilation by r px."""
    p = np.pad(m, r)
    out = np.zeros_like(m)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            out |= p[r + dy:r + dy + h, r + dx:r + dx + w]
    return out


def erode(m, r):
    """Chebyshev erosion. Off-frame counts as set, so art at the atlas edge is
    not treated as a hole."""
    p = np.pad(m, r, constant_values=True)
    out = np.ones_like(m)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            out &= p[r + dy:r + dy + h, r + dx:r + dx + w]
    return out


# --- The glyph union -----------------------------------------------------
# Match the EXACT colour, not the census's +-6/8/8 seed tolerance: that
# tolerance also catches (56,144,104), which is 13,112 roof px, all inside the
# building block, and erasing roofs chewed holes in two shops.
exact = np.all(rgb == TEAL, axis=2)
# The glyph is continuous; only its TEAL is dashed. The gaps are filled with
# (61,215,113) on the body rows and black on the edge rows - measured gaps of 5
# and 13 px - so growing the seed by 2 px cannot bridge them and the black band
# stood in every gap (dark wedges down the fill at town (600,145)).
hi = np.all(rgb == np.array([61, 215, 113]), axis=2)
core = dilate(exact | hi, GROW)
dark = np.all(rgb < DARK, axis=2)
extra = np.zeros((h, w), bool)
for c in INK_EXTRA:
    extra |= np.all(rgb == c, axis=2)
# Claim the outline against the FUSED body, not per dash: the black edge runs
# through the gaps too.
inkzone = erode(dilate(core, FUSE), FUSE)      # core, with the gaps closed
ink = (dilate(inkzone, INK_REACH) & dark) | (dilate(inkzone, INK_EXTRA_REACH) & extra)
# The pale rail is drawn along ONE side of a fence, 5-7 px out from the dashes -
# farther than black's 2-3 px, which is how it survived as a standing grey strip
# down the middle of the spawn-street erase. It is an OFFSET element, so it is
# erased but kept out of the body (and thus out of `wid`, the hedge thickness):
# folding it in made a 2.9 m hedge measure 3.8 m.
rail = dilate(inkzone, RAIL_REACH) & np.all(np.abs(rgb - RAIL) <= RAIL_TOL, axis=2)
# The shadow strip is part of the glyph and sits just outside the black band.
# No closing is needed to keep it local: the tone is 98.6% elsewhere on the map.
shade = dilate(inkzone, SHADOW_REACH) & np.all(rgb == SHADOW, axis=2)
body0 = dilate(core | ink, FLANK)             # the antialiased flank goes too
body0 |= rail                                 # rail is erased, not measured

# Fuse the dashes: components under a 4 px dilation, 4-connected, then each
# component keeps only the body pixels it actually covers.
merged = dilate(body0, FUSE)
label = np.full((h, w), -1, dtype=np.int32)
comps = []
ys, xs = np.nonzero(merged)
for y0, x0 in zip(ys.tolist(), xs.tolist()):
    if label[y0, x0] >= 0:
        continue
    lid = len(comps)
    q = deque([(y0, x0)])
    label[y0, x0] = lid
    pts = []
    while q:
        y, x = q.popleft()
        pts.append((y, x))
        for yy, xx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= yy < h and 0 <= xx < w and merged[yy, xx] and label[yy, xx] < 0:
                label[yy, xx] = lid
                q.append((yy, xx))
    comps.append((np.array([p[0] for p in pts]), np.array([p[1] for p in pts])))
print('fused components %d' % len(comps))

# The edge band, second pass: where the map draws a fence it puts a post every
# ~2 m and draws the posts 15-20 px out from the teal (measured on the cemetery
# fence at town (25,226): median 15.8 px, p90 22.0). At 8 px they survived the
# erase as a comb of dark teeth under the fill. The claim is GEODESIC - grown
# along black pixels only, within this component's own bbox - because a plain
# 20 px radius also caught kerbs and other glyphs' posts and fused the whole
# town into 14 runs; and a morphological closing by the same radius keeps only
# the original band (a closing restores the shape it was given).
band = np.zeros((h, w), bool)
for py, px in comps:
    y0 = max(0, int(py.min()) - BAND_REACH - 2)
    y1 = min(h, int(py.max()) + BAND_REACH + 3)
    x0 = max(0, int(px.min()) - BAND_REACH - 2)
    x1 = min(w, int(px.max()) + BAND_REACH + 3)
    dw = dark[y0:y1, x0:x1]
    f = inkzone[y0:y1, x0:x1]
    seen = f
    for _ in range(BAND_REACH):      # one px of black per step, body outward
        p = np.pad(seen, 1)
        seen = seen | ((p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]) & dw)
    band[y0:y1, x0:x1] |= seen & dw

# `meas` is the hedge itself: green plus its own outline. `union` adds the
# painted offsets - rail, post band, shadow - which are erased with it but must
# not be MEASURED: they lie on one side of a fence, so folding them into the
# minor axis turned 2-3 m hedges into 5 m ones and the PCA filter dropped two
# genuine 13.8 m runs at the bottom of the map.
meas = dilate(core | ink, FLANK)              # the antialiased flank goes too
body = meas
union = meas | rail | band | dilate(shade, FLANK)
print('exact teal %d  core %d  ink %d  band %d  shadow %d  union %d px'
      % (int(exact.sum()), int(core.sum()), int(ink.sum()), int(band.sum()),
         int(shade.sum()), int(union.sum())))

# --- Runs: PCA on the component's own BODY pixels ------------------------
# Measuring the body and not the erase mask is what makes wid a real hedge
# width; the band and the shadow are painted offsets that would inflate it.
rows = []
boxes = []           # every component's bbox: the mask is erased there
for py, px in comps:
    allpy, allpx = py, px          # for the erase bbox, shadow included
    own = body[py, px]             # for the measurement, body only
    if not own.any():
        continue
    py, px = py[own], px[own]
    boxes.append((int(allpy.min()), int(allpy.max()),
                  int(allpx.min()), int(allpx.max())))
    mx, my = px / PX_PER_M, py / PX_PER_M
    cx, cy = mx.mean(), my.mean()
    evecs = np.linalg.eigh(np.cov(np.vstack([mx - cx, my - cy])))[1]
    major = evecs[:, 1]          # eigenvector of the larger eigenvalue
    pa = (mx - cx) * major[0] + (my - cy) * major[1]
    pb = (mx - cx) * (-major[1]) + (my - cy) * major[0]
    length = float(pa.max() - pa.min())
    thick = float(pb.max() - pb.min())
    if length < MIN_LEN or thick > MAX_WID:
        continue             # a bush clump or a building, not a hedge run
    # Centre on the BODY. The shadow is drawn on one side only, so folding it
    # into the centroid would push the 3D box off the hedge toward the shadow.
    rows.append({'x': cx, 'y': cy, 'len': length, 'wid': thick,
                 'deg': float(np.degrees(np.arctan2(major[1], major[0]))),
                 'px': px, 'py': py})

# Anchor each preview slice on an EXACT teal pixel nearest the centroid: the
# centroid of a dashed run lands in a gap (prints plain grass), and the 2 px
# grow reaches neighbouring bush green (prints bush).
for r in rows:
    on_teal = exact[r['py'], r['px']]
    if on_teal.any():
        r['px'], r['py'] = r['px'][on_teal], r['py'][on_teal]
    k = np.argmin(np.hypot(r['px'] - r['x'] * PX_PER_M, r['py'] - r['y'] * PX_PER_M))
    r['ax'], r['ay'] = float(r['px'][k]), float(r['py'][k])


def one(v):
    """Round to 1 dp, normalising -0.0 (which round() can return and JSON
    prints as -0.0) without disturbing any real value."""
    return round(float(v), 1) + 0.0


rows.sort(key=lambda r: (round(r['y'], 1), round(r['x'], 1)))
entries = []
for r in rows:
    deg = one(r['deg'])
    # atan2 gives -pi for a run lying dead west; fold that one boundary value
    # onto +180 so the consumer never sees two spellings of the same heading.
    entries.append({'x': one(r['x']), 'y': one(r['y']), 'len': one(r['len']),
                    'wid': one(r['wid']), 'deg': 180.0 if deg <= -180.0 else deg})
with open(out_json, 'w') as f:
    json.dump(entries, f, indent=0)
    f.write('\n')
print('wrote %d runs to %s' % (len(entries), out_json))

# --- Clean the atlas: the WHOLE union goes, not just the kept runs -------
mask = union
mask_n = int(mask.sum())


def nearest_fill(acc, um, avoid=None):
    """Grow the surrounding art into the hole, nearest pixel first.

    Copied from tools/remove_markers.py: each hole pixel copies the most common
    colour among its solved 8-neighbours, so what lands in the hole is a real
    map tone with the art's hard edges, not an averaged smudge.

    `avoid` is the one addition and it only withholds a colour from the vote -
    never the mask, the order or the algorithm. A hole with the flat black
    shadow band on one side let nearest-pixel push black into the middle of the
    fill (dark wedges at town (600,145)). If a hole is ringed entirely by
    withheld pixels there is nothing else to take, so the filter is dropped.
    """
    acc = acc.copy()
    known = ~um
    acc[um] = 0.0
    hh, ww = um.shape
    offs = [(dy, dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1)
            if (dy, dx) != (0, 0)]
    pa = np.pad(avoid, ((1, 1), (1, 1))) if avoid is not None else None
    for _ in range(400):
        pend = um & ~known
        if not pend.any():
            break
        pv = np.pad(acc, ((1, 1), (1, 1), (0, 0)))
        pk = np.pad(known, ((1, 1), (1, 1)))
        st = np.stack([pv[1 + dy:1 + dy + hh, 1 + dx:1 + dx + ww]
                       for dy, dx in offs])
        km = np.stack([pk[1 + dy:1 + dy + hh, 1 + dx:1 + dx + ww]
                       for dy, dx in offs])
        if pa is not None:
            km &= ~np.stack([pa[1 + dy:1 + dy + hh, 1 + dx:1 + dx + ww]
                             for dy, dx in offs])
        votes = np.zeros((8, hh, ww), np.int32)
        for a in range(8):
            for b in range(8):
                votes[a] += np.all(st[a] == st[b], axis=2) & km[a] & km[b]
        best = np.argmax(votes, axis=0)
        upd = pend & km.any(axis=0)
        if not upd.any():
            if pa is not None:
                pa = None      # ringed by ink: take what is there
                continue
            break
        ys, xs = np.nonzero(upd)
        acc[ys, xs] = st[best[ys, xs], ys, xs]
        known[ys, xs] = True
    return acc


out = rgb.astype(np.float64)
PAD = SHADOW_REACH + GROW + FUSE + 2  # > how far the mask reaches from any teal px
# Colours the fill must not propagate: the glyph's own shades. Black is NOT
# withheld - it is the map's shadow tone and legitimately surrounds many holes.
INKDED = (extra | np.all(rgb == SHADOW, axis=2) | exact | rail
          | np.all(np.abs(rgb - RAIL) <= RAIL_TOL, axis=2))
INKDED |= dilate(core, INK_EXTRA_REACH) & extra
# The dark band belonging to THIS glyph is withheld too. Without this the fill
# has nothing but the glyph's own black to copy (a fence rail is ringed by its
# outline top and bottom), so it writes the band straight back and the erase
# reads as a scalloped dark strip - measured on the cemetery fence at town
# (25,226). Withholding only the claimed band keeps map-wide shadow usable.
INKDED |= band | shade
# Fill per COMPONENT bbox, including the ones dropped as "not elongated": they
# are still glyph drawn on the map (the 50 m x 33 m blob at town (50,199) is a
# fence that curves, so its PCA minor axis is big). The glyph goes everywhere.
for y0, y1, x0, x1 in boxes:
    y0, y1 = max(0, y0 - PAD), min(h, y1 + PAD + 1)
    x0, x1 = max(0, x0 - PAD), min(w, x1 + PAD + 1)
    um = mask[y0:y1, x0:x1]
    if um.any():
        out[y0:y1, x0:x1] = nearest_fill(out[y0:y1, x0:x1].copy(), um,
                                         INKDED[y0:y1, x0:x1])

# nearest_fill reaches a hole pixel only from known neighbours, so a pocket
# sealed inside the mask never settles. Test reachability, not colour: a filled
# pixel may legitimately be pure black, so "still 0" would be a false alarm.
reach = mask & dilate(~mask, 1)          # mask px touching real art
prev = -1
while int(reach.sum()) != prev:
    prev = int(reach.sum())
    reach |= mask & dilate(reach, 1)
if int((mask & ~reach).sum()):
    print('WARNING: %d masked px sealed off from real art' % int((mask & ~reach).sum()))

res = np.empty_like(arr)
res[..., :3] = np.clip(np.rint(out), 0, 255).astype(np.uint8)
res[..., 3] = arr[..., 3]          # alpha is untouched
Image.fromarray(res, 'RGBA').save(out_png)

changed = np.any(res[..., :3] != arr[..., :3], axis=2)
assert not (changed & ~mask).any(), 'touched pixels outside the mask'
n_changed = int(changed.sum())
# The outermost grown ring often sits on plain ground, so its nearest fill is
# that same ground and the pixel comes back unchanged. That is correct output,
# not an omission - which is why "changed == mask" cannot be an assert.
assert n_changed <= mask_n, 'changed more than the mask'
print('inpainted %d px (%d changed) -> %s' % (mask_n, n_changed, out_png))

# --- Verification on the file as saved -----------------------------------
cln = np.asarray(Image.open(out_png).convert('RGBA'))
residual = int(np.all(cln[..., :3] == TEAL.astype(np.uint8), axis=2).sum())
planted = int(np.all(res[..., :3] == TEAL.astype(np.uint8), axis=2).sum())
# Whole-atlas residual: one leftover dash anywhere is a visible chevron.
assert residual == 0 and planted == 0, 'teal survived the fill'
loose = int(np.all(np.abs(cln[..., :3].astype(int) - TEAL.astype(int))
                   <= np.array([9, 11, 11]), axis=2).sum())

print('---')
print('runs in JSON: %d   total run %.0f m   len min/max %.1f/%.1f m'
      % (len(entries), sum(e['len'] for e in entries),
         min(e['len'] for e in entries), max(e['len'] for e in entries)))
print('median wid %.1f m   px inpainted: %d   changed: %d'
      % (float(np.median([e['wid'] for e in entries])), mask_n, n_changed))
print('residual exact teal anywhere in atlas: %d   near-teal: %d'
      % (residual, loose))
# ...and specifically around every run that was kept: the brief's check. The
# whole-atlas number above already covers it, but a per-run count says whether
# any single strip is the one that leaked.
CLEAN = cln[..., :3].astype(int)
worst = 0
for e in entries:
    cx, cy = e['x'] * PX_PER_M, e['y'] * PX_PER_M
    ax, ay = np.cos(np.radians(e['deg'])), np.sin(np.radians(e['deg']))
    hx = e['len'] * PX_PER_M / 2 + 3
    hy = e['wid'] * PX_PER_M / 2 + 3
    ys = np.arange(max(0, int(cy - hx - 1)), min(h, int(cy + hx + 2)))
    xs = np.arange(max(0, int(cx - hx - 1)), min(w, int(cx + hx + 2)))
    yy, xx = np.meshgrid(ys, xs, indexing='ij')
    inside = (np.abs((xx - cx) * ax + (yy - cy) * ay) <= hx) & \
             (np.abs(-(xx - cx) * ay + (yy - cy) * ax) <= hy)
    n = int((np.all(CLEAN[yy, xx] == TEAL, axis=2) & inside).sum())
    worst = max(worst, n)
print('worst exact-teal count within 3 px of a kept run: %d' % worst)


def cross(img, r, n=15):
    """n px across the run's short axis, through a glyph pixel on it."""
    a = np.asarray(img[..., :3]).astype(int)
    ang = np.radians(r['deg'])
    nx, ny = -np.sin(ang), np.cos(ang)     # short axis = normal to the major axis
    parts = []
    for k in range(n):
        t = k - (n - 1) / 2.0
        x = min(max(int(round(r['ax'] + nx * t)), 0), w - 1)
        y = min(max(int(round(r['ay'] + ny * t)), 0), h - 1)
        parts.append('(%3d,%3d,%3d)' % tuple(a[y, x]))
    return ' '.join(parts)


for i, r in enumerate(sorted(rows, key=lambda r: -r['len'])[:3], 1):
    print('run %d len=%.1f wid=%.1f @(%.1f,%.1f)' % (
        i, r['len'], r['wid'], r['x'], r['y']))
    print('  before %s' % cross(arr, r))
    print('  after  %s' % cross(res, r))