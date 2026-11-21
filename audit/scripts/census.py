"""Per-model placement census using building_placer.gd's exact selection math.

Usage: python -I census.py <world3d.json> <metrics.json>
"""
import json
import sys
import math
from collections import Counter, defaultdict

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


cnt = Counter()
heights = defaultdict(list)
lots = defaultdict(list)
for idx, b in enumerate(world['buildings']):
    ew, ed = max(.5, b['w']), max(.5, b['d'])
    # building_placer.gd: int(entry.get("id", i)) -- world3d.json has no "id"
    # field, so the array index is the seed for every building.
    bh = abs(int(b.get('id', idx)) * 2654435761)
    m = pick(b['style'], bh >> 5, ew / max(.001, ed))
    if not m:
        continue
    msx, msy, msz = MODELS[m]
    fx, fz = (ew, ed) if (bh % 4) % 2 == 0 else (ed, ew)
    s = min(max(min(fx / msx, fz / msz), 0.6), 3.0)
    cnt[m] += 1
    heights[m].append(msy * s)
    lots[m].append((b['style'], ew, ed, msx * s, msz * s, msy * s))

print('%-26s %5s %8s %8s %8s   %s' % ('model', 'uses', 'h min', 'h med', 'h max', 'footprint at max use'))
for m, c in cnt.most_common():
    hs = sorted(heights[m])
    worst = max(lots[m], key=lambda r: r[3] * r[4])
    print('%-26s %5d %7.1fm %7.1fm %7.1fm   %5.0fx%5.0f m lot -> %5.1fx%5.1f m bldg, %.1f m tall'
          % (m, c, hs[0], hs[len(hs) // 2], hs[-1], worst[1], worst[2], worst[3], worst[4], worst[5]))
print()
print('total placed:', sum(cnt.values()))
print()
print('--- by style ---')
sc = Counter()
for b in world['buildings']:
    sc[b['style']] += 1

print(dict(sc))
print()
print('--- tallest 12 placements ---')
allp = []
for m, rows in lots.items():
    for r in rows:
        allp.append((r[5], m, r))
for h, m, r in sorted(allp, reverse=True)[:12]:
    print('  %5.1f m tall  %-24s on %-6s lot %3.0fx%3.0f m' % (h, m, r[0], r[1], r[2]))
