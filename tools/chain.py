"""Print the mission chain: sequential ids, what each requires, and which
missions have an encounter gate. Answers "how many missions before the player
ever meets a monster".
"""
import json

STORY = r"C:\Users\pc\gta-web\godot\data\story.json"
ENC = r"C:\Users\pc\gta-web\godot\data\encounters.json"
OUT = r"C:\Users\pc\gta-web\tmp\chain.txt"


def main():
    s = json.load(open(STORY, encoding="utf-8"))
    out = []
    order = [m["id"] for m in s["missions"]]
    req = {m["id"]: m.get("requires", []) for m in s["missions"]}
    for i, mid in enumerate(order):
        out.append("%2d %-4s requires=%s" % (i, mid, req[mid]))
    out.append("")
    try:
        e = json.load(open(ENC, encoding="utf-8"))
        encs = e.get("encounters", [])
        out.append("encounters: %d" % len(encs))
        index = {mid: i for i, mid in enumerate(order)}
        for en in encs:
            mid = en.get("mission", "")
            at = en.get("trigger", en.get("at", {}))
            out.append("  %-22s mission=%-4s unlock_at_index=%s  at=(%.0f,%.0f) r=%.0f" % (
                en.get("id"), mid, index.get(mid, "-"),
                float(at.get("x", 0)), float(at.get("z", 0)),
                float(at.get("radius", en.get("radius", 0)))))
    except FileNotFoundError:
        out.append("no encounters.json")
    open(OUT, "w", encoding="utf-8").write("\n".join(out))
    print("ok")


main()