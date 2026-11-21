import json, struct, os

def glb_json(path):
    with open(path, 'rb') as f:
        data = f.read()
    off = 12
    while off < len(data):
        clen, ctype = struct.unpack('<II', data[off:off+8])
        chunk = data[off+8:off+8+clen]
        if ctype == 0x4E4F534A:
            return json.loads(chunk.decode('utf-8'))
        off += 8 + clen + ((4 - clen % 4) % 4)
    raise ValueError('no json')

d = r'C:\Users\pc\gta-web\godot\assets\buildings'
rows = []
for fn in sorted(os.listdir(d)):
    if not fn.endswith('.glb'):
        continue
    j = glb_json(os.path.join(d, fn))
    lo = [1e9]*3; hi = [-1e9]*3
    for m in j.get('meshes', []):
        for p in m.get('primitives', []):
            ai = p.get('attributes', {}).get('POSITION')
            if ai is None: continue
            a = j['accessors'][ai]
            mn = a.get('min'); mx = a.get('max')
            if not mn or not mx: continue
            for i in range(3):
                lo[i] = min(lo[i], mn[i]); hi[i] = max(hi[i], mx[i])
    dims = [round(hi[i]-lo[i], 2) for i in range(3)]
    rows.append((fn[:-4], dims, [round(v,2) for v in lo]))
print('%-24s %-26s %s' % ('model', 'dims(x,y,z)', 'min'))
for n, dims, lo in rows:
    print('%-24s %-26s %s' % (n, dims, lo))