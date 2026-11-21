"""Deep GLB analysis: per-primitive material, UV coverage, texture resolve,
glass/door centroid (which side is the facade), and degenerate/flat UV checks.

Usage: python -I deep_glb.py <glb> [...]
"""
import json
import struct
import sys
import os
from collections import defaultdict

COMP = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2), 5123: ('H', 2),
        5125: ('I', 4), 5126: ('f', 4)}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def load_glb(path):
    data = open(path, 'rb').read()
    _, _, length = struct.unpack_from('<III', data, 0)
    off, js, bc = 12, None, None
    while off < length:
        clen, ctype = struct.unpack_from('<II', data, off)
        p = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A:
            js = json.loads(p.decode('utf-8'))
        elif ctype == 0x004E4942:
            bc = p
        off += 8 + clen + ((4 - clen % 4) % 4 if clen % 4 else 0)
    return js, bc


def acc(g, bc, i):
    a = g['accessors'][i]
    nc = NCOMP[a['type']]
    fmt, sz = COMP[a['componentType']]
    if 'bufferView' not in a:
        return [[0.0] * nc for _ in range(a['count'])]
    bv = g['bufferViews'][a['bufferView']]
    base = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    st = bv.get('byteStride') or (sz * nc)
    return [list(struct.unpack_from('<' + fmt * nc, bc, base + k * st))
            for k in range(a['count'])]


def main(path):
    g, bc = load_glb(path)
    name = os.path.basename(path)
    meshes = g.get('meshes', [])
    mats = g.get('materials', [])
    imgs = g.get('images', [])
    texs = g.get('textures', [])
    print('=' * 90)
    print('MODEL:', name, ' size: %.1f kB' % (os.path.getsize(path) / 1024))
    # image payload sanity: decode PNG/JPEG dims from embedded bytes
    for i, im in enumerate(imgs):
        dims = '?'
        if 'bufferView' in im:
            bv = g['bufferViews'][im['bufferView']]
            o = bv.get('byteOffset', 0)
            blob = bc[o:o + min(bv['byteLength'], 64)]
            if blob[:8] == b'\x89PNG\r\n\x1a\n':
                w, h = struct.unpack('>II', blob[16:24])
                dims = 'PNG %dx%d' % (w, h)
            elif blob[:2] == b'\xff\xd8':
                dims = 'JPEG (dims not parsed)'
        print('  image[%d] %-22s %-20s %d B' % (
            i, im.get('name', '?'), dims, g['bufferViews'][im['bufferView']]['byteLength']))
    # which materials actually reference a texture that resolves
    for mi, m in enumerate(mats):
        pbr = m.get('pbrMetallicRoughness', {})
        bt = pbr.get('baseColorTexture')
        state = 'no texture'
        if bt:
            ti = bt['index']
            if ti < len(texs):
                si = texs[ti].get('source')
                if si is not None and si < len(imgs):
                    state = 'tex -> image[%d] %s OK' % (si, imgs[si].get('name'))
                else:
                    state = 'tex -> MISSING SOURCE'
            else:
                state = 'BAD TEXTURE INDEX'
        print('  mat[%2d] %-24s %s' % (mi, m.get('name', '?'), state))
    # per-primitive geometry
    faces = defaultdict(lambda: {'tris': 0, 'zmin': 1e9, 'zmax': -1e9,
                                 'ymin': 1e9, 'ymax': -1e9,
                                 'xmin': 1e9, 'xmax': -1e9,
                                 'uv': False, 'uvconst': None})
    for mesh in meshes:
        for prim in mesh.get('primitives', []):
            at = prim.get('attributes', {})
            mi = prim.get('material', -1)
            mname = mats[mi].get('name', 'mat%d' % mi) if mi >= 0 else '(none)'
            key = '%s|mat%d' % (mname, mi)
            pos = acc(g, bc, at['POSITION'])
            f = faces[key]
            f['tris'] += (g['accessors'][prim['indices']]['count'] // 3
                          if 'indices' in prim else len(pos) // 3)
            if 'TEXCOORD_0' in at:
                f['uv'] = True
                uvs = acc(g, bc, at['TEXCOORD_0'])
                us = [u[0] for u in uvs]
                vs = [u[1] for u in uvs]
                rng = (max(us) - min(us), max(vs) - min(vs))
                f['uvconst'] = (round(rng[0], 3), round(rng[1], 3))
            for p in pos:
                f['xmin'] = min(f['xmin'], p[0]); f['xmax'] = max(f['xmax'], p[0])
                f['ymin'] = min(f['ymin'], p[1]); f['ymax'] = max(f['ymax'], p[1])
                f['zmin'] = min(f['zmin'], p[2]); f['zmax'] = max(f['zmax'], p[2])
    print('  %-26s %6s  %-14s %-13s %-13s %s' %
          ('material', 'tris', 'X range', 'Y range', 'Z range', 'UV span(u,v)'))
    total = 0
    glass_z = []
    for k in sorted(faces, key=lambda s: -faces[s]['tris']):
        f = faces[k]
        total += f['tris']
        print('  %-26s %6d  %5.2f..%5.2f  %5.2f..%5.2f  %5.2f..%5.2f  %s' % (
            k[:26], f['tris'], f['xmin'], f['xmax'], f['ymin'], f['ymax'],
            f['zmin'], f['zmax'], f['uvconst'] if f['uv'] else 'NO-UV'))
        if ('Glass' in k or 'Door' in k or 'Shop' in k) and f['ymax'] - f['ymin'] > 0.5:
            glass_z.append((k[:20], (f['zmin'] + f['zmax']) / 2, f['zmin'], f['zmax']))
    if glass_z:
        print('  facade hints (glass/door Z centre):')
        for gz in glass_z:
            side = '-' if gz[1] < 0 else '+'
            print('    %-22s z=%+.2f [%+.2f..%+.2f]  %sZ side' % (gz[0], gz[1], gz[2], gz[3], side))
    print('  TOTAL tris:', total)


for p in sys.argv[1:]:
    try:
        main(p)
    except Exception as e:
        import traceback
        print('FAIL', p, e)
        traceback.print_exc()
