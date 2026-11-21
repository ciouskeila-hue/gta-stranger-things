import json, struct, os, hashlib

d = r'C:\Users\pc\gta-web\godot\assets\buildings'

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

for fn in ['house01.glb', 'storefronts.glb']:
    j, b = load(os.path.join(d, fn))
    print('===', fn)
    print('  images:', len(j.get('images', [])), 'materials:',
          [m.get('name') for m in j.get('materials', [])])
    for i, im in enumerate(j.get('images', [])):
        bv = j['bufferViews'][im['bufferView']]
        off = bv.get('byteOffset', 0)
        ln = bv.get('byteLength')
        blob = b[off:off+ln]
        print('   img%d  %s  bytes=%d  md5=%s' % (i, im.get('mimeType'), ln,
              hashlib.md5(blob).hexdigest()[:16]))
    for m in j.get('materials', []):
        pbr = m.get('pbrMetallicRoughness', {})
        t = pbr.get('baseColorTexture')
        print('   mat %s  baseColorTexture index=%s' % (m.get('name'),
              t.get('index') if t else None))