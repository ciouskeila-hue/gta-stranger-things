import json, struct, sys, os, hashlib

def glb_json(path):
    with open(path, 'rb') as f:
        data = f.read()
    magic, ver, length = struct.unpack('<III', data[:12])
    if magic != 0x46546C67:
        raise ValueError('not glb')
    off = 12
    while off < len(data):
        clen, ctype = struct.unpack('<II', data[off:off+8])
        chunk = data[off+8:off+8+clen]
        if ctype == 0x4E4F534A:  # JSON
            return json.loads(chunk.decode('utf-8'))
        off += 8 + clen + ((4 - clen % 4) % 4)
    raise ValueError('no json chunk')

def digest(path):
    j = glb_json(path)
    meshes = j.get('meshes', [])
    prims = sum(len(m.get('primitives', [])) for m in meshes)
    nodes = len(j.get('nodes', []))
    mats = j.get('materials', [])
    imgs = len(j.get('images', []))
    # vertex count from accessors referenced by POSITION
    vc = 0
    for m in meshes:
        for p in m.get('primitives', []):
            ai = p.get('attributes', {}).get('POSITION')
            if ai is not None:
                vc += j['accessors'][ai].get('count', 0)
    # geometry fingerprint: sort POSITION accessor min/max
    fps = []
    for m in meshes:
        for p in m.get('primitives', []):
            ai = p.get('attributes', {}).get('POSITION')
            if ai is not None:
                a = j['accessors'][ai]
                fps.append((tuple(round(v, 4) for v in a.get('min', [])),
                            tuple(round(v, 4) for v in a.get('max', [])),
                            a.get('count', 0)))
    fps.sort(key=lambda t: (t[2], t[0]))
    h = hashlib.md5(json.dumps(fps, sort_keys=True).encode()).hexdigest()[:12]
    matnames = [m.get('name', '') for m in mats]
    return dict(nodes=nodes, meshes=len(meshes), prims=prims, verts=vc,
                images=imgs, mats=len(mats), geo=h, matnames=matnames)

d = r'C:\Users\pc\gta-web\godot\assets\buildings'
for name in sys.argv[1:]:
    p = os.path.join(d, name + '.glb')
    if not os.path.exists(p):
        print(name, 'MISSING'); continue
    try:
        info = digest(p)
    except Exception as e:
        print(name, 'ERR', e); continue
    print('%-24s nodes=%-4d meshes=%-3d prims=%-4d verts=%-7d imgs=%-2d mats=%-3d geo=%s'
          % (name, info['nodes'], info['meshes'], info['prims'], info['verts'],
             info['images'], info['mats'], info['geo']))
    print('    mats:', info['matnames'][:14])