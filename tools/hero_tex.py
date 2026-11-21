"""Is the hero's albedo texture actually black, or is the render wrong?

The four hero GLBs all report a white albedo colour with a JPEG texture and no
metallic, so the black silhouette in every frame has to come from the texture
itself (or the UVs sampling one dark corner of it). This measures the texture:
overall luminance, and the luminance of the region the mesh's UVs actually use.

Usage: python -I tools/hero_tex.py <texture.jpg> [glb]
"""
import json
import os
import struct
import sys

import numpy as np
from PIL import Image

tex = sys.argv[1]
im = Image.open(tex).convert('RGB')
a = np.asarray(im).astype(np.float32) / 255.0
lum = 0.2126 * a[:, :, 0] + 0.7152 * a[:, :, 1] + 0.0722 * a[:, :, 2]
print('%s  %dx%d' % (os.path.basename(tex), im.width, im.height))
print('  whole texture  lum p05 %.2f  p50 %.2f  p95 %.2f  mean %.2f'
      % (np.percentile(lum, 5), np.percentile(lum, 50), np.percentile(lum, 95), lum.mean()))
print('  pixels under 0.15: %.1f%%' % (100.0 * (lum < 0.15).mean()))

if len(sys.argv) > 2:
    glb = sys.argv[2]
    data = open(glb, 'rb').read()
    # GLB: 12-byte header, then chunks.
    off = 12
    js = None
    bins = None
    while off < len(data):
        clen, ctype = struct.unpack_from('<II', data, off)
        chunk = data[off + 8:off + 8 + clen]
        if ctype == 0x4E4F534A:
            js = json.loads(chunk.decode('utf-8'))
        elif ctype == 0x004E4942:
            bins = chunk
        off += 8 + clen + ((4 - clen % 4) % 4)
    mesh = js['meshes'][0]
    prim = mesh['primitives'][0]
    uvs = set()
    for prim in mesh['primitives']:
        for k in prim['attributes']:
            if k.startswith('TEXCOORD'):
                uvs.add(k)
    print('  GLB %s: %d primitives, UV sets %s'
          % (os.path.basename(glb), len(mesh['primitives']), sorted(uvs)))
    # Sample the UV range actually used by primitive 0's TEXCOORD_0.
    prim = mesh['primitives'][0]
    if 'TEXCOORD_0' in prim['attributes']:
        acc = js['accessors'][prim['attributes']['TEXCOORD_0']]
        bv = js['bufferViews'][acc['bufferView']]
        start = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
        n = acc['count']
        vals = np.frombuffer(bins, dtype='<f4', count=n * 2, offset=start).reshape(n, 2)
        print('  UV0 range  u %.3f..%.3f  v %.3f..%.3f'
              % (vals[:, 0].min(), vals[:, 0].max(), vals[:, 1].min(), vals[:, 1].max()))
        u0, u1 = vals[:, 0].min(), vals[:, 0].max()
        v0, v1 = vals[:, 1].min(), vals[:, 1].max()
        x0, x1 = int(u0 * im.width), int(np.ceil(u1 * im.width))
        y0, y1 = int(v0 * im.height), int(np.ceil(v1 * im.height))
        x0, y0 = max(0, x0), max(0, y0)
        x1, y1 = min(im.width, x1), min(im.height, y1)
        if x1 > x0 and y1 > y0:
            sub = lum[y0:y1, x0:x1]
            print('  UV-covered rect px (%d,%d)-(%d,%d)  lum p05 %.2f  p50 %.2f  p95 %.2f  mean %.2f'
                  % (x0, y0, x1, y1, np.percentile(sub, 5), np.percentile(sub, 50),
                     np.percentile(sub, 95), sub.mean()))
            print('  UV-covered pixels under 0.15: %.1f%%' % (100.0 * (sub < 0.15).mean()))