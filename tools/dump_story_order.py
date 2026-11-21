"""Dump story.json's mission order, gating and scene sizes to a text file.

The console here is CP936, so this writes UTF-8 to a file instead of printing
Chinese to the terminal where it comes back as mojibake.
"""
import json

SRC = r"C:\Users\pc\gta-web\godot\data\story.json"
OUT = r"C:\Users\pc\gta-web\tmp\story_order.txt"


def main():
    d = json.load(open(SRC, encoding="utf-8"))
    rows = []
    for i, m in enumerate(d["missions"]):
        rows.append("%3d %-4s %-6s %-7s req=%-2d scene=%-2d marker=(%6.1f,%6.1f) %s" % (
            i, m.get("id"), m.get("act"), m.get("hero"),
            len(m.get("requires", [])), len(m.get("scene", [])),
            float(m.get("marker", {}).get("x", 0)),
            float(m.get("marker", {}).get("z", 0)),
            m.get("title", "")))
    acts = d.get("acts", [])
    head = ["acts: %s" % (acts,)]
    text = "\n".join(head + [""] + rows)
    open(OUT, "w", encoding="utf-8").write(text)
    print("rows", len(rows))


main()