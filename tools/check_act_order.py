"""Check that the chapter gating follows the story's own act order.

The chapterize pass grouped missions by id order (m01,m02,m03 / m04,m05,m06 ...).
Missions m43-m55 were authored later with LOW act labels, so grouping by id put
act-1 errands into the middle of the season and act-4 ones before act-2. This
prints the resulting order with each mission's own act so the mismatch is
visible instead of guessed at.
"""
import io
import json

src = r"C:\Users\pc\gta-web\godot\data\story.json"
out = r"C:\Users\pc\gta-web\tools\_act_order.txt"
d = json.load(io.open(src, encoding="utf-8"))
ms = d["missions"]
acts = d.get("acts", [])

order = [String for String in []]
with io.open(out, "w", encoding="utf-8") as f:
    f.write("acts declared in story.json:\n")
    for i, a in enumerate(acts):
        f.write("  [%d] %s\n" % (i, a))
    f.write("\nmission order as gated (id order), with each mission's own act:\n")
    prev_req = []
    for i in range(0, len(ms), 3):
        chunk = ms[i:i + 3]
        f.write("\n  chapter %d  (gated after %s)\n" % (
            i // 3 + 1, chunk[0].get("requires") or "start"))
        for m in chunk:
            flag = ""
            first_act = acts[0] if acts else ""
            if m.get("act") != first_act and chunk is ms[0:3]:
                flag = "   <-- act mismatch"
            f.write("    %s  %-22s  %s%s\n" % (
                m["id"], m.get("title", ""), m.get("act", ""), flag))

    # Which acts are out of narrative order?
    seen = []
    for m in ms:
        a = m.get("act", "")
        if a not in seen:
            seen.append(a)
    f.write("\nacts in playback order: %s\n" % " -> ".join(seen))
    f.write("acts declared order:   %s\n" % " -> ".join(acts))
    f.write("in order? %s\n" % (seen == acts))
print("ok", out)