"""Report where each named mesh sits along Y — the axis that decides which way
the creature faces. A skull at +Y means it faces +Y in glTF space, hence -Z once
Godot's Y-up import is applied.
"""
import struct
import sys

sys.path.insert(0, r"C:\Users\pc\gta-web\tools")
from inspect_glb import read_glb

CT = {5126: ("f", 4)}


def bin_chunk(path):
    with open(path, "rb") as f:
        data = f.read()
    off = 12
    total = struct.unpack_from("<I", data, 8)[0]
    while off < total:
        clen, ctype = struct.unpack_from("<II", data, off)
        off += 8
        if ctype == 0x004E4942:
            return data[off:off + clen]
        off += clen
    return b""


def main(path):
    g, _ = read_glb(path)
    blob = bin_chunk(path)
    nodes = g["nodes"]
    rows = []
    for ni, n in enumerate(nodes):
        if "mesh" not in n:
            continue
        mesh = g["meshes"][n["mesh"]]
        ys = []
        for p in mesh["primitives"]:
            a = g["accessors"][p["attributes"]["POSITION"]]
            bv = g["bufferViews"][a["bufferView"]]
            base = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
            for i in range(a["count"]):
                ys.append(struct.unpack_from("<3f", blob, base + i * 12)[1])
        if not ys:
            continue
        rows.append((n.get("name", mesh.get("name", "?")), min(ys), max(ys),
                     sum(ys) / len(ys), n.get("translation"), n.get("rotation")))
    for r in sorted(rows, key=lambda r: -r[3]):
        print("%-16s y[%6.3f %6.3f] mean %7.3f  t=%s r=%s" % (r[0], r[1], r[2], r[3], r[4], r[5]))


if __name__ == "__main__":
    main(sys.argv[1])