"""Validate story.json's mission graph and scene data.

Checks, all of which have silently broken a build before:
  - duplicate ids
  - `requires` pointing at an id that does not exist
  - cycles (next_mission() returns the first unlocked unfinished mission in list
    order, so a cycle makes the whole season unreachable)
  - missions no chain reaches
  - markers outside the town bounds
  - scenes whose speaker is not a known hero/character
  - scenes with empty or absurdly long lines

Exit code 1 if anything is wrong, so it can gate a build.
"""
import json
import sys

SRC = r"C:\Users\pc\gta-web\godot\data\story.json"
OUT = r"C:\Users\pc\gta-web\tmp\story_validate.txt"
HEROES = {"mike", "hopper", "eleven"}
CHARACTERS = {"麦克", "霍普", "十一", "威尔", "乔伊斯", "南希", "芭芭拉", "达斯汀",
              "卢卡斯", "史蒂夫", "布伦纳", "卡拉", "州警", "霍兰德", "乔纳森", ""}


def main():
    d = json.load(open(SRC, encoding="utf-8"))
    missions = d["missions"]
    problems = []
    info = []

    ids = [m.get("id") for m in missions]
    seen = {}
    for i, mid in enumerate(ids):
        if mid in seen:
            problems.append("duplicate id %s at %d and %d" % (mid, seen[mid], i))
        seen[mid] = i

    known = set(ids)
    for m in missions:
        for r in m.get("requires", []):
            if r not in known:
                problems.append("%s requires unknown %s" % (m["id"], r))

    # Cycles: DFS with colours.
    graph = {m["id"]: [r for r in m.get("requires", []) if r in known] for m in missions}
    state = {}

    def visit(n, stack):
        state[n] = 1
        for r in graph.get(n, []):
            if state.get(r) == 1:
                problems.append("cycle: %s -> %s" % (" -> ".join(stack + [n]), r))
            elif state.get(r) is None:
                visit(r, stack + [n])
        state[n] = 2

    for mid in graph:
        if state.get(mid) is None:
            visit(mid, [])

    # Reachability from the missions that have no requirements.
    roots = [m["id"] for m in missions if not m.get("requires")]
    reach = set()
    changed = True
    while changed:
        changed = False
        for m in missions:
            if m["id"] in reach:
                continue
            if all(r in reach for r in m.get("requires", [])):
                reach.add(m["id"])
                changed = True
    for mid in ids:
        if mid not in reach:
            problems.append("unreachable from any root: %s" % mid)
    info.append("roots: %s" % roots)

    # Markers.
    xs = [float(m.get("marker", {}).get("x", 0)) for m in missions]
    zs = [float(m.get("marker", {}).get("z", 0)) for m in missions]
    info.append("marker x [%.0f..%.0f]  z [%.0f..%.0f]" % (min(xs), max(xs), min(zs), max(zs)))
    for m in missions:
        mk = m.get("marker", {})
        if not mk:
            problems.append("%s has no marker" % m["id"])
            continue
        if not mk.get("label"):
            problems.append("%s marker has no label" % m["id"])
        x = float(mk.get("x", 0))
        z = float(mk.get("z", 0))
        if abs(x) > 400 or abs(z) > 400:
            problems.append("%s marker (%.0f,%.0f) is far outside town" % (m["id"], x, z))

    # Scenes.
    total_lines = 0
    for m in missions:
        sc = m.get("scene", [])
        if not sc:
            problems.append("%s has an empty scene" % m["id"])
        for l in sc:
            who = l.get("who", "")
            text = l.get("text", "")
            total_lines += 1
            if who not in CHARACTERS:
                problems.append("%s: unknown speaker %r" % (m["id"], who))
            if len(text) < 2:
                problems.append("%s: empty line (%r)" % (m["id"], text))
            if len(text) > 70:
                problems.append("%s: line too long (%d chars)" % (m["id"], len(text)))
    info.append("missions: %d, dialogue lines: %d" % (len(missions), total_lines))

    # Hero coverage: the player must be able to be each of the three.
    used = {}
    for m in missions:
        h = m.get("hero", "")
        used[h] = used.get(h, 0) + 1
    info.append("missions per hero: %s" % used)
    info.append("acts: %s" % (d.get("acts"),))

    text = "\n".join(info + [""] + (problems if problems else ["OK - no problems"]))
    open(OUT, "w", encoding="utf-8").write(text)
    print("problems", len(problems))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())