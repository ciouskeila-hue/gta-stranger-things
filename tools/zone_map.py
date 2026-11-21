"""Turn the APK's 2D town map into a clean GROUND map.

THE PROBLEM
-----------
hawkins_world.png is a MAP, drawn for a camera 60 m above the town. It carries
the road layout, the lawns, the water - and also every object in town, drawn as
a 1-2 pixel glyph: cars, bushes, fences, hedges, benches, bin bags. At 8 px/m
one atlas texel is 12.5 cm, so at eye level one glyph is a 12 cm block magnified
20x. Blurring the atlas to hide the glyphs (the shader's first approach) turns
each one into a 2 m dark smear lying on the lawn: measured, the street frames
were covered in brown/grey smudges that read as spilled paint.

THE FIX
-------
Classify every atlas pixel into a ground class - asphalt, pavement, grass,
dirt, water, road paint - and throw every other pixel away. Then resample the
classes onto a 0.5 m grid, filling object pixels with the class of the ground
around them. What comes out is a zone map: the same road layout and the same
lawns, with no cars, no hedges and no fences painted into the floor.

That image is what the ground shader samples. It is flat by construction, so
its colour is trustworthy at any distance, and its edges are real zone
boundaries (kerbs, road edges) which is what a floor should have.

Usage: python -I tools/zone_map.py
"""
import json
import os

import numpy as np
from PIL import Image

ROOT = 'C:/Users/pc/gta-web'
SRC = os.path.join(ROOT, 'godot/assets/world/hawkins_world.clean.png')
OUT = os.path.join(ROOT, 'godot/assets/world/hawkins_ground.png')
TOWN = os.path.join(ROOT, 'godot/data/town.json')

# 8 px per metre in, 2 px per metre out. 0.5 m cells: a kerb is one cell, a
# lane stripe is one cell, and the whole world is 1344x768 - small enough that
# the shader can read it at LOD 0 everywhere without shimmering.
SRC_PPM = 8
OUT_PPM = 2

# Reference colours, measured from the atlas (sRGB 0-255). Order matters: the
# first match within tolerance wins, so the specific paints come before the
# generic greys.
CLASSES = [
    # name,              rgb,              tolerance, guard
    #
    # The guard is a hue test applied on top of the distance test. Without it
    # the grey classes swallow vegetation: the atlas's dark tree canopies sit
    # around (50,60,55), which is 17 units from the asphalt reference (40,48,62)
    # and therefore "asphalt" by distance alone. That is what drew the grey
    # blobs across the lawns - every woodland was a car park. Every grey surface
    # in this atlas is bluish (b >= g + 6) while every leaf is not, so the guard
    # is one comparison and it removes the whole class of error.
    ('water',       (18, 70, 101),  34,  None),
    ('paint_white', (236, 236, 230), 26,  None),
    ('paint_yellow', (208, 176, 62), 34,  None),
    ('asphalt',     (40, 48, 62),   22,  'grey'),
    ('asphalt2',    (56, 64, 78),   14,  'grey'),
    ('pavement',    (128, 128, 136), 22,  'grey'),
    ('pavement2',   (160, 160, 168), 20,  'grey'),
    ('grass',       (44, 74, 50),   26,  'green'),
    ('grass2',      (62, 92, 58),   20,  'green'),
    ('dirt',        (104, 88, 56),  26,  None),
    ('sand',        (176, 160, 116), 26,  None),
]


def _guard(name, a):
    """Hue test for a class, as a boolean mask over the whole image."""
    if name == 'grey':
        # b - g in a grey surface is 6-14; a leaf canopy is negative.
        return a[..., 2].astype(np.int16) - a[..., 1] >= 6
    if name == 'green':
        return a[..., 1].astype(np.int16) - a[..., 2] >= 4
    return np.ones(a.shape[:2], bool)

# Classes that are ground and therefore allowed to own a cell.
GROUND = {'water', 'asphalt', 'asphalt2', 'pavement', 'pavement2',
          'grass', 'grass2', 'dirt', 'sand', 'paint_white', 'paint_yellow'}

# Output colours per class, in sRGB. These deliberately do not come from the
# atlas: the atlas is drawn a stop darker than daylight so that it reads as a
# map from above, and the shader's gamma/gain would then have to fight it.
# These are the colours the surfaces have at noon under a bright sky.
OUT_RGB = {
    'asphalt':      (78, 80, 84),
    'asphalt2':     (78, 80, 84),
    'pavement':     (150, 148, 143),
    'pavement2':    (150, 148, 143),
    'grass':        (96, 124, 66),
    'grass2':       (96, 124, 66),
    'dirt':         (139, 121, 92),
    'sand':         (188, 176, 148),
    'water':        (34, 78, 104),
    'paint_white':  (226, 226, 220),
    'paint_yellow': (214, 182, 70),
}

# Cell-level priority when a 0.5 m cell contains several classes: paint has to
# win over the asphalt it sits on, and water has to win over the grass bank it
# touches, otherwise the road loses its stripes and the lake its shore.
PRIORITY = {'paint_white': 6, 'paint_yellow': 6, 'water': 5, 'asphalt': 4,
            'asphalt2': 4, 'pavement': 3, 'pavement2': 3, 'dirt': 2,
            'sand': 2, 'grass': 1, 'grass2': 1}


def classify(a):
    """Nearest reference colour within tolerance; 0 = object/unclassified."""
    h, w = a.shape[:2]
    label = np.zeros((h, w), np.int16)
    best = np.full((h, w), 1e9, np.float32)
    for idx, (name, rgb, tol, guard) in enumerate(CLASSES, start=1):
        d = np.sqrt(((a.astype(np.float32) - np.array(rgb, np.float32)) ** 2)
                    .sum(axis=2))
        ok = (d < tol) & (d < best) & _guard(guard, a)
        label[ok] = idx
        best[ok] = d[ok]
    return label


def _box_sum(mask, r):
    """Count of True in a (2r+1)^2 window around every pixel, via integral."""
    a = np.pad(mask.astype(np.int32), ((1, 0), (1, 0)))
    ii = a.cumsum(0).cumsum(1)

    def at(y, x):
        y = np.clip(y, 0, ii.shape[0] - 1)
        x = np.clip(x, 0, ii.shape[1] - 1)
        return ii[y, x]

    h, w = mask.shape
    ys = np.arange(h)
    xs = np.arange(w)
    y0 = ys - r
    y1 = ys + r + 1
    x0 = xs - r
    x1 = xs + r + 1
    total = (at(y1[:, None], x1[None, :]) - at(y0[:, None], x1[None, :])
             - at(y1[:, None], x0[None, :]) + at(y0[:, None], x0[None, :]))
    return total


def despeckle(label, r=5, keep_frac=0.30, passes=2):
    """Replace isolated pixels by their neighbourhood's majority class.

    The atlas draws a bush as four dark-green pixels inside a lawn, a bench as
    two greys on a pavement. Some of those land within tolerance of a GROUND
    class and survive classification as a single isolated cell - which is what
    turned the zone map into green and brown confetti instead of a lawn. A
    majority vote over a 1.2 m window removes anything the map only draws one
    or two pixels of, and leaves roads, kerbs and lake shores alone because
    those are tens of pixels wide.

    Object pixels (label 0) are left untouched here: they are not yet ground and
    the fill pass afterwards decides what ground they belong to.
    """
    names_n = len(CLASSES)
    for _ in range(passes):
        counts = np.stack([_box_sum(label == i, r) for i in range(1, names_n + 1)],
                          axis=0)
        # Ignore objects when voting, so a lawn next to a car still votes lawn.
        best = counts.argmax(axis=0) + 1
        strongest = counts.max(axis=0)
        # label 0 (object) has no class of its own; index it at class 1 only so
        # the gather below never wraps to the last class.
        idx = np.clip(label - 1, 0, names_n - 1)
        own = counts[idx, np.arange(label.shape[0])[:, None],
                     np.arange(label.shape[1])[None, :]]
        swap = ((label != 0) & (strongest > 0)
                & (own < strongest * keep_frac))
        label = np.where(swap, best, label)
    return label


def cell_despeckle(label, r=2, keep_frac=0.5, passes=2):
    """Majority vote on the 0.5 m cell grid, by weight rather than by count.

    Same integral-image trick as despeckle(), but over cell LABELS (1..N) with
    0 meaning "no ground here yet" - a cell that is all object keeps its 0 and
    is filled by the dilation pass afterwards, so it must not be voted into a
    neighbour's class here.
    """
    names_n = len(CLASSES)
    weight = np.array([4.0 if PRIORITY[c[0]] >= 5 else 1.0 for c in CLASSES],
                      np.float32)
    for _ in range(passes):
        counts = np.stack([_box_sum(label == i, r) for i in range(1, names_n + 1)],
                          axis=0).astype(np.float32)
        counts *= weight[:, None, None]
        best = counts.argmax(axis=0) + 1
        strongest = counts.max(axis=0)
        idx = np.clip(label - 1, 0, names_n - 1)
        own = counts[idx, np.arange(label.shape[0])[:, None],
                     np.arange(label.shape[1])[None, :]]
        swap = ((label != 0) & (strongest > 0)
                & (own < strongest * keep_frac))
        label = np.where(swap, best, label)
    return label


def main():
    src = np.asarray(Image.open(SRC).convert('RGB'))
    sh, sw = src.shape[:2]
    label = classify(src)

    # Roofs are not ground.
    #
    # town.json carries every building's atlas rectangle. A roof is drawn in the
    # same light grey as a pavement, so distance alone classifies it as one - and
    # because a building is 100% "ground" after that, the hole-filling pass never
    # touches it and the building's whole footprint stays a pale slab on the
    # floor. Rendered at 03_corner that is a white marble plaza where a shop
    # block should be. Zeroing the rectangles makes them objects again, so the
    # fill takes each one from the pavement or lawn that actually surrounds it.
    kept_roof = 0
    if os.path.exists(TOWN):
        try:
            town = json.load(open(TOWN, encoding='utf-8'))
            for b in town.get('buildings', []):
                px = b.get('px')
                if not px or len(px) != 4:
                    continue
                x0, y0, x1, y1 = [int(v) for v in px]
                x0 = max(0, min(sw, x0)); x1 = max(0, min(sw, x1))
                y0 = max(0, min(sh, y0)); y1 = max(0, min(sh, y1))
                if x1 > x0 and y1 > y0:
                    label[y0:y1, x0:x1] = 0
                    kept_roof += 1
        except (OSError, ValueError, KeyError, TypeError) as e:
            print('  town.json not usable for roof masking: %s' % e)
    print('  roofs masked as object: %d' % kept_roof)

    label = despeckle(label)

    names = [c[0] for c in CLASSES]
    # Stats, so the split is a fact in the log rather than a hope.
    total = float(label.size)
    for i, n in enumerate(names, start=1):
        f = float((label == i).sum()) / total
        print('  %-12s %6.2f%%' % (n, f * 100.0))
    print('  %-12s %6.2f%%' % ('object', float((label == 0).sum()) / total * 100.0))

    scale = SRC_PPM // OUT_PPM
    oh, ow = sh // scale, sw // scale
    out = np.zeros((oh, ow, 3), np.uint8)

    # Per cell: a WEIGHTED majority vote, not a priority vote.
    #
    # The first version picked the highest-priority class present in the cell,
    # so one grey anti-aliasing pixel on a lawn turned that whole 0.5 m cell into
    # pavement - and at 8 px/m the atlas is full of grey anti-aliased edges
    # around every object. Rendered, that produced the 2-4 m grey and brown
    # blotches lying across lawns and roads that every probe failed to remove
    # from the shader, because they were never in the shader: they were in this
    # map.
    #
    # Now a class must actually be a meaningful share of the cell to own it. The
    # two exceptions keep their priority, at 4x the weight, because they are
    # genuinely thin: a lane stripe is 4 atlas px in a 4x4 cell and a shoreline
    # pixel is all a lakeside cell may have.
    weight = np.array([4.0 if PRIORITY[n] >= 5 else 1.0 for n in names],
                      np.float32)
    cell_label = np.zeros((oh, ow), np.int16)
    filled = np.zeros((oh, ow), bool)
    for y in range(oh):
        block = label[y * scale:(y + 1) * scale, :]
        for x in range(ow):
            col = block[:, x * scale:(x + 1) * scale].ravel()
            counts = {}
            for v in col:
                if v == 0:
                    continue
                counts[int(v)] = counts.get(int(v), 0) + 1
            if not counts:
                continue
            best_lbl = max(counts,
                           key=lambda k: counts[k] * float(weight[k - 1]))
            cell_label[y, x] = best_lbl
            filled[y, x] = True

    # One more majority pass on the CELL grid. Even a weighted vote leaves a
    # ragged one-cell fringe wherever a road meets grass, because the atlas
    # blends the two over 3-4 px. Over a 2.5 m window a fringe cell surrounded
    # by another class is outvoted, which is what turns the ragged edge into the
    # clean kerb line a floor should have.
    cell_label = cell_despeckle(cell_label, r=2, keep_frac=0.5, passes=2)

    # Road paint must not act as a FILL source.
    #
    # The holes are 53% of the map, and the fill dilates whatever is around them.
    # Paint cells are the highest-priority class of all, so a single 0.5 m paint
    # cell sitting in a parking lot grew outward across every object cell within
    # 64 passes and became a 15 x 14 m white triangle lying at the corner of the
    # lot - measured at 469 cells around scene (-91, -107), which is the white
    # slab the 03_corner frame shows. Paint is a mark ON the ground, never the
    # ground around something, so it is held back and pasted on after the fill.
    paint_mask = np.isin(cell_label, [names.index('paint_white') + 1,
                                      names.index('paint_yellow') + 1])
    paint_lbl = cell_label.copy()
    paint_done = filled & paint_mask
    cell_label = np.where(paint_mask, 0, cell_label)
    filled = filled & ~paint_mask

    for y in range(oh):
        for x in range(ow):
            if filled[y, x]:
                out[y, x] = OUT_RGB[names[int(cell_label[y, x]) - 1]]

    # Fill the holes: grow from filled cells, 1 px per pass, so a car's footprint
    # becomes the road it is parked on and a hedge's becomes the lawn around it.
    missing = np.argwhere(~filled)
    print('  cells needing fill: %d of %d (%.1f%%)'
          % (missing.shape[0], filled.size,
             100.0 * missing.shape[0] / filled.size))
    for _ in range(64):
        if filled.all():
            break
        # Shift-and-OR in four directions, only into empty cells.
        grow = out.copy()
        f2 = filled.copy()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            rolled = np.roll(np.roll(out, dy, axis=0), dx, axis=1)
            rolled_f = np.roll(np.roll(filled, dy, axis=0), dx, axis=1)
            take = (~f2) & rolled_f
            grow[take] = rolled[take]
            f2 |= take
        out, filled = grow, f2

    # Paste the paint back on, exactly where it was classified - after the fill,
    # so it can be a mark but never a source.
    for y in range(oh):
        for x in range(ow):
            if paint_done[y, x]:
                out[y, x] = OUT_RGB[names[int(paint_lbl[y, x]) - 1]]

    # How much each class owns AFTER the fill, so the fill's inflation is a
    # number and not a suspicion.
    post = out.reshape(-1, 3)
    names_by_rgb = {v: k for k, v in OUT_RGB.items()}
    for col in sorted(set(map(tuple, post.tolist())),
                      key=lambda c: -(np.all(post == np.array(c, np.uint8),
                                             axis=1)).sum()):
        n = int(np.all(post == np.array(col, np.uint8), axis=1).sum())
        print('  out %-14s %6.2f%%' % (names_by_rgb.get(col, str(col)),
                                       100.0 * n / post.shape[0]))

    Image.fromarray(out, 'RGB').save(OUT)
    print('wrote %s  %d x %d  (%.1f m per px)'
          % (OUT, ow, oh, 1.0 / OUT_PPM))


if __name__ == '__main__':
    main()