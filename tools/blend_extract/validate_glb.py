"""Validate the GLBs written by extract_rooms.py, independently of the writer."""
import json
import os
import struct
import sys


def parse_glb(path):
    with open(path, "rb") as f:
        raw = f.read()
    magic, ver, total = struct.unpack_from("<III", raw, 0)
    assert magic == 0x46546C67, "bad magic"
    assert ver == 2, "bad version %d" % ver
    assert total == len(raw), "declared %d != actual %d" % (total, len(raw))
    p = 12
    chunks = []
    while p < len(raw):
        clen, ctype = struct.unpack_from("<II", raw, p)
        p += 8
        chunks.append((ctype, raw[p:p + clen]))
        p += clen
    js = json.loads(chunks[0][1].decode("utf-8"))
    binc = chunks[1][1] if len(chunks) > 1 else b""
    return js, binc, chunks


def check(binc, acc, views):
    view = views[acc["bufferView"]]
    comp = {5126: 4, 5125: 4, 5123: 2, 5121: 1}[acc["componentType"]]
    ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
    need = acc["count"] * comp * ncomp
    if need > view["byteLength"]:
        raise AssertionError("accessor %d needs %d > view %d" % (acc["count"], need, view["byteLength"]))
    if view["byteOffset"] + view["byteLength"] > len(binc):
        raise AssertionError("view overruns bin buffer")


def main():
    glb_dir = sys.argv[1]
    json_dir = sys.argv[2] if len(sys.argv) > 2 else glb_dir
    files = sorted(f for f in os.listdir(glb_dir) if f.endswith(".glb"))
    ok = 0
    for name in files:
        try:
            js, binc, chunks = parse_glb(os.path.join(glb_dir, name))
            prims = js["meshes"][0]["primitives"]
            tri = 0
            for pr in prims:
                check(binc, js["accessors"][pr["indices"]], js["bufferViews"])
                check(binc, js["accessors"][pr["attributes"]["POSITION"]], js["bufferViews"])
                tri += js["accessors"][pr["indices"]]["count"] // 3
            # Blender omits baseColorFactor when it is the glTF default
            # (1,1,1,1); extract_rooms.py always writes it. Both are valid, so
            # normalise before counting.
            desc = None
            jp = os.path.join(json_dir, name[:-4] + ".json")
            if os.path.exists(jp):
                with open(jp, encoding="utf-8") as f:
                    desc = json.load(f)
            uniq = len({str(m.get("pbrMetallicRoughness", {})
                           .get("baseColorFactor", [1.0, 1.0, 1.0, 1.0]))
                        for m in js["materials"]})
            for m in js["materials"]:
                pbr = m.get("pbrMetallicRoughness")
                if pbr is None:
                    raise AssertionError("material has no pbrMetallicRoughness")
            # desc_tris comes from the un-beautified .blend read (no modifiers
            # applied). The Blender export bakes the 6 mm BEVEL modifiers, so
            # the GLB must have AT LEAST that many triangles; equality only
            # holds for rooms with no bevelled parts.
            base = desc["totals"]["tris"] if desc else None
            delta = (tri - base) if base is not None else 0
            print("OK %-26s prims=%3d mats=%3d tris=%6d chunks=%d desc_tris=%s"
                  " bevel_delta=%d uniqColors=%d" % (
                      name, len(prims), len(js["materials"]), tri, len(chunks),
                      base if base else "?", delta, uniq))
            if base is not None and tri < base:
                raise AssertionError("glb tris %d < desc tris %d" % (tri, base))
            ok += 1
        except Exception as exc:
            print("FAIL %-26s %s" % (name, exc))
    print("\n%d/%d valid" % (ok, len(files)))
    return 0 if ok == len(files) else 1


sys.exit(main())