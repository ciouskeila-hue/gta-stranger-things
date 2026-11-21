"""Inspect the tree GLBs: materials, textures and their alpha situation.

The forest renders as bare sticks with black specks, which says the foliage
cards are being drawn but their texture is failing - either the wrong channel,
a missing alpha, or a scissor cut that removes almost everything. This prints
what is actually in the file.

Usage: python -I tools/tree_inspect.py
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
    # binary chunk
    off = 20 + jlen
    blen, _ = struct.unpack('<II', data[off:off + 8])
    binc = data[off + 8:off + 8 + blen]
    return gltf, binc


for f in sorted(os.listdir(ROOT)):
    if not f.endswith('.glb'):
        continue
    g, binc = load_glb(os.path.join(ROOT, f))
    print('=== %s  (%d bytes)' % (f, os.path.getsize(os.path.join(ROOT, f))))
    print('  materials:', len(g.get('materials', [])))
    for i, m in enumerate(g.get('materials', [])):
        pbr = m.get('pbrMetallicRoughness', {})
        print('   [%d] %-22s alphaMode=%s doubleSided=%s baseColor=%s tex=%s'
              % (i, m.get('name', '?'), m.get('alphaMode', 'OPAQUE'),
                 m.get('doubleSided'), pbr.get('baseColorFactor'),
                 'yes' if 'baseColorTexture' in pbr else 'no'))
    print('  images:', len(g.get('images', [])))
    for i, im in enumerate(g.get('images', [])):
        if 'bufferView' in im:
            bv = g['bufferViews'][im['bufferView']]
            b = binc[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
            kind = '?'
            size = '?'
            if b[:8] == b'\x89PNG\r\n\x1a\n':
                w, h = struct.unpack('>II', b[16:24])
                bitdepth, colortype = b[24], b[25]
                kind = 'PNG'
                size = '%dx%d bit=%d colortype=%d' % (w, h, bitdepth, colortype)
            elif b[:2] == b'\xff\xd8':
                kind = 'JPEG'
            print('   [%d] embedded %-8s %-8s %s'
                  % (i, kind, im.get('mimeType', ''), size))
        else:
            print('   [%d] uri=%s' % (i, im.get('uri')))
    print('  meshes:', len(g.get('meshes', [])),
          'primitives:', sum(len(m['primitives']) for m in g.get('meshes', [])))
