"""Does this GLB actually carry baseColorTexture, per material?

    python -I check_glb_materials.py <file.glb> [...]

Reads the JSON chunk of the container directly (no glTF library needed) and
prints, per material: whether baseColorTexture exists, its image size, the
constant baseColorFactor, and which meshes reach that material.
"""
import json
import struct
import sys
import os


def read_gltf_json(path):
    """(json, bin_chunk). Both chunks are read in one pass, in order."""
    with open(path, "rb") as f:
        magic, ver, _total = struct.unpack("<III", f.read(12))
        if magic != 0x46546C67:
            raise SystemExit("%s: not a GLB" % path)
        clen, ctype = struct.unpack("<II", f.read(8))
        if ctype != 0x4E4F534A:
            raise SystemExit("%s: first chunk is not JSON" % path)
        gltf = json.loads(f.read(clen).decode("utf-8"))
        blob = b""
        head = f.read(8)
        if head:
            blen, btype = struct.unpack("<II", head)
            if btype == 0x004E4942:
                blob = f.read(blen)
        gltf["_bin"] = blob
        return gltf


def image_size(gltf, tex_index):
    """(w, h) or ('external', uri) for a texture index."""
    tex = gltf["textures"][tex_index]
    src = tex.get("source")
    if src is None:
        return ("no-source",)
    img = gltf["images"][src]
    if "uri" in img:
        return ("uri", img["uri"])
    view = gltf["bufferViews"][img["bufferView"]]
    blob = gltf["_bin"][view.get("byteOffset", 0):view.get("byteOffset", 0) + view["byteLength"]]
    if blob[:8] == b"\x89PNG\r\n\x1a\n":
        w, h = struct.unpack(">II", blob[16:24])
        return (w, h, len(blob))
    return ("%d bytes" % len(blob),)


def main(paths):
    for path in paths:
        gltf = read_gltf_json(path)
        print("\n=== %s" % path)
        print("meshes=%d materials=%d images=%d textures=%d" % (
            len(gltf.get("meshes", [])), len(gltf.get("materials", [])),
            len(gltf.get("images", [])), len(gltf.get("textures", []))))

        # primitive count per material
        use = {}
        for mi, mesh in enumerate(gltf.get("meshes", [])):
            for prim in mesh["primitives"]:
                m = prim.get("material")
                uv = "TEXCOORD_0" in prim.get("attributes", {})
                use.setdefault(m, []).append((mi, uv))

        n_tex = 0
        for i, mat in enumerate(gltf.get("materials", [])):
            pbr = mat.get("pbrMetallicRoughness", {})
            bct = pbr.get("baseColorTexture")
            factor = pbr.get("baseColorFactor", [1, 1, 1, 1])
            prims = use.get(i, [])
            uvs = all(u for _mi, u in prims) if prims else None
            if bct is not None:
                n_tex += 1
                print("  %-3d %-18s TEXTURE %s  uv0=%s  prims=%d" % (
                    i, mat.get("name", "?"), image_size(gltf, bct["index"]), uvs,
                    len(prims)))
            else:
                print("  %-3d %-18s factor=[%.3f %.3f %.3f]  prims=%d" % (
                    i, mat.get("name", "?"), factor[0], factor[1], factor[2],
                    len(prims)))
        print("  materials with baseColorTexture: %d / %d" % (
            n_tex, len(gltf.get("materials", []))))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit("usage: python -I check_glb_materials.py <file.glb> [...]")
    main(sys.argv[1:])
