"""Summarise the extracted interiors for the report: dimensions, tris, pieces."""
import json
import os
import struct
import sys


def glb_tris(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, _ver, _total = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67
    off = 12
    jlen, jtype = struct.unpack_from("<II", data, off)
    assert jtype == 0x4E4F534A
    doc = json.loads(data[off + 8:off + 8 + jlen].decode("utf-8"))
    tris = 0
    for m in doc.get("meshes", []):
        for p in m["primitives"]:
            if "indices" in p:
                tris += doc["accessors"][p["indices"]]["count"] // 3
    return tris, len(doc.get("materials", []))


def main():
    d = sys.argv[1]
    rows = []
    for name in sorted(os.listdir(d)):
        if not name.endswith(".json"):
            continue
        tag = name[:-5]
        with open(os.path.join(d, name), encoding="utf-8") as f:
            desc = json.load(f)
        tris, mats = glb_tris(os.path.join(d, tag + ".glb"))
        furn = [o for o in desc["objects"]
                if not o["is_architecture"]]
        kinds = {}
        for o in furn:
            kinds[o["kind"]] = kinds.get(o["kind"], 0) + 1
        size = desc["size_m"]
        rows.append((tag, size["width_x"], size["depth_y"],
                     desc["wall_height"],
                     len(desc["objects"]), len(furn), tris, mats,
                     len(desc.get("lights", [])), desc.get("hero_cam") is not None,
                     kinds))
    print("%-22s %7s %7s %5s %5s %6s %7s %5s %5s %4s"
          % ("room", "W", "D", "H", "objs", "furn", "tris", "mats", "lgt",
             "cam"))
    for r in rows:
        print("%-22s %7.2f %7.2f %5.2f %5d %6d %7d %5d %5d %4s"
              % (r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8],
                 "yes" if r[9] else "no"))
    total_f = sum(r[5] for r in rows)
    total_t = sum(r[6] for r in rows)
    print("\nrooms=%d  furniture objects=%d  tris=%d" % (len(rows), total_f, total_t))
    agg = {}
    for r in rows:
        for k, v in r[10].items():
            agg[k] = agg.get(k, 0) + v
    print("kinds: " + ", ".join("%s=%d" % kv for kv in sorted(agg.items())))


main()
