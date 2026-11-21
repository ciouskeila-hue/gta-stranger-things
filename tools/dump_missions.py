"""Dump mission scenes to a UTF-8 file for reading. Written because the console
is CP936 and every Chinese line comes back as mojibake."""
import io
import json
import sys

src = r"C:\Users\pc\gta-web\godot\data\story.json"
out = sys.argv[1] if len(sys.argv) > 1 else r"C:\Users\pc\gta-web\tools\_missions.txt"
lo = int(sys.argv[2]) if len(sys.argv) > 2 else 0
hi = int(sys.argv[3]) if len(sys.argv) > 3 else 10 ** 9

d = json.load(io.open(src, encoding="utf-8"))
ms = d["missions"]
with io.open(out, "w", encoding="utf-8") as f:
    f.write("missions=%d lines=%d acts=%d\n" % (
        len(ms), sum(len(m.get("scene", [])) for m in ms), len(d.get("acts", []))))
    for i, m in enumerate(ms):
        if not (lo <= i < hi):
            continue
        f.write("\n=== %s [%s] %s (%s) ===\n" % (
            m["id"], m.get("act", ""), m.get("title", ""), m.get("hero", "")))
        f.write("  objective: %s\n" % m.get("objective", ""))
        f.write("  requires: %s  marker: %s\n" % (m.get("requires", []), m.get("marker", {})))
        for line in m.get("scene", []):
            f.write("  %-5s %s\n" % (line.get("who") or "(旁白)", line.get("text", "")))
print("ok", out)
