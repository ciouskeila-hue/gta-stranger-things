"""GLB inspector: bbox, tris, materials, UV, textures, node transforms.

Usage: python -I inspect_glb.py <file.glb> [...]
Pure stdlib; numpy not required but used if available for speed.
"""
import json
import struct
import sys
import os

COMP = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2), 5123: ('H', 2),
        5125: ('I', 4), 5126: ('f', 4)}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT2': 4,
         'MAT3': 9, 'MAT4': 16}


def load_glb(path):
    with open(path, 'rb') as f:
        data = f.read()
    magic, version, length = struct.unpack_from('<III', data, 0)
    assert magic == 0x46546C67, 'not a GLB'
    off = 12
    js = None
    bin_chunk = None
    while off < length:
        clen, ctype = struct.unpack_from('<II', data, off)
        payload = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A:
            js = json.loads(payload.decode('utf-8'))
        elif ctype == 0x004E4942:
            bin_chunk = payload
        off += 8 + clen + ((4 - clen % 4) % 4 if clen % 4 else 0)
    return js, bin_chunk, len(data)


def read_accessor(g, binc, idx):
    acc = g['accessors'][idx]
    n = acc['count']
    ncomp = NCOMP[acc['type']]
    fmt, size = COMP[acc['componentType']]
    out = []
    if 'bufferView' not in acc:
        return [[0.0] * ncomp for _ in range(n)]
    bv = g['bufferViews'][acc['bufferView']]
    base = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    stride = bv.get('byteStride') or (size * ncomp)
    for i in range(n):
        o = base + i * stride
        vals = struct.unpack_from('<' + fmt * ncomp, binc, o)
        out.append(list(vals))
    return out


def node_matrix(node):
    import math
    if 'matrix' in node:
        m = node['matrix']  # column-major
        return [[m[0], m[4], m[8], m[12]],
                [m[1], m[5], m[9], m[13]],
                [m[2], m[6], m[10], m[14]],
                [m[3], m[7], m[11], m[15]]]
    t = node.get('translation', [0, 0, 0])
    r = node.get('rotation', [0, 0, 0, 1])
    s = node.get('scale', [1, 1, 1])
    x, y, z, w = r
    R = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
         [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
         [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
    M = [[R[i][j] * s[j] for j in range(3)] + [t[i]] for i in range(3)]
    M.append([0, 0, 0, 1])
    return M


def mul(A, B):
    return [[sum(A[i][k] * B[k][j] for k in range(4)) for j in range(4)]
            for i in range(4)]


def xform(M, p):
    return [sum(M[i][j] * p[j] for j in range(3)) + M[i][3] for i in range(3)]


def inspect(path):
    g, binc, rawlen = load_glb(path)
    name = os.path.basename(path)
    scenes = g.get('scenes', [])
    nodes = g.get('nodes', [])
    meshes = g.get('meshes', [])
    mats = g.get('materials', [])
    images = g.get('images', [])
    textures = g.get('textures', [])
    accessors = g.get('accessors', [])

    lo = [1e30] * 3
    hi = [-1e30] * 3
    tris = 0
    prims = 0
    has_uv = []
    has_normal = []
    uv_sets = set()
    mat_used = set()
    mesh_names = []
    inst_mesh = []

    def walk(ni, parent):
        nonlocal tris, prims
        node = nodes[ni]
        M = mul(parent, node_matrix(node))
        if 'mesh' in node:
            mi = node['mesh']
            mesh_names.append(meshes[mi].get('name', f'mesh{mi}'))
            inst_mesh.append(mi)
            for prim in meshes[mi].get('primitives', []):
                prims += 1
                attrs = prim.get('attributes', {})
                has_uv.append('TEXCOORD_0' in attrs)
                has_normal.append('NORMAL' in attrs)
                for k in attrs:
                    if k.startswith('TEXCOORD_'):
                        uv_sets.add(k)
                if 'material' in prim:
                    mat_used.add(prim['material'])
                if 'indices' in prim:
                    cnt = accessors[prim['indices']]['count']
                else:
                    cnt = accessors[attrs['POSITION']]['count']
                tris += cnt // 3
                pos = read_accessor(g, binc, attrs['POSITION'])
                for p in pos:
                    w = xform(M, p)
                    for i in range(3):
                        if w[i] < lo[i]:
                            lo[i] = w[i]
                        if w[i] > hi[i]:
                            hi[i] = w[i]

    for sc in scenes:
        for ni in sc.get('nodes', []):
            walk(ni, [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]])
    if not scenes:
        top = set(range(len(nodes)))
        for n in nodes:
            for c in n.get('children', []):
                top.discard(c)
        for ni in sorted(top):
            walk(ni, [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]])

    size = [hi[i] - lo[i] for i in range(3)] if tris else [0, 0, 0]
    ctr = [(hi[i] + lo[i]) / 2 for i in range(3)] if tris else [0, 0, 0]

    tex_info = []
    for i, im in enumerate(images):
        if 'bufferView' in im:
            src = 'embedded(bv%d,%dB)' % (im['bufferView'],
                                          g['bufferViews'][im['bufferView']]['byteLength'])
        elif 'uri' in im:
            src = 'uri:' + im['uri'][:60]
        else:
            src = '?'
        tex_info.append('%s[%s]' % (im.get('name', 'img%d' % i), src))

    mat_info = []
    for i, m in enumerate(mats):
        pbr = m.get('pbrMetallicRoughness', {})
        keys = []
        if 'baseColorTexture' in pbr:
            keys.append('baseTex#%d' % pbr['baseColorTexture']['index'])
        if 'baseColorFactor' in pbr:
            keys.append('color' + str([round(x, 3) for x in pbr['baseColorFactor']]))
        if 'metallicRoughnessTexture' in pbr:
            keys.append('mrTex')
        if 'normalTexture' in m:
            keys.append('normTex')
        if 'alphaMode' in m:
            keys.append('alpha=' + m['alphaMode'])
        mat_info.append('%s{%s}' % (m.get('name', 'mat%d' % i), ','.join(keys) or 'plain'))

    print('=' * 78)
    print('FILE      :', name)
    print('bytes     : %d  (json+bin)' % rawlen)
    print('nodes/mesh: %d / %d   prims: %d   meshes: %s' %
          (len(nodes), len(meshes), prims, ','.join(sorted(set(mesh_names)))[:200]))
    print('triangles :', tris)
    print('materials : %d  used:%d  %s' % (len(mats), len(mat_used),
                                           '; '.join(mat_info)[:400]))
    print('images    : %d  %s' % (len(images), '; '.join(tex_info)[:300]))
    print('UV        : prims with TEXCOORD_0 = %d/%d  sets=%s' %
          (sum(1 for x in has_uv if x), len(has_uv), sorted(uv_sets)))
    print('NORMAL    : %d/%d' % (sum(1 for x in has_normal if x), len(has_normal)))
    print('bbox min  : (%.3f, %.3f, %.3f)' % tuple(lo))
    print('bbox max  : (%.3f, %.3f, %.3f)' % tuple(hi))
    print('size XYZ  : (%.3f, %.3f, %.3f)  [X,Y,Z = glu axes]' % tuple(size))
    print('center XY : (%.3f, %.3f)   minz=%.4f  maxz=%.4f' % (ctr[0], ctr[1], lo[2], hi[2]))
    print('glTF extras:', json.dumps(g.get('asset', {})))
    return dict(name=name, lo=lo, hi=hi, size=size, tris=tris, mats=len(mats),
                nimg=len(images), uv=(sum(1 for x in has_uv if x) == len(has_uv) and len(has_uv) > 0))


if __name__ == '__main__':
    for p in sys.argv[1:]:
        try:
            inspect(p)
        except Exception as e:
            import traceback
            print('FAILED', p, e)
            traceback.print_exc()
