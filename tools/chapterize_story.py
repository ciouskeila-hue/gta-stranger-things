"""Rewrite story.json's `requires` so several errands are open at once.

The season arrived as a strict single chain: every mission required the one
before it, so `next_mission()` had exactly one answer for the whole game and the
player could never choose where to go. The brief is the opposite — one story
told across many separate pickup points, with free roaming in between.

The rewrite groups the missions into chapters of 3-4 in existing spine order
(never splitting an act). Every mission in a chapter requires the SAME gate: the
last mission of the previous chapter. So a chapter opens all at once, the player
picks them up in any order, and finishing the chapter's last mission opens the
next one. Nothing is mandatory except one mission per chapter, which keeps the
season completable.

Writes story.json in place after taking a .before-chapters backup.
"""
import json
import shutil

SRC = r"C:\Users\pc\gta-web\godot\data\story.json"
BAK = SRC + ".before-chapters"
OUT = r"C:\Users\pc\gta-web\tmp\chapters.txt"

CHAPTER = 3


def main():
    shutil.copyfile(SRC, BAK)
    d = json.load(open(SRC, encoding="utf-8"))
    ms = d["missions"]

    # Group by act, keeping the file's own order inside each act.
    chapters = []
    cur = []
    cur_act = None
    for m in ms:
        if cur and (m.get("act") != cur_act or len(cur) >= CHAPTER):
            chapters.append(cur)
            cur = []
        cur.append(m)
        cur_act = m.get("act")
    if cur:
        chapters.append(cur)

    gate = ""
    lines = []
    for ci, ch in enumerate(chapters):
        for m in ch:
            m["requires"] = [gate] if gate else []
        gate = ch[-1]["id"]          # the chapter's last errand opens the next
        lines.append("chapter %d (%s): %s   -> gate %s" % (
            ci, ch[0].get("act"), ", ".join(x["id"] for x in ch), gate))

    json.dump(d, open(SRC, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    open(OUT, "w", encoding="utf-8").write("\n".join(lines))
    print("chapters", len(chapters), "missions", len(ms))


main()