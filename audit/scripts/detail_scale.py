"""At the scale building_placer actually applies, how big do the details get?

Reads each model's door / window vertex height range and multiplies by the
largest scale the placer uses for that model in this town.

Usage: python -I detail_scale.py <world3d.json> <metrics.json>
"""
import json
import struct
import sys
import os
import math

COMP = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2), 5123: ('H', 2),
        5125: ('I', 4), 5126: ('f', 4)}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
BDIR = r'C:\Users\pc\gta-web\godot\assets\buildings'
world = json.load(open(sys.argv[1]))
met = json.load(open(sys.argv[2]))


def load(path):
    d = open(path, 'rb').read()
    _, _, ln = struct.unpack_from('<III', d, 0)
    off, js, bc = 12, None, None
    while off < ln:
        cl, ct = struct.unpack_from('<II', d, off)
        p = d[off + 8: off + 8 + cl]
        if ct == 0x4E4F534A:
            js = json.loads(p.decode('utf-8'))
        elif ct == 0x004E4942:
            bc = p
        off += 8 + cl + ((4 - cl % 4) % 4 if cl % 4 else 0)
    return js, bc


def acc(g, bc, i):
    a = g['accessors'][i]
    nc = NCOMP[a['type']]
    fmt, sz = COMP[a['componentType']]
    bv = g['bufferViews'][a['bufferView']]
    base = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    st = bv.get('byteStride') or (sz * nc)
    return [list(struct.unpack_from('<' + fmt * nc, bc, base + k * st))
            for k in range(a['count'])]


# max placed scale per model, taken from the audit's observed values
MAXSCALE = {
    'shop_main_street': 3.0, 'shop_grocery': 3.0, 'shop_hardware': 3.0,
    'house_small_gable': 1.5, 'house_two_storey': 3.0,
}
SCALE_OBS = {
    'shop_main_street': 2.667, 'shop_grocery': 3.0, 'shop_hardware': 2.667,
    'house_small_gable': 0.6, 'house_two_storey': 2.0,
}

print('%-22s %-22s %7s %8s %10s %10s' % ('model', 'feature', 'model_m',
                                         'scale', 'placed_m', 'verdict'))
FOR_REAL = {'door': 2.1, 'storefront': 3.0, 'window': 1.5}
for name in ['shop_grocery', 'shop_main_street', 'shop_hardware',
             'shop_two_storey', 'house_two_storey', 'house_small_gable']:
    p = os.path.join(BDIR, name + '.glb')
    if not os.path.exists(p):
        continue
    g, bc = load(p)
    mats = g.get('materials', [])
    sc = SCALE_OBS.get(name, 1.0)
    for tag, real in (('Door', 2.1), ('Storefront', 3.0), ('Glass', 1.5)):
        lo, hi, n = 1e9, -1e9, 0
        for mesh in g.get('meshes', []):
            for prim in mesh.get('primitives', []):
                mi = prim.get('material', -1)
                if mi < 0 or tag.lower() not in mats[mi].get('name', '').lower():
                    continue
                for v in acc(g, bc, prim['attributes']['POSITION']):
                    lo = min(lo, v[1]); hi = max(hi, v[1]); n += 1
        if n == 0:
            continue
        if tag == 'Glass':
            hgt = hi - lo
        else:
            hgt = hi - lo
        placed = hgt * sc
        verdict = 'ok'
        if placed > real * 1.5:
            verdict = 'TOO BIG (%.1fx)' % (placed / real)
        elif placed < real * 0.6:
            verdict = 'too small'
        print('%-22s %-22s %7.2f %8.2f %10.2f   %s'
              % (name, tag + ' (' + str(n) + ' v)', hgt, sc, placed, verdict))
