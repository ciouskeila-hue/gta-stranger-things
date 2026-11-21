"""Report the Z (glTF forward/back) extent of each named mesh.

Blender +Y exports to glTF -Z, so a mesh sitting at negative Z in the file is in
front of the body in Blender's +Y. This answers "which way does the built
creature actually face" from the file rather than from a render.
"""
import struct
import sys

sys.path.insert(0, r"C:\Users\pc\gta-web\tools")
from inspect_glb import read_glb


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
    rows = []
    for n in g["nodes"]:
        if "mesh" not in n:
            continue
        mesh = g["meshes"][n["mesh"]]
        zs = []
        xs = []
        for p in mesh["primitives"]:
            a = g["accessors"][p["attributes"]["POSITION"]]
            bv = g["bufferViews"][a["bufferView"]]
            base = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
            for i in range(a["count"]):
                x, _, z = struct.unpack_from("<3f", blob, base + i * 12)
                zs.append(z)
                xs.append(x)
        if not zs:
            continue
        rows.append((n.get("name", "?"), min(zs), max(zs), sum(zs) / len(zs),
                     sum(xs) / len(xs)))
    print("%-14s %8s %8s %8s %8s" % ("mesh", "zmin", "zmax", "zmean", "xmean"))
    for r in rows:
        print("%-14s %8.3f %8.3f %8.3f %8.3f" % r)


if __name__ == "__main__":
    main(sys.argv[1])