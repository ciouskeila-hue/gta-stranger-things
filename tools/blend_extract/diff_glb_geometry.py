"""Did the bake change geometry, or only materials?

A baked GLB must be identical to the un-baked one in every mesh accessor:
positions, normals, indices, node transforms. If those match byte for byte and
only the `materials`/`images`/`textures` arrays differ, the bake is safe --
rooms cannot shift in the game.

    python -I diff_glb_geometry.py <before.glb> <after.glb>
"""
import hashlib
import json
import struct
import sys


def read_glb(path):
    with open(path, "rb") as f:
        magic, ver, total = struct.unpack("<III", f.read(12))
        assert magic == 0x46546C67, path
        clen, ctype = struct.unpack("<II", f.read(8))
        gltf = json.loads(f.read(clen).decode("utf-8"))
        blob = b""
        head = f.read(8)
        if head:
            blen, btype = struct.unpack("<II", head)
            blob = f.read(blen)
    return gltf, blob


def accessor_bytes(g, blob, idx):
    acc = g["accessors"][idx]
    bv = g["bufferViews"][acc["bufferView"]]
    start = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    # Tight packing: count * component size * components per type.
    comp = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}[acc["componentType"]]
    per = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[acc["type"]]
    stride = bv.get("byteStride")
    count, nbytes = acc["count"], comp * per
    if stride and stride != nbytes:
        return b"".join(blob[start + i * stride:start + i * stride + nbytes]
                        for i in range(count))
    return blob[start:start + count * nbytes]


def mesh_digest(path):
    g, blob = read_glb(path)
    parts = {}
    for mi, mesh in enumerate(g["meshes"]):
        for pi, prim in enumerate(mesh["primitives"]):
            for key, idx in sorted(prim["attributes"].items()):
                h = hashlib.sha256(accessor_bytes(g, blob, idx)).hexdigest()
                parts["%d/%d/%s" % (mi, pi, key)] = h
            if "indices" in prim:
                h = hashlib.sha256(accessor_bytes(g, blob, prim["indices"])).hexdigest()
                parts["%d/%d/INDICES" % (mi, pi)] = h
    nodes = [(n.get("name"), n.get("translation"), n.get("rotation"),
              n.get("scale"), n.get("mesh")) for n in g.get("nodes", [])]
    return parts, nodes


def main(before, after):
    pb, nb = mesh_digest(before)
    pa, na = mesh_digest(after)
    print("accessors before=%d after=%d" % (len(pb), len(pa)))
    only_b = set(pb) - set(pa)
    only_a = set(pa) - set(pb)
    changed = [k for k in set(pb) & set(pa) if pb[k] != pa[k]]
    print("only in before:", sorted(only_b)[:5], "count", len(only_b))
    print("only in after :", sorted(only_a)[:5], "count", len(only_a))
    print("changed hashes:", changed[:5], "count", len(changed))
    print("node records identical:", nb == na,
          "(nodes %d vs %d)" % (len(nb), len(na)))
    if nb != na:
        for a, b in zip(nb, na):
            if a != b:
                print("  differs:", a, "->", b)
    uv_b = sum(1 for k in pb if k.endswith("/TEXCOORD_0"))
    uv_a = sum(1 for k in pa if k.endswith("/TEXCOORD_0"))
    print("TEXCOORD_0 accessors: before %d, after %d" % (uv_b, uv_a))
    ok = (not only_b and not only_a and not changed and nb == na)
    print("\nGEOMETRY IDENTICAL:", ok)
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1], sys.argv[2]))