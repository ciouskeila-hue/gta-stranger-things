"""Extract the embedded foliage textures so they can be looked at.

The tree materials are alphaMode=MASK but their baseColor texture is PNG
colortype 2 (RGB, no alpha channel). If that image's background is solid black
then the cards are being drawn opaque with a black picture, which is exactly
what the forest looks like: bare sticks with black flecks.

Usage: python -I tools/tree_dump.py <outdir>
"""
import json
import os
import struct
import sys

ROOT = 'C:/Users/pc/gta-web/godot/assets/trees'
out = sys.argv[1]
os.makedirs(out, exist_ok=True)


def load_glb(path):
    with open(path, 'rb') as f:
        data = f.read()
    jlen, _ = struct.unpack('<II', data[12:20])
    gltf = json.loads(data[20:20 + jlen].decode('utf-8'))
    off = 20 + jlen
    blen, _ = struct.unpack('<II', data[off:off + 8])
    return gltf, data[off + 8:off + 8 + blen]


for f in ('fir_tree.glb', 'tree_broad.glb'):
    g, binc = load_glb(os.path.join(ROOT, f))
    stem = f[:-4]
    for i, im in enumerate(g.get('images', [])):
        if 'bufferView' not in im:
            continue
        if im.get('mimeType') != 'image/png':
            continue
        bv = g['bufferViews'][im['bufferView']]
        b = binc[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
        p = os.path.join(out, '%s_img%d.png' % (stem, i))
        with open(p, 'wb') as fh:
            fh.write(b)
        print('wrote', p, len(b), 'bytes')