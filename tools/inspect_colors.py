"""Decode the COLOR_0 accessor of every primitive and report the value range.

If the range is ~1.0 the vertex-colour mottling never made it into the file and
the hide's colour has to come from the material instead.
"""
import struct
import sys

sys.path.insert(0, r"C:\Users\pc\gta-web\tools")
from inspect_glb import read_glb

CT = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2),
      5125: ("I", 4), 5126: ("f", 4)}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def accessor_data(g, blob, idx):
    a = g["accessors"][idx]
    bv = g["bufferViews"][a["bufferView"]]
    fmt, size = CT[a["componentType"]]
    n = NC[a["type"]]
    stride = bv.get("byteStride", size * n)
    base = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    out = []
    for i in range(a["count"]):
        off = base + i * stride
        out.append(struct.unpack_from("<" + fmt * n, blob, off))
    return out, a


def main(path):
    g, _ = read_glb(path)
    with open(path, "rb") as f:
        data = f.read()
    # locate BIN chunk
    off = 12
    total = struct.unpack_from("<I", data, 8)[0]
    blob = b""
    while off < total:
        clen, ctype = struct.unpack_from("<II", data, off)
        off += 8
        if ctype == 0x004E4942:
            blob = data[off:off + clen]
        off += clen
    lo = 9.0
    hi = -9.0
    per_mat = {}
    for mi, mesh in enumerate(g["meshes"]):
        for p in mesh["primitives"]:
            ci = p["attributes"].get("COLOR_0")
            if ci is None:
                print(mesh.get("name"), "NO COLOR_0")
                continue
            vals, acc = accessor_data(g, blob, ci)
            mat = p.get("material")
            for v in vals:
                lo = min(lo, min(v))
                hi = max(hi, max(v))
            s = per_mat.setdefault(mat, [9, -9, 0])
            for v in vals:
                s[0] = min(s[0], min(v)); s[1] = max(s[1], max(v)); s[2] += 1
    print("COLOR_0 global min=%.4f max=%.4f" % (lo, hi))
    for mat, s in per_mat.items():
        print("  material %s: min=%.4f max=%.4f verts=%d" % (mat, s[0], s[1], s[2]))
    # Also report the first few colours of the largest primitive.
    big = max(g["meshes"], key=lambda m: sum(
        g["accessors"][p["attributes"]["COLOR_0"]]["count"] for p in m["primitives"]))
    for p in big["primitives"][:1]:
        vals, _ = accessor_data(g, blob, p["attributes"]["COLOR_0"])
        print("largest mesh", big.get("name"), "first colours:",
              [tuple(round(c, 3) for c in v) for v in vals[:5]])


if __name__ == "__main__":
    main(sys.argv[1])