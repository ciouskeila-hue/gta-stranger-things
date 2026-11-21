"""Print the material / mesh / attribute summary of a .glb.

Read-only. Used to answer questions like "did the vertex colours survive the
export" and "what albedo does the importer see", which are invisible from the
Godot side once the file has been imported into .godot/imported.
"""
import json
import struct
import sys


def read_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, ver, total = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, "not a glb"
    off = 12
    gltf = None
    binlen = 0
    while off < total:
        clen, ctype = struct.unpack_from("<II", data, off)
        off += 8
        chunk = data[off:off + clen]
        off += clen
        if ctype == 0x4E4F534A:
            gltf = json.loads(chunk.decode("utf-8"))
        elif ctype == 0x004E4942:
            binlen = clen
    return gltf, binlen


def main(path):
    g, binlen = read_glb(path)
    print("bin bytes:", binlen)
    print("nodes:", len(g.get("nodes", [])), "meshes:", len(g.get("meshes", [])),
          "skins:", len(g.get("skins", [])))
    mats = g.get("materials", [])
    print("materials:", len(mats))
    for m in mats:
        pbr = m.get("pbrMetallicRoughness", {})
        print("  -", m.get("name"), "base=", pbr.get("baseColorFactor"),
              "tex=", "baseColorTexture" in pbr,
              "metal=", pbr.get("metallicFactor"), "rough=", pbr.get("roughnessFactor"),
              "alphaMode=", m.get("alphaMode"),
              "emissive=", m.get("emissiveFactor"))
    attrs = {}
    prim_total = 0
    for mesh in g.get("meshes", []):
        for p in mesh.get("primitives", []):
            prim_total += 1
            for k in p.get("attributes", {}):
                attrs[k] = attrs.get(k, 0) + 1
    print("primitives:", prim_total)
    print("attributes:", attrs)
    # Material-to-primitive mapping.
    use = {}
    for mesh in g.get("meshes", []):
        for p in mesh.get("primitives", []):
            mi = p.get("material")
            use[mi] = use.get(mi, 0) + 1
    print("prims per material index:", use)
    ext = g.get("extensionsUsed", [])
    print("extensionsUsed:", ext)


if __name__ == "__main__":
    main(sys.argv[1])
