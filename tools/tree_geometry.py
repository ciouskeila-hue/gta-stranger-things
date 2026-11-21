"""Geometry audit of the tree GLBs: per mesh primitive report the material, the
triangle count, the part's bounding box, and how the UVs are distributed.

A leaf card cluster is many small quads; a cube is 12 triangles with a cuboid
AABB whose faces each span the full 0..1 UV square. That distinction decides
whether a "green box" is an alpha problem or a modelling problem.
"""
import json
import os
import struct
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tree_alpha as T  # noqa: E402

COMP = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2),
        5125: ("I", 4), 5126: ("f", 4)}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def accessor(gltf, binchunk, idx):
    acc = gltf["accessors"][idx]
    fmtc, size = COMP[acc["componentType"]]
    n = NCOMP[acc["type"]]
    count = acc["count"]
    out = np.zeros((count, n), dtype=np.float64)
    if "bufferView" in acc:
        bv = gltf["bufferViews"][acc["bufferView"]]
        base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        stride = bv.get("byteStride") or n * size
        for i in range(count):
            off = base + i * stride
            out[i] = struct.unpack_from("<" + fmtc * n, binchunk, off)
    return out if n > 1 else out[:, 0]


def main():
    base = sys.argv[1] if len(sys.argv) > 1 else T.DEFAULT_DIR
    for name in sorted(f for f in os.listdir(base) if f.lower().endswith(".glb")):
        gltf, binchunk = T.read_glb(os.path.join(base, name))
        mats = gltf.get("materials", [])
        print("== %s  meshes=%d nodes=%d materials=%d" % (
            name, len(gltf.get("meshes", [])), len(gltf.get("nodes", [])),
            len(mats)))
        for mi, mesh in enumerate(gltf.get("meshes", [])):
            for pi, prim in enumerate(mesh.get("primitives", [])):
                attr = prim.get("attributes", {})
                pos = accessor(gltf, binchunk, attr["POSITION"])
                ntri = (len(accessor(gltf, binchunk, prim["indices"])) // 3
                        if "indices" in prim else len(pos) // 3)
                mn = pos.min(axis=0)
                mx = pos.max(axis=0)
                sz = mx - mn
                mname = "?"
                if "material" in prim:
                    mname = mats[prim["material"]].get("name", "mat%d" % prim["material"])
                info = ""
                if "TEXCOORD_0" in attr:
                    uv = accessor(gltf, binchunk, attr["TEXCOORD_0"])
                    # Per-axis span of the UV square actually used.
                    span = uv.max(axis=0) - uv.min(axis=0)
                    info = " uv_span=%.2f,%.2f" % (span[0], span[1])
                    # A face that spans nearly the whole atlas indicates the
                    # whole card is being textured with the full image.
                    full = np.mean((span > 0.9)) * 100.0
                    info += " uv_full_axes=%.0f%%" % full
                print("   mesh%-2d prim%-2d %-10s tris=%-5d verts=%-5d "
                      "size=%6.2f x %6.2f x %6.2f  min_y=%6.2f%s"
                      % (mi, pi, mname[:10], ntri, len(pos),
                         sz[0], sz[1], sz[2], mn[1], info))


if __name__ == "__main__":
    main()