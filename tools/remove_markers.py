"""Erase the original game's map-screen markers from the ground atlas.

What they are
-------------
Not engine artefacts. The untouched APK map sprites under apkwork/worldart/
carry them, and world3d.json lists 160 portals at exactly these pixel
positions. They are the MAP SCREEN's markers, and the stitcher pastes those map
sprites together to build the 3D ground - so the UI circles ended up painted
onto the road as ~20 m discs. They were visible in every screenshot.

There are three rim colours, ~40 discs of each (measured on the untouched
atlas with tools/find_map_markers.py):

    violet (136,   0, 255)   interior ( 96, 71,128) / (135,108,160) / ( 54, 33, 94)
    blue   ( 59,   0, 255)   interior ( 64, 47, 84) / ( 62, 59, 90) / ( 79, 47, 84)
    red    (206,   0,   3)   interior ( 75, 59, 41) / ( 71, 42, 34) / (148,108,111)

Every disc is 34 px across, so the stroke sits at r = 16.

Why the inverse works for the interior and not for the stroke
-------------------------------------------------------------
The interior tones are a 20 % wash of the rim colour over the real ground. For
the violet family, obs = 0.2*(136,0,255) + 0.8*ground inverts exactly:

    ( 96, 71,128) -> (86, 89, 96)   asphalt     (86, 88, 97)
    (135,108,160) -> (135,135,136)  sidewalk    (134,134,137)
    ( 54, 33, 94) -> (33, 41, 54)   shadow      (33, 41, 55)
    (175, 84, 76) -> (185,105, 31)  lane stripe (184,104, 32)

and the same holds for the other two families with their own rim colour. That
is why the inverse, and not a rectangle mask, is used: it restores the roads,
the lane stripes, the bench and the NPCs the discs were drawn over, instead of
erasing everything in a bounding box (an early version did exactly that and
wiped the bench and two NPCs).

The stroke itself is the rim colour at alpha 1 - the ground under it is gone -
and its 2 px antialiased flanks carry far less than 20 %, so the same inverse
turns them into grey visibly darker than the road (measured (92,66,123) ->
(81,83,90) against asphalt (86,88,97)). That mismatch is the dark arc a naive
global mask leaves around every ring. So the whole band |d-16| <= 3 is treated
as a hole, as are the exterior flanks where the wash is weaker than 20 %.

Filling
-------
Unknown pixels are filled by iterative neighbour averaging inside a crop large
enough to contain the whole disc group. Discs whose rings touch are filled
together: five violet discs sit 32 px apart at radius 16, so their rings are
adjacent and a per-disc crop would average a neighbour's purple back in.

Usage:
  python -I tools/remove_markers.py <in.png> <out.png>
"""
from collections import deque
import sys

import numpy as np
from PIL import Image

src = sys.argv[1]
dst = sys.argv[2]

RADIUS = 16
BAND = 3
ALPHA = 0.2
COVER_MIN = 0.45
NB = 64

# Rim -> (interior palette, ground palette). Ground colours are the real map
# tones each family's interiors invert onto.
FAMILIES = {
    'violet': dict(rim=(136.0, 0.0, 255.0)),
    'blue':   dict(rim=(59.0, 0.0, 255.0)),
    'red':    dict(rim=(206.0, 0.0, 3.0)),
}

img = Image.open(src).convert('RGBA')
arr = np.asarray(img).astype(np.float64)
h, w = arr.shape[:2]
orig = arr[..., :3].copy()

mx = orig.max(axis=2)
mn = orig.min(axis=2)
sat = mx - mn
vivid = (sat > 110) & (mx > 130)
vy, vx = np.nonzero(vivid)
print(f'{src}: {w}x{h}  vivid px={len(vy)}')

# --- Hough over all vivid pixels, vectorised -----------------------------
ang = np.arange(NB) * (2 * np.pi / NB)
best_score = np.zeros((h, w), np.float64)
for rad in (15, 16, 17):
    dy = np.rint(rad * np.sin(ang)).astype(np.int32)
    dx = np.rint(rad * np.cos(ang)).astype(np.int32)
    acc = np.zeros(h * w, np.int32)
    for k in range(NB):
        cy = vy - dy[k]
        cx = vx - dx[k]
        ok = (cy >= 0) & (cy < h) & (cx >= 0) & (cx < w)
        idx = cy[ok] * w + cx[ok]
        if idx.size:
            acc += np.bincount(idx, minlength=h * w).astype(np.int32)
    np.maximum(best_score, (acc.reshape(h, w) / NB), out=best_score)

flat = best_score.ravel()
order = np.argsort(-flat)
peaks = []
for idx in order:
    s = flat[idx]
    if s < COVER_MIN or len(peaks) >= 2000:
        break
    cy, cx = int(idx // w), int(idx % w)
    # The cluster's discs are only 32 px apart, so suppression has to be well
    # under a diameter or neighbours are swallowed. 6 px left 40 of ~120.
    if any(abs(cy - py) <= 4 and abs(cx - px) <= 4 for _, py, px in peaks):
        continue
    peaks.append((float(s), cy, cx))

# --- Classify each ring by its dominant rim colour -----------------------
def classify(cy, cx):
    a2 = np.arange(120) * (2 * np.pi / 120)
    ys = np.rint(cy + RADIUS * np.sin(a2)).astype(int)
    xs = np.rint(cx + RADIUS * np.cos(a2)).astype(int)
    ok = (ys >= 0) & (ys < h) & (xs >= 0) & (xs < w)
    ring = orig[ys[ok], xs[ok]]
    rs, gs, bs = ring[:, 0], ring[:, 1], ring[:, 2]
    # Rim tones all have near-zero green.
    vivid_ring = (rs.max() if False else np.max(ring, axis=1)) > 150
    dark_green = gs < 40
    use = vivid_ring & dark_green
    if use.sum() < 30:
        return None
    vals, counts = np.unique(ring[use].astype(np.int64), axis=0,
                             return_counts=True)
    return tuple(int(v) for v in vals[np.argmax(counts)])


discs = []
for score, cy, cx in peaks:
    rim_col = classify(cy, cx)
    if rim_col is None:
        continue
    fam = None
    for name, spec in FAMILIES.items():
        if max(abs(rim_col[i] - spec['rim'][i]) for i in range(3)) <= 22:
            fam = name
            break
    if fam is None:
        continue
    discs.append((cy, cx, fam, rim_col))

from collections import Counter
print(f'ring candidates={len(peaks)}  accepted={len(discs)}  '
      f'by family={dict(Counter(d[2] for d in discs))}')

# --- Ground palette, sampled away from every disc -----------------------
# A per-disc annulus cannot work: in the packed cluster the rings touch, so the
# annulus around one disc lies inside its neighbours and returns marker colour.
all_disc = np.zeros((h, w), bool)
for cy, cx, _, _ in discs:
    y0, y1 = max(0, cy - 26), min(h, cy + 27)
    x0, x1 = max(0, cx - 26), min(w, cx + 27)
    yy = np.arange(y0, y1)[:, None] - cy
    xx = np.arange(x0, x1)[None, :] - cx
    all_disc[y0:y1, x0:x1] |= np.hypot(yy, xx) <= 26

far = ~all_disc & ~vivid
gc = orig[far].reshape(-1, 3).astype(np.int64)
uniq, cnt = np.unique(gc, axis=0, return_counts=True)
palette = uniq[np.argsort(-cnt)[:32]].astype(np.float64)
print('ground palette:', [tuple(int(v) for v in c) for c in palette[:8]])

# --- Invert each family, mark the untrustworthy --------------------------
out = orig.copy()
unknown = np.zeros((h, w), bool)
PALETTE_TOL = 12.0

for cy, cx, fam, rim_col in discs:
    y0, y1 = max(0, cy - RADIUS - BAND), min(h, cy + RADIUS + BAND + 1)
    x0, x1 = max(0, cx - RADIUS - BAND), min(w, cx + RADIUS + BAND + 1)
    yy = np.arange(y0, y1)[:, None] - cy
    xx = np.arange(x0, x1)[None, :] - cx
    dd = np.hypot(yy, xx)
    core = dd <= RADIUS - BAND
    band = (dd > RADIUS - BAND) & (dd <= RADIUS + BAND)

    tint = np.array(FAMILIES[fam]['rim'])
    cand = (orig[y0:y1, x0:x1] - ALPHA * tint) / (1.0 - ALPHA)
    ok_range = np.all((cand >= 0) & (cand <= 255), axis=2)
    # A clean inverse of real ground is never violet/blue-dominant; ground has
    # blue at or below green everywhere in this atlas.
    not_violet = cand[..., 2] <= cand[..., 1] + 15
    dist = np.min(np.linalg.norm(
        cand[:, :, None, :] - palette[None, None, :, :], axis=3), axis=2)
    good = ok_range & not_violet & (dist <= PALETTE_TOL)

    # Opaque portal disc detection. The ladder-glyph disc is not a wash over
    # ground: it is a drawn picture, so its interior does not invert back to
    # ground at all. Two symptoms, both measured on the untouched atlas:
    #   * only 0.40-0.70 of the core lands on a palette colour (real discs:
    #     0.78-1.00), and
    #   * over half the core inverts to near-black shadow, because the glyph's
    #     own dark fill happens to invert onto the shadow tone (real discs:
    #     0.00-0.06).
    # The second test is the decisive one - accepting that glyph as "shadow"
    # is what painted the ladder disc solid dark grey after the fill.
    dark_inv = good & (cand.max(axis=2) < 70)
    if (float(good[core].mean()) < 0.55
            or float(dark_inv[core].mean()) > 0.20):
        # Nothing inside is recoverable ground, so the whole disc is a hole.
        unknown[y0:y1, x0:x1] |= dd <= RADIUS + BAND
        continue

    ok = core & good
    sub = out[y0:y1, x0:x1]
    sub[ok] = cand[ok]
    # Stroke plus both antialiased flanks are always holes: the inverse is
    # measurably too dark there.
    unknown[y0:y1, x0:x1] |= band | (core & ~good)

print(f'to fill={int(unknown.sum())}')

# --- Group touching discs, then fill each group -------------------------
def group(items, gap):
    groups = []
    open_ = list(items)
    while open_:
        seed = open_.pop()
        g = [seed]
        changed = True
        while changed:
            changed = False
            rest = []
            for it in open_:
                if any(abs(it[0] - o[0]) <= gap and abs(it[1] - o[1]) <= gap
                       for o in g):
                    g.append(it)
                    changed = True
                else:
                    rest.append(it)
            open_ = rest
        groups.append(g)
    return groups


groups = group(discs, 2 * RADIUS + 2 * BAND + 3)
print(f'disc groups={len(groups)}  sizes={[len(g) for g in groups]}')

def nearest_fill(acc, um):
    """Grow the surrounding art into the hole, nearest pixel first.

    The older fill averaged the eight solved neighbours per step, which is right
    for a photograph and wrong for this atlas: the ground is pixel art on a
    fixed palette, so averaging invents muddy in-between tones that no other
    part of the map has. A 34 px disc filled that way reads as a soft grey
    smudge against hard-edged trees and grass.

    Instead each hole pixel copies the most common colour among its solved
    8-neighbourhood, and the front advances one pixel per pass - which is
    exactly a nearest-pixel fill, so what lands in the hole is a real map tone
    from the immediately adjacent art, with the same hard edges.
    """
    acc = acc.copy()
    known = ~um
    acc[um] = 0.0
    hh, ww = um.shape
    offs = [(dy, dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1)
            if (dy, dx) != (0, 0)]
    for _ in range(400):
        pend = um & ~known
        if not pend.any():
            break
        # np.pad instead of np.roll: roll wraps, so a pixel at the far edge
        # masquerades as a neighbour of the opposite edge and the vote picks up
        # colour from the wrong side of the crop.
        pv = np.pad(acc, ((1, 1), (1, 1), (0, 0)))
        pk = np.pad(known, ((1, 1), (1, 1))).astype(bool)
        st = np.stack([pv[1 + dy:1 + dy + hh, 1 + dx:1 + dx + ww]
                       for dy, dx in offs])          # (8, hh, ww, 3)
        km = np.stack([pk[1 + dy:1 + dy + hh, 1 + dx:1 + dx + ww]
                       for dy, dx in offs])          # (8, hh, ww)
        # Vote only among SOLVED neighbours. Counting unsolved ones too made a
        # neighbourhood with no solved pixel agree with itself on (0,0,0) and
        # win the vote, which painted the holes solid black.
        votes = np.zeros((8, hh, ww), np.int32)
        for a in range(8):
            for b in range(8):
                votes[a] += np.all(st[a] == st[b], axis=2) & km[a] & km[b]
        best = np.argmax(votes, axis=0)
        upd = pend & km.any(axis=0)
        if not upd.any():
            break
        ys, xs = np.nonzero(upd)
        acc[ys, xs] = st[best[ys, xs], ys, xs]
        known[ys, xs] = True
    return acc


filled = 0
for g in groups:
    ys = [d[0] for d in g]
    xs = [d[1] for d in g]
    cy0 = max(0, min(ys) - RADIUS - BAND - 2)
    cy1 = min(h, max(ys) + RADIUS + BAND + 3)
    cx0 = max(0, min(xs) - RADIUS - BAND - 2)
    cx1 = min(w, max(xs) + RADIUS + BAND + 3)
    um = unknown[cy0:cy1, cx0:cx1]
    if not um.any():
        continue
    filled += int(um.sum())
    # Seed from `out`, not `orig`: `out` holds the inverted interior. Seeding
    # from the original discards it, and the purple then averages into itself.
    out[cy0:cy1, cx0:cx1] = nearest_fill(out[cy0:cy1, cx0:cx1].copy(), um)

print(f'filled {filled} px')

res = np.concatenate([np.clip(np.rint(out), 0, 255), arr[..., 3:4]], axis=2)
Image.fromarray(res.astype(np.uint8), 'RGBA').save(dst)
print('wrote', dst)
