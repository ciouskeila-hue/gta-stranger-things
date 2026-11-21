import json, struct, os, sys

def load(path):
    with open(path, 'rb') as f:
        data = f.read()
    off = 12
    js = None; bin_ = None
    while off < len(data):
        clen, ctype = struct.unpack('<II', data[off:off+8])
        chunk = data[off+8:off+8+clen]
        if ctype == 0x4E4F534A:
            js = json.loads(chunk.decode('utf-8'))
        elif ctype == 0x004E4942:
            bin_ = chunk
        off += 8 + clen + ((4 - clen % 4) % 4)
    return js, bin_

def prim_aabb(j, b, prim):
    ai = prim.get('attributes', {}).get('POSITION')
    if ai is None:
        return None
    a = j['accessors'][ai]
    if 'min' in a and 'max' in a:
        return a['min'], a['max']
    bv = j['bufferViews'][a['bufferView']]
    start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    n = a['count']
    comps = {'VEC3': 3, 'VEC2': 2}[a['type']]
    import array
    arr = array.array('f')
    arr.frombytes(b[start:start + n*comps*4])
    lo = [min(arr[i::comps]) for i in range(comps)]
    hi = [max(arr[i::comps]) for i in range(comps)]
    return lo, hi

d = r'C:\Users\pc\gta-web\godot\assets\buildings'
names = sys.argv[1:]
for name in names:
    p = os.path.join(d, name + '.glb')
    j, b = load(p)
    mats = j.get('materials', [])
    rows = []
    for m in j['meshes']:
        for prim in m.get('primitives', []):
            mi = prim.get('material')
            mn = mats[mi].get('name', '?') if mi is not None else '(none)'
            ab = prim_aabb(j, b, prim)
            if not ab:
                continue
            lo, hi = ab
            rows.append((mn, lo, hi))
    print('===', name)
    # aggregate per material
    agg = {}
    for mn, lo, hi in rows:
        if mn not in agg:
            agg[mn] = [list(lo), list(hi)]
        else:
            for i in range(3):
                agg[mn][0][i] = min(agg[mn][0][i], lo[i])
                agg[mn][1][i] = max(agg[mn][1][i], hi[i])
    for mn in sorted(agg):
        lo, hi = agg[mn]
        print('  %-20s x[%6.2f,%6.2f] y[%6.2f,%6.2f] z[%6.2f,%6.2f]'
              % (mn, lo[0], hi[0], lo[1], hi[1], lo[2], hi[2]))