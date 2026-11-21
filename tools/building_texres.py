"""Measure what the building GLBs actually carry: texture resolution per model.

This decides the close-up question. A facade sampled from a 256 px tile stretched
over 18 m is 7 cm/texel no matter what the renderer does, and that is the number
the "is it AAA" answer has to be based on.

Usage: python -I tools/building_texres.py
"""
import json
import os
import struct

ROOT = 'C:/Users/pc/gta-web/godot/assets/buildings'


def png_size(path):
    with open(path, 'rb') as f:
        head = f.read(33)
    if head[:8] != b'\x89PNG\r\n\x1a\n':
        return None
    w, h = struct.unpack('>II', head[16:24])
    return w, h


rows = []
for f in sorted(os.listdir(ROOT)):
    if not f.endswith('.glb'):
        continue
    with open(os.path.join(ROOT, f), 'rb') as fh:
        data = fh.read()
    # GLB: header 12 bytes, then chunks. Chunk 0 is JSON.
    jlen, jtype = struct.unpack('<II', data[12:20])
    gltf = json.loads(data[20:20 + jlen].decode('utf-8'))
    imgs = gltf.get('images', [])
    mats = gltf.get('materials', [])
    ext = 0
    for im in imgs:
        uri = im.get('uri')
        if uri:
            p = os.path.join(ROOT, uri)
            if os.path.exists(p):
                sz = png_size(p)
                if sz:
                    ext = max(ext, max(sz))
    # embedded images: report the bufferView byte length as a proxy is useless,
    # so note how many images are embedded instead.
    emb = sum(1 for im in imgs if 'bufferView' in im)
    rows.append((f, len(mats), len(imgs), emb, ext))

print('%-30s %5s %6s %7s %9s' % ('model', 'mats', 'images', 'embed', 'ext_px'))
for r in rows:
    print('%-30s %5d %6d %7d %9s' % (r[0], r[1], r[2], r[3], r[4] if r[4] else '-'))