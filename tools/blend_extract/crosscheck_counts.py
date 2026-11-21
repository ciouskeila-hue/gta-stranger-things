"""Cross-check extracted room JSON against the BUILD_OK stats in manifest.json.

build_room.py counts arcade CABINETS, but emits one arcade_body OBJECT per
merged grid component. A component of length L emits
k = max(1, round(L / 0.72)) cabinets. So the object count is not the stat;
the reconstructed cabinet count should be.
"""
import glob
import json
import os
import sys

CELL = 0.42   # build_room.py DEFAULTS['cell']
UNIT = 0.72   # arcade cabinet target width


def parse_stats(s):
    out = {}
    for tok in s.split():
        if "=" in tok:
            k, v = tok.split("=", 1)
            try:
                out[k] = int(v)
            except ValueError:
                pass
    return out


def main():
    renders = sys.argv[1]
    interiors = sys.argv[2]
    with open(os.path.join(renders, "manifest.json"), encoding="utf-8") as f:
        manifest = json.load(f)

    ok = True
    for entry in manifest["rooms"]:
        tag = "%s_%s" % (entry["location"], entry["room"])
        jp = os.path.join(interiors, tag + ".json")
        if not os.path.exists(jp):
            print("%-24s NO JSON" % tag)
            ok = False
            continue
        with open(jp, encoding="utf-8") as f:
            desc = json.load(f)
        want = parse_stats(entry["stats"].strip())
        kinds = desc["kinds"]
        got = {}

        # reconstruct cabinet counts from piece footprints
        cab = 0
        for o in desc["objects"]:
            if o["kind"] == "arcade_body":
                # size is axis-aligned bounds; the piece's long axis is L
                L = max(o["size"][0], o["size"][1])
                cab += max(1, int(round(L / UNIT + 0.0)))
        got["arcade"] = cab
        got["counter"] = kinds.get("counter", 0)
        got["shelf"] = kinds.get("shelf", 0)
        got["table"] = kinds.get("table_top", 0)
        got["chair"] = kinds.get("chair", 0)
        got["sofa"] = kinds.get("sofa", 0)
        got["bed"] = kinds.get("bed", 0)
        got["plant"] = kinds.get("plant", 0)
        got["crate"] = kinds.get("crate", 0)
        got["tv"] = kinds.get("tv", 0)

        diffs = {k: (want.get(k), got.get(k)) for k in want
                 if k != "lamps" and want.get(k) != got.get(k)}
        status = "OK  " if not diffs else "DIFF"
        if diffs:
            ok = False
        print("%s %-24s want=%s" % (status, tag, " ".join("%s=%d" % kv for kv in want.items() if kv[0] != "lamps")))
        if diffs:
            print("      got=%s   diffs=%s" % (
                " ".join("%s=%d" % kv for kv in got.items()), diffs))
        # lamps: count of ceiling fittings = number of ceiling_lights boxes.
        print("      lamps: manifest=%d  ceiling_lights objects=%d  arch objs=%s" % (
            want.get("lamps", -1), kinds.get("ceiling_lights", 0),
            sorted(k for k, o in kinds.items() if k in ("floor", "walls", "ceiling", "skirting", "ceiling_lights"))))
    print("\n%s" % ("ALL COUNTS RECONCILED" if ok else "MISMATCHES PRESENT"))
    return 0 if ok else 1


sys.exit(main())