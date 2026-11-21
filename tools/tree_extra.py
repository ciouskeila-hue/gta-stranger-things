"""Check the three unused tree assets the web build shipped.

fir_tree.glb and tree_broad.glb are 7 MB each and their foliage atlases are PNG
colortype 2 - RGB with no alpha - so their masks have nothing to cut and the
forest renders as bare sticks with black shards. The web build also carried
fir_medium, fir_sapling and shrub_bush, which Godot never got. If any of those
has a real alpha channel it is a straight upgrade with no keying involved.

Usage: python -I tools/tree_extra.py
"""
import json
import os
import struct

BASE = 'C:/Users/pc/gta-web/web/assets/trees'


def load_glb(path):
    with open(path, 'rb') as f:
        data = f.read()
    jlen, _ = struct.unpack('<II', data[12:20])
    gltf = json.loads(data[20:20 + jlen].decode('utf-8'))
    off = 20 + jlen
    blen, _ = struct.unpack('<II', data[off:off + 8])
    return gltf, data[off + 8:off + 8 + blen]


names = {0: 'gray', 2: 'RGB', 3: 'palette', 4: 'gray+alpha', 6: 'RGBA'}

for f in sorted(os.listdir(BASE)):
    if not f.endswith('.glb'):
        continue
    p = os.path.join(BASE, f)
    g, binc = load_glb(p)
    print('=== %s  %d bytes  mats=%d imgs=%d' % (f, os.path.getsize(p),
          len(g.get('materials', [])), len(g.get('images', []))))
    for i, m in enumerate(g.get('materials', [])):
        pbr = m.get('pbrMetallicRoughness', {})
        bct = pbr.get('baseColorTexture', {}).get('index')
        desc = 'no texture'
        if bct is not None:
            src = g['textures'][bct]['source']
            im = g['images'][src]
            if 'bufferView' in im:
                bv = g['bufferViews'][im['bufferView']]
                b = binc[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
                if b[:8] == b'\x89PNG\r\n\x1a\n':
                    w, h = struct.unpack('>II', b[16:24])
                    ct = b[25]
                    desc = 'PNG %dx%d %s' % (w, h, names.get(ct, 'ct%d' % ct))
                elif b[:2] == b'\xff\xd8':
                    desc = 'JPEG'
                else:
                    desc = '?'
        print('   [%d] %-26s %-6s %s' % (i, m.get('name', '?'),
              m.get('alphaMode', 'OPAQUE'), desc))
    print('   primitives: %d  tris: %s' % (
        sum(len(me['primitives']) for me in g.get('meshes', [])),
        sum(g['accessors'][pr['indices']]['count'] // 3
            for me in g.get('meshes', []) for pr in me['primitives']
            if 'indices' in pr)))