"""Resolve which embedded image each tree material actually samples.

The leaf materials are alphaMode=MASK but the only PNG in the file is
colortype=2 (RGB, no alpha channel) - so where is the mask? Either the mask
material points at a JPEG (which Godot loads as opaque), or the foliage texture
is genuinely RGB and the cutout is supposed to come from somewhere else. Both
cases render as solid billboards or as near-invisible specks, and which one it
is decides the fix.

Usage: python -I tools/tree_textures.py
"""
import json
import os
import struct

ROOT = 'C:/Users/pc/gta-web/godot/assets/trees'


def load_glb(path):
    with open(path, 'rb') as f:
        data = f.read()
    jlen, _ = struct.unpack('<II', data[12:20])
    gltf = json.loads(data[20:20 + jlen].decode('utf-8'))
    off = 20 + jlen
    blen, _ = struct.unpack('<II', data[off:off + 8])
    return gltf, data[off + 8:off + 8 + blen]


for f in sorted(os.listdir(ROOT)):
    if not f.endswith('.glb'):
        continue
    g, binc = load_glb(os.path.join(ROOT, f))
    print('===', f)
    print('  samplers:', len(g.get('samplers', [])))
    print('  textures:', len(g.get('textures', [])))
    for i, t in enumerate(g.get('textures', [])):
        src = t.get('source')
        print('    tex[%d] -> image[%s]' % (i, src))
    print('  materials:')
    for i, m in enumerate(g.get('materials', [])):
        pbr = m.get('pbrMetallicRoughness', {})
        bct = pbr.get('baseColorTexture', {}).get('index')
        info = []
        if bct is not None:
            im = g['images'][g['textures'][bct]['source']]
            if 'bufferView' in im:
                bv = g['bufferViews'][im['bufferView']]
                b = binc[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
                if b[:8] == b'\x89PNG\r\n\x1a\n':
                    w, h = struct.unpack('>II', b[16:24])
                    ct = b[25]
                    names = {0: 'gray', 2: 'RGB', 3: 'palette', 4: 'gray+alpha',
                             6: 'RGBA'}
                    info.append('PNG %dx%d %s(ct=%d)' % (w, h, names.get(ct, '?'), ct))
                elif b[:2] == b'\xff\xd8':
                    info.append('JPEG')
                else:
                    info.append('unknown')
            else:
                info.append('uri')
        print('    [%d] %-24s alphaMode=%-6s baseColor=%s' % (
            i, m.get('name', '?'), m.get('alphaMode', 'OPAQUE'),
            '; '.join(info) if info else 'none'))