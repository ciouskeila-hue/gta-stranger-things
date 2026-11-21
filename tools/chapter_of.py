"""Print which chapter a mission sits in and exactly which ids must be done to
unlock it. The chapter rewrite (19 chapters of 3) means "mark everything before
m13 done" no longer unlocks m13 — its chapter's gate is the LAST mission of the
previous chapter, and the ids are no longer contiguous.
"""
import io
import json
import sys

src = r"C:\Users\pc\gta-web\godot\data\story.json"
d = json.load(io.open(src, encoding="utf-8"))
ms = d["missions"]
want = sys.argv[1] if len(sys.argv) > 1 else "m13"

by_id = {m["id"]: m for m in ms}
chapter = {}
for i in range(0, len(ms), 3):
    for m in ms[i:i + 3]:
        chapter[m["id"]] = i // 3 + 1

ch = chapter.get(want)
print("mission %s is in chapter %d" % (want, ch))
need = set()
frontier = [want]
while frontier:
    mid = frontier.pop()
    for r in by_id.get(mid, {}).get("requires", []):
        if r not in need:
            need.add(r)
            frontier.append(r)
print("transitive requires: %s" % sorted(need))
print("ids in chapters before %d: %s" % (
    ch, sorted(m["id"] for m in ms if chapter[m["id"]] < ch)))
print("chapter %d members: %s" % (
    ch, [m["id"] for m in ms if chapter[m["id"]] == ch]))