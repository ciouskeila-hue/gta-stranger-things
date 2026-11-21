"""Do storefronts face the street?

Every model has its front door / storefront on its local +Z face (measured).
building_placer.gd applies a random quarter-turn per building, so check how many
fronts end up pointing away from the nearest road.

Usage: python -I facing.py <world3d.json> <metrics.json>
"""
import json
import sys
import math
from collections import defaultdict, Counter

world = json.load(open(sys.argv[1]))
met = json.load(open(sys.argv[2]))
MODELS = {k: (v['size_blender_xyz'][0], v['size_blender_xyz'][2], v['size_blender_xyz'][1])
          for k, v in met.items()}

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
CAT = defaultdict(list)
for f, c in KNOWN.items():
    k = f[:-4]
    if k in MODELS and max(MODELS[k][0], MODELS[k][2]) >= 4.0:
        CAT[c].append(k)


def asp(m):
    return MODELS[m][0] / max(.001, MODELS[m][2])


def ad(a, b):
    la, lb = math.log(max(.001, a)), math.log(max(.001, b))
    return min(abs(la - lb), abs(la + lb))


def pick(style, seed, a):
    lst = CAT.get(STYLE_CAT.get(style, 'house'), [])
    if not lst:
        return None
    b = min(ad(a, asp(m)) for m in lst)
    s = sorted(m for m in lst if ad(a, asp(m)) <= b + 0.15)
    return s[seed % len(s)]


# Road cells come from world3d.json (town.json has no roads).
roads = set()
_w3 = json.load(open(r'C:\Users\pc\gta-web\godot\data\world3d.json'))
for r in _w3['roads']:
    if r.get('c') == 'pave':
        roads.add((int(r['x']), int(r['y'])))


def nearest_road_dir(cx, cy, radius=40):
    """Direction from the building centre to the nearest paved cell."""
    best = None
    bestd = 1e18
    for (rx, ry) in roads:
        dx, dy = rx + 2 - cx, ry + 2 - cy
        d2 = dx * dx + dy * dy
        if d2 < bestd:
            bestd = d2
            best = (dx, dy)
    if best is None:
        return None
    n = math.hypot(*best) or 1.0
    return (best[0] / n, best[1] / n), math.sqrt(bestd)


# Model front is +Z in glTF. Godot: model local +Z rotated by yaw about Y.
# After yaw, front in world = (sin(yaw), 0, cos(yaw)).
facing_deg = Counter()
aligned = 0
total = 0
rows = []
for idx, b in enumerate(world['buildings']):
    ew, ed = max(.5, b['w']), max(.5, b['d'])
    bh = abs(int(b.get('id', idx)) * 2654435761)
    m = pick(b['style'], bh >> 5, ew / max(.001, ed))
    if not m:
        continue
    msx, msy, msz = MODELS[m]
    q = bh % 4
    yaw = q * math.pi / 2
    fx, fz = (ew, ed) if q % 2 == 0 else (ed, ew)
    s = min(max(min(fx / msx, fz / msz), 0.6), 3.0)
    cx = b['x'] + ew * 0.5
    cy = b['y'] + ed * 0.5
    rd = nearest_road_dir(cx, cy)
    if rd is None:
        continue
    (rx, ry), dist = rd
    fwx, fwz = math.sin(yaw), math.cos(yaw)
    dot = fwx * rx + fwz * ry
    total += 1
    facing_deg[q] += 1
    # Building axis-aligned: front faces one of +/-X/+-Z. Street side is whichever
    # road direction dominates.
    dominant_x = abs(rx) >= abs(ry)
    street_axis = (1 if rx > 0 else -1, 0) if dominant_x else (0, 1 if ry > 0 else -1)
    front_axis = (round(fwx), round(fwz))
    ok = front_axis == street_axis
    if ok:
        aligned += 1
    rows.append((m, q, ok, dist, front_axis, street_axis, cx, cy))

print('buildings analysed:', total)
print('yaw quarter distribution:', dict(facing_deg))
print()
print('front facing the road : %d  (%.0f%%)' % (aligned, 100 * aligned / total))
print('front facing AWAY/other: %d  (%.0f%%)' % (total - aligned,
                                                  100 * (total - aligned) / total))
print()
# Of the shops specifically
shop_rows = [r for r in rows if 'shop' in r[0] or 'public' in r[0]]
shop_ok = sum(1 for r in shop_rows if r[2])
print('shop/public buildings: %d, fronting the road: %d (%.0f%%)'
      % (len(shop_rows), shop_ok, 100 * shop_ok / max(1, len(shop_rows))))
