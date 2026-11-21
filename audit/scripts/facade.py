"""For each model, determine which face the storefront/front door is on, from
the interior backdrop the storefront looks into, and dump glass material params.

Usage: python -I facade.py <glb> [...]
"""
import json
import struct
import sys
import os

COMP = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2), 5123: ('H', 2),
        5125: ('I', 4), 5126: ('f', 4)}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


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


for path in sys.argv[1:]:
    g, bc = load(path)
    name = os.path.basename(path)
    mats = g.get('materials', [])
    print('=' * 84)
    print('MODEL:', name)

    # per-material centroid in glTF space (Y up, Z = depth)
    def mat_centroid(want):
        pts = []
        for mesh in g.get('meshes', []):
            for prim in mesh.get('primitives', []):
                mi = prim.get('material', -1)
                if mi < 0:
                    continue
                nm = mats[mi].get('name', '')
                if want.lower() not in nm.lower():
                    continue
                pts += acc(g, bc, prim['attributes']['POSITION'])
        if not pts:
            return None
        n = len(pts)
        return (sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n,
                sum(p[2] for p in pts) / n, n)

    for tag in ('Backdrop', 'Door', 'Storefront', 'Glass'):
        c = mat_centroid(tag)
        if c:
            print('  %-12s centroid x=%+.2f y=%+.2f z=%+.2f  (%d verts)' % (tag, *c))

    # derived: facade is opposite the interior backdrop
    bd = mat_centroid('Backdrop')
    if bd:
        side = '+Z' if bd[2] < 0 else '-Z'
        print('  => BACKDROP at z=%+.2f, so the storefront faces %s' % (bd[2], side))

    print('  glass / window materials:')
    for m in mats:
        nm = m.get('name', '')
        if 'Glass' not in nm and 'Window' not in nm:
            continue
        pbr = m.get('pbrMetallicRoughness', {})
        c = pbr.get('baseColorFactor', [1, 1, 1, 1])
        print('    %-20s baseColor=%s metallic=%s roughness=%s alpha=%s tex=%s' % (
            nm, [round(x, 3) for x in c],
            pbr.get('metallicFactor', 1.0), pbr.get('roughnessFactor', 1.0),
            m.get('alphaMode', 'OPAQUE'),
            'yes' if 'baseColorTexture' in pbr else 'NO'))