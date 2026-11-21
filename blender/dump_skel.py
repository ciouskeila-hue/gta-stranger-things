"""Dump the raw glTF skeleton of one or more GLBs, in world space, exactly as
stored: node translation/rotation/scale accumulated down the hierarchy, with the
Y-up convention made explicit (glTF Y == Blender Z == up).

Also prints, per file, the skin's inverse bind matrices vs inverse(world(joint))
so a mismatch between the skeleton and the bind pose is visible directly.

    blender --background --python dump_skel.py -- <glb> [<glb> ...]
"""

import json
import struct
import sys

UP = {0: "X", 1: "Y(up)", 2: "Z"}


def read_glb(path):
    data = open(path, "rb").read()
    _, _, length = struct.unpack_from("<III", data, 0)
    off = 12
    js = None
    bin_ = None
    while off < length:
        clen, ctype = struct.unpack_from("<II", data, off)
        blob = data[off + 8:off + 8 + clen]
        if ctype == 0x4E4F534A:
            js = json.loads(blob.decode("utf-8"))
        elif ctype == 0x004E4942:
            bin_ = blob
        off += 8 + clen
    return js, bin_


# --- tiny 4x4 (row-major python lists) without numpy ----------------------
def mat_mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)]
            for i in range(4)]


def mat_id():
    return [[1.0 if i == j else 0.0 for j in range(4)] for i in range(4)]


def quat_to_mat3(x, y, z, w):
    return [
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ]


def local(n):
    if "matrix" in n:
        m = n["matrix"]          # column-major
        return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    t = n.get("translation", [0.0, 0.0, 0.0])
    r = n.get("rotation", [0.0, 0.0, 0.0, 1.0])
    s = n.get("scale", [1.0, 1.0, 1.0])
    R = quat_to_mat3(*r)
    m = mat_id()
    for i in range(3):
        for j in range(3):
            m[i][j] = R[i][j] * s[j]
        m[i][3] = t[i]
    return m


def dump(path):
    g, b = read_glb(path)
    nodes = g["nodes"]
    par = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            par[c] = i

    def world(i):
        chain = []
        j = i
        while j is not None:
            chain.append(j)
            j = par.get(j)
        m = mat_id()
        for j in reversed(chain):
            m = mat_mul(m, local(nodes[j]))
        return m

    by_name = {}
    for i, n in enumerate(nodes):
        by_name.setdefault(n.get("name", "?node%d" % i), i)

    print("=" * 84)
    print(path.split("\\")[-1])
    print("  scenes=%s  skins=%d  animations=%d  materials=%d"
          % (g.get("scene"), len(g.get("skins", [])),
             len(g.get("animations", [])), len(g.get("materials", []))))

    # root nodes, to expose a global Y-up conversion on the armature node
    sc = g.get("scenes", [{}])[0]
    for ri in sc.get("nodes", []):
        rn = nodes[ri]
        print("  ROOT node '%s' T=%s R=%s S=%s"
              % (rn.get("name", "?"),
                 [round(v, 4) for v in rn.get("translation", [0, 0, 0])],
                 [round(v, 4) for v in rn.get("rotation", [0, 0, 0, 1])],
                 [round(v, 4) for v in rn.get("scale", [1, 1, 1])]))

    if not g.get("skins"):
        return
    sk = g["skins"][0]
    print("  skin joints=%d  skeleton node=%s"
          % (len(sk["joints"]), sk.get("skeleton")))

    print("  %-14s %-24s %s" % ("joint", "world translation (glTF Y=up)",
                                "|rot| of 3x3 (scale detect)"))
    for k, ji in enumerate(sk["joints"]):
        nm = nodes[ji].get("name", "?")
        w = world(ji)
        # column norms expose non-uniform scale
        cols = [sum(w[i][j] * w[i][j] for i in range(3)) ** 0.5
                for j in range(3)]
        print("  %-14s %8.4f %8.4f %8.4f      %.4f %.4f %.4f"
              % (nm, w[0][3], w[1][3], w[2][3], cols[0], cols[1], cols[2]))

    # bind vs world
    acc = g["accessors"][sk["inverseBindMatrices"]]
    bv = g["bufferViews"][acc["bufferView"]]
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    import array
    fl = array.array("f")
    fl.frombytes(b[off:off + acc["count"] * 64])
    worst = []
    for k, ji in enumerate(sk["joints"]):
        vals = fl[k * 16:(k + 1) * 16]
        ibm = [[vals[c * 4 + r] for c in range(4)] for r in range(4)]
        w = world(ji)
        # invert w (affine)
        try:
            import copy
            inv = inv_affine(w)
        except Exception:
            continue
        err = max(abs(inv[i][j] - ibm[i][j]) for i in range(4) for j in range(4))
        worst.append((err, nodes[ji].get("name", "?")))
    worst.sort(reverse=True)
    print("  max |inverse(world) - IBM| over joints: %s"
          % ", ".join("%s=%.5f" % (n, e) for e, n in worst[:4]))


def inv_affine(m):
    # 3x3 inverse of upper-left, then -R^-1 t
    a = [[m[i][j] for j in range(3)] for i in range(3)]
    det = (a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1])
           - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0])
           + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]))
    if abs(det) < 1e-12:
        raise ValueError("singular")
    inv = [[0.0] * 4 for _ in range(4)]
    inv[0][0] = (a[1][1] * a[2][2] - a[1][2] * a[2][1]) / det
    inv[0][1] = (a[0][2] * a[2][1] - a[0][1] * a[2][2]) / det
    inv[0][2] = (a[0][1] * a[1][2] - a[0][2] * a[1][1]) / det
    inv[1][0] = (a[1][2] * a[2][0] - a[1][0] * a[2][2]) / det
    inv[1][1] = (a[0][0] * a[2][2] - a[0][2] * a[2][0]) / det
    inv[1][2] = (a[0][2] * a[1][0] - a[0][0] * a[1][2]) / det
    inv[2][0] = (a[1][0] * a[2][1] - a[1][1] * a[2][0]) / det
    inv[2][1] = (a[0][1] * a[2][0] - a[0][0] * a[2][1]) / det
    inv[2][2] = (a[0][0] * a[1][1] - a[0][1] * a[1][0]) / det
    for i in range(3):
        inv[i][3] = -(inv[i][0] * m[0][3] + inv[i][1] * m[1][3]
                      + inv[i][2] * m[2][3])
    inv[3][3] = 1.0
    return inv


argv = sys.argv
sep = argv.index("--")
for p in argv[sep + 1:]:
    dump(p)
