"""Which texture does each fir material sample, by image index and size?

The forest renders as bare trunks with black shards stuck to them. The shards
have hard straight edges, so they are card geometry drawn with a texture that
has no alpha - most likely `fir_tree_01_dead_branches`, which the glTF declares
OPAQUE. This names the exact image every material uses so the bad one can be
identified rather than guessed at.

Usage: python -I tools/fir_mats.py
"""
import json
import os
import struct

ROOT = 'C:/Users/pc/gta-web/godot/assets/trees'
F = os.path.join(ROOT, 'fir_tree.glb')

with open(F, 'rb') as fh:
    data = fh.read()
jlen, _ = struct.unpack('<II', data[12:20])
g = json.loads(data[20:20 + jlen].decode('utf-8'))
off = 20 + jlen
blen, _ = struct.unpack('<II', data[off:off + 8])
binc = data[off + 8:off + 8 + blen]

for i, m in enumerate(g['materials']):
    pbr = m.get('pbrMetallicRoughness', {})
    bct = pbr.get('baseColorTexture', {}).get('index')
    line = '[%d] %-26s %-6s' % (i, m.get('name', '?'), m.get('alphaMode', 'OPAQUE'))
    if bct is not None:
        src = g['textures'][bct]['source']
        im = g['images'][src]
        bv = g['bufferViews'][im['bufferView']]
        b = binc[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
        kind = 'PNG' if b[:8] == b'\x89PNG\r\n\x1a\n' else (
            'JPEG' if b[:2] == b'\xff\xd8' else '?')
        extra = ''
        if kind == 'PNG':
            w, h = struct.unpack('>II', b[16:24])
            extra = ' %dx%d ct=%d' % (w, h, b[25])
        line += ' -> image[%d] %s %d bytes%s' % (src, kind, len(b), extra)
    print(line)

# Which primitives use which material, and how many triangles each carries.
print('\nprimitives:')
for mi, me in enumerate(g['meshes']):
    for pi, pr in enumerate(me['primitives']):
        mat = pr.get('material')
        name = g['materials'][mat]['name'] if mat is not None else '?'
        acc = g['accessors'][pr['indices']] if 'indices' in pr else None
        tris = acc['count'] // 3 if acc else '?'
        print('  mesh %d prim %d  material[%s] %-26s tris=%s'
              % (mi, pi, mat, name, tris))