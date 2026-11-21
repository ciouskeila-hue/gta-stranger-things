"""Replicate building_placer.gd's fit math over world3d.json to find parcels where
the clamp makes a building overhang its lot or leave the lot mostly empty.

Usage: python -I fit_audit.py <world3d.json> <metrics.json>
"""
import json
import sys
import math

world = json.load(open(sys.argv[1]))
met = json.load(open(sys.argv[2]))

# glTF/Blender metrics are (X, Y=depth, Z=height). Godot uses Y up.
MODELS = {}
for k, v in met.items():
    MODELS[k] = (v['size_blender_xyz'][0], v['size_blender_xyz'][2], v['size_blender_xyz'][1])

KNOWN = {
    "house01.glb": "house", "storefronts.glb": "shop",
    "house_small_gable.glb": "house", "house_two_storey.glb": "house",
    "house_ranch_garage.glb": "ranch", "house_motel_row.glb": "row",
    "shop_main_street.glb": "shop", "shop_corner_diner.glb": "diner",
    "shop_grocery.glb": "shop", "shop_arcade.glb": "narrow",
    "public_police_station.glb": "public", "public_library.glb": "public",
    "public_school_wing.glb": "long", "industrial_water_tower.glb": "tower",
    "industrial_gas_station.glb": "canopy",
}
STYLE_CAT = {"house": "house", "ranch": "ranch", "block": "shop", "store": "shop",
             "shop": "shop", "diner": "diner", "public": "public",
             "industrial": "public", "narrow": "narrow", "row": "row",
             "long": "long", "tower": "tower"}
MIN_EXT = 4.0

# Which files survive MIN_MODEL_EXTENT? house01/storefronts are 0.87 m -> dropped.
CAT = {}
for f, c in KNOWN.items():
    key = f[:-4]
    if key not in MODELS:
        continue
    sx, sy, sz = MODELS[key]
    if max(sx, sz) < MIN_EXT:
        print('SKIPPED (fragment, %.2f m): %s' % (max(sx, sz), f))
        continue
    CAT.setdefault(c, []).append(key)
print()
for c in sorted(CAT):
    for m in CAT[c]:
        print('  %-9s %-26s %6.2f x %6.2f x %6.2f m' % (c, m, *MODELS[m]))
print()


def aspect(m):
    return MODELS[m][0] / max(0.001, MODELS[m][2])


def adist(a, b):
    la, lb = math.log(max(.001, a)), math.log(max(.001, b))
    return min(abs(la - lb), abs(la + lb))


def pick(style, seed, asp):
    cat = STYLE_CAT.get(style, 'house')
    lst = CAT.get(cat, [])
    if not lst:
        return None
    best = min(adist(asp, aspect(m)) for m in lst)
    short = sorted(m for m in lst if adist(asp, aspect(m)) <= best + 0.15)
    return short[seed % len(short)]


rows = []
overhang = []
empty = []
for b in world['buildings']:
    ew, ed = max(.5, b['w']), max(.5, b['d'])
    bid = b.get('id', 0)
    bh = abs(bid * 2654435761)
    m = pick(b['style'], bh >> 5, ew / max(.001, ed))
    if m is None:
        continue
    msx, msy, msz = MODELS[m]
    q = bh % 4
    even = (q % 2) == 0
    fx, fz = (ew, ed) if even else (ed, ew)
    s = min(fx / msx, fz / msz)
    s_raw = s
    s = min(max(s, 0.6), 3.0)
    bw, bd, bhh = msx * s, msz * s, msy * s
    # coverage against the lot
    cov = (bw * bd) / (ew * ed)
    rows.append((b['style'], m, ew, ed, bw, bd, bhh, s_raw, s, cov, bh % 4))
    mx = max(bw / ew, bd / ed)
    if mx > 1.02:
        overhang.append((b, m, ew, ed, bw, bd, s_raw, s, mx))
    if cov < 0.30:
        empty.append((b, m, ew, ed, bw, bd, s))

print('parcels evaluated:', len(rows))
ns = sum(1 for r in rows if r[7] < 0.6)
nl = sum(1 for r in rows if r[7] > 3.0)
print('clamped at min 0.6 : %d' % ns)
print('clamped at max 3.0 : %d' % nl)
print('OVERHANGING lot    : %d' % len(overhang))
print('lot coverage < 30%% : %d' % len(empty))
print()
print('--- OVERHANGING (model bigger than its parcel) ---')
for b, m, ew, ed, bw, bd, sr, s, mx in sorted(overhang, key=lambda r: -r[8])[:20]:
    print('  %-6s parcel %4.0fx%4.0f  %-22s -> %4.1fx%4.1f  fit=%.2f clamp=%.2f  %.2fx over'
          % (b['style'], ew, ed, m, bw, bd, sr, s, mx))
print()
print('--- BIGGEST UNDERFILL (lot mostly empty) ---')
for b, m, ew, ed, bw, bd, s in sorted(empty, key=lambda r: -(r[2] * r[3]))[:15]:
    print('  %-6s parcel %4.0fx%4.0f m = %5.0f m2  %-22s -> %4.1fx%4.1f m  (%.0f%% covered)'
          % (b['style'], ew, ed, ew * ed, m, bw, bd, 100 * bw * bd / (ew * ed)))
print()
print('--- TALLEST ---')
for r in sorted(rows, key=lambda r: -r[6])[:10]:
    print('  %-22s placed %.1f m tall on %s parcel %0.fx%0.f'
          % (r[1], r[6], r[0], r[2], r[3]))
