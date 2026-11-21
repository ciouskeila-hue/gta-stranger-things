import json, struct, os, sys

def glb_json(path):
    with open(path, 'rb') as f:
        data = f.read()
    magic, ver, length = struct.unpack('<III', data[:12])
    off = 12
    while off < len(data):
        clen, ctype = struct.unpack('<II', data[off:off+8])
        chunk = data[off+8:off+8+clen]
        if ctype == 0x4E4F534A:
            return json.loads(chunk.decode('utf-8'))
        off += 8 + clen + ((4 - clen % 4) % 4)
    raise ValueError('no json')

d = r'C:\Users\pc\gta-web\godot\assets\buildings'
mats = {}
for fn in sorted(os.listdir(d)):
    if not fn.endswith('.glb'):
        continue
    j = glb_json(os.path.join(d, fn))
    for m in j.get('materials', []):
        name = m.get('name', '?')
        pbr = m.get('pbrMetallicRoughness', {})
        bc = pbr.get('baseColorFactor')
        cm = (m.get('extensions') or {}).get('KHR_materials_clearcoat')
        alpha = m.get('alphaMode', 'OPAQUE')
        metal = pbr.get('metallicFactor')
        rough = pbr.get('roughnessFactor')
        entry = (tuple(round(v, 2) for v in bc) if bc else None, alpha, metal, rough,
                 bool(pbr.get('baseColorTexture')))
        mats.setdefault(name, []).append((fn[:-4], entry))

for name in sorted(mats):
    print('%-24s' % name)
    for model, e in mats[name]:
        print('     %-26s base=%s alpha=%s metal=%s rough=%s tex=%s'
              % (model, e[0], e[1], e[2], e[3], e[4]))