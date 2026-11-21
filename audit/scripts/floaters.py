"""Find geometry that floats in mid-air: connected components whose lowest
vertex is well above 0 and which are not resting on anything.

Usage: python -I floaters.py <glb> [...]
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


def main(path):
    g, bc = load(path)
    name = os.path.basename(path)
    mats = g.get('materials', [])
    print('=' * 76)
    print('MODEL:', name)
    total_floaters = 0
    for mi, mesh in enumerate(g.get('meshes', [])):
        for prim in mesh.get('primitives', []):
            at = prim['attributes']
            mat = prim.get('material', -1)
            mname = mats[mat].get('name', '?') if mat >= 0 else '(none)'
            P = acc(g, bc, at['POSITION'])
            if 'indices' in prim:
                I = [x[0] for x in acc(g, bc, prim['indices'])]
            else:
                I = list(range(len(P)))
            # union-find over shared vertices
            par = list(range(len(P)))

            def find(a):
                while par[a] != a:
                    par[a] = par[par[a]]
                    a = par[a]
                return a

            def uni(a, b):
                ra, rb = find(a), find(b)
                if ra != rb:
                    par[rb] = ra

            for t in range(0, len(I) - 2, 3):
                a, b, c = I[t], I[t + 1], I[t + 2]
                uni(a, b)
                uni(b, c)
            comps = {}
            for v in range(len(P)):
                r = find(v)
                if r not in comps:
                    comps[r] = [0, 1e9, -1e9, 1e9, -1e9, 1e9, -1e9]
                cc = comps[r]
                cc[0] += 1
                cc[1] = min(cc[1], P[v][0]); cc[2] = max(cc[2], P[v][0])
                cc[3] = min(cc[3], P[v][1]); cc[4] = max(cc[4], P[v][1])
                cc[5] = min(cc[5], P[v][2]); cc[6] = max(cc[6], P[v][2])
            if len(comps) < 2:
                continue
            # A component is supported if ANY other component overlaps it in plan
            # and starts at or below its own bottom -- that covers a wall-mounted
            # shutter (the wall runs past it) as well as a box resting on another
            # box. Only geometry with genuinely nothing underneath is reported.
            items = list(comps.values())
            for cc in sorted(items, key=lambda c: c[0], reverse=True):
                nv, x0, x1, y0, y1, z0, z1 = cc
                if y0 <= 0.35:
                    continue
                eps = 0.03
                supported = False
                for q in items:
                    if q is cc:
                        continue
                    plan = (q[1] <= x1 + eps and q[2] >= x0 - eps
                            and q[5] <= z1 + eps and q[6] >= z0 - eps)
                    if plan and q[3] <= y0 + eps:
                        supported = True
                        break
                if not supported:
                    total_floaters += 1
                    print('  FLOATING %-22s %5d verts  y %.2f..%.2f  x %.2f..%.2f  z %.2f..%.2f'
                          % (mname, nv, y0, y1, x0, x1, z0, z1))
    print('  components floating with nothing underneath: %d' % total_floaters)


for p in sys.argv[1:]:
    try:
        main(p)
    except Exception as e:
        import traceback
        traceback.print_exc()