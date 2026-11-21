"""Print the scenes for the missions named on the command line, as UTF-8."""
import json
import sys

SRC = r"C:\Users\pc\gta-web\godot\data\story.json"


def main():
    d = json.load(open(SRC, encoding="utf-8"))
    want = set(sys.argv[1:])
    out = []
    for m in d["missions"]:
        if m["id"] not in want:
            continue
        out.append("%s  %s  hero=%s  marker=%s" % (m["id"], m.get("title"),
                                                   m.get("hero"),
                                                   m.get("marker", {}).get("label")))
        out.append("  objective: " + m.get("objective", ""))
        for l in m.get("scene", []):
            out.append("  [%s] %s" % (l.get("who", ""), l.get("text", "")))
        out.append("")
    open(r"C:\Users\pc\gta-web\tmp\scene_dump.txt", "w", encoding="utf-8").write("\n".join(out))
    print("missions dumped", len(want))


main()