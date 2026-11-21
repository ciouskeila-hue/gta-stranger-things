"""Known-answer test: reimplement build_room.py's furniture placement in pure
Python from floorplans.json, and compare against the geometry measured out of
the .blend files.

If these agree, the .blend reader is reading what build_room.py wrote -- the
extraction is not inventing geometry.

    python -I verify_rebuild.py <floorplans.json> <interiors_json_dir>
"""
import json
import math
import os
import sys

CELL = 0.42
WALLH = 3.0
CAB_UNIT = 0.72
CAB_H = 1.83


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_rgba(h):
    h = h.lstrip("#")
    if len(h) == 3:
        h = "".join(ch * 2 for ch in h)
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4))


def family(rgba):
    """build_room.py's colour-family test. Only 'blue'/'yellow'/'red' can become
    arcade machines; without this the long wall runs in GroceryStore are
    misclassified as cabinets when they are actually counters."""
    r, g, b = rgba[0], rgba[1], rgba[2]
    mx, mn = max(r, g, b), min(r, g, b)
    if mx < 0.02:
        return "black"
    if b > r * 1.6 and b > g * 1.2:
        return "blue"
    if g > r * 1.35 and g > b * 1.2:
        return "green"
    if r > g * 1.6 and r > b * 1.5:
        return "red"
    if r > 0.16 and g > 0.10 and b < g * 0.55 and r > b * 2.0:
        return "yellow"
    if mn / max(mx, 1e-6) > 0.70:
        return "grey"
    return "wood"


def decode_rle(rows, gw):
    out = []
    for row in rows:
        line = []
        for tok in row.split(","):
            n = int(tok)
            line.extend([1 if n > 0 else 0] * abs(n))
        line = line[:gw]
        line += [0] * (gw - len(line))
        out.append(line)
    return out


def rebuild_furniture(room):
    """build_room.py's placement loop, reduced to what decides footprints."""
    gw, gh = room["gw"], room["gh"]
    palette = [hex_to_rgba(c) for c in room["palette"]]
    walk = decode_rle(room["grid"], gw)
    wall = decode_rle(room["walls"], gw)
    obj = []
    for row in room["objects"]:
        vals = [int(v) for v in row.split(",")]
        vals = vals[:gw]
        vals += [0] * (gw - len(vals))
        obj.append(vals)

    xs = [x for y in range(gh) for x in range(gw) if walk[y][x] or wall[y][x] or obj[y][x]]
    ys = [y for y in range(gh) for x in range(gw) if walk[y][x] or wall[y][x] or obj[y][x]]
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    ox = -((maxx - minx + 1) * CELL) / 2
    oy = -((maxy - miny + 1) * CELL) / 2
    cellx = lambda x: ox + x * CELL
    celly = lambda y: oy + y * CELL

    def solid(x, y):
        return x < 0 or y < 0 or x >= gw or y >= gh or wall[y][x] == 1

    # connected components of the object grid
    comps = []
    seen = [[False] * gw for _ in range(gh)]
    for y in range(gh):
        for x in range(gw):
            if seen[y][x] or not obj[y][x]:
                continue
            stack = [(x, y)]
            seen[y][x] = True
            cells = []
            while stack:
                cx, cy = stack.pop()
                cells.append((cx, cy))
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = cx + dx, cy + dy
                    if 0 <= nx < gw and 0 <= ny < gh and not seen[ny][nx] and obj[ny][nx]:
                        seen[ny][nx] = True
                        stack.append((nx, ny))
            comps.append(cells)

    def touches_wall(cells):
        for cx, cy in cells:
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = cx + dx, cy + dy
                if not (0 <= nx < gw and 0 <= ny < gh) or wall[ny][nx]:
                    return True
        return False

    def split_long(cells):
        cx0 = min(c[0] for c in cells)
        cx1 = max(c[0] for c in cells)
        cy0 = min(c[1] for c in cells)
        cy1 = max(c[1] for c in cells)
        span_x = cx1 - cx0 + 1
        span_y = cy1 - cy0 + 1
        if max(span_x, span_y) <= 3:
            return [cells]
        limit = max(2, int(round(1.2 / CELL)))
        axis = 0 if span_x >= span_y else 1
        buckets = {}
        for c in cells:
            key = c[axis] // limit
            buckets.setdefault(key, []).append(c)
        return list(buckets.values())

    pieces = []
    for cells in comps:
        pieces.extend(split_long(cells))

    out = []
    for cells in pieces:
        cx0 = min(c[0] for c in cells)
        cx1 = max(c[0] for c in cells) + 1
        cy0 = min(c[1] for c in cells)
        cy1 = max(c[1] for c in cells) + 1
        n = len(cells)
        if n < 2:
            continue
        w = (cx1 - cx0) * CELL
        d = (cy1 - cy0) * CELL
        px = cellx(cx0) + w / 2
        py = celly(cy0) + d / 2
        against = touches_wall(cells)
        long_side, short_side = max(w, d), min(w, d)
        cabinetish = against and short_side <= 1.3 and long_side >= 1.0
        L, D = long_side, short_side
        # build_room.py picks `rot` (a 90 deg turn) from this on line 655-657
        along_x = w >= d

        pi = obj[cells[0][1]][cells[0][0]]
        base = palette[pi - 1] if 0 < pi <= len(palette) else (0.3, 0.3, 0.3)
        fam = family(base)

        # Replay build_room.py's kind decision, in its exact branch order, then
        # predict the DRAWN bounding box for that kind. Several builders do not
        # draw the raw footprint: chairs clamp to 0.55 m, counters inset 20 mm
        # and overhang their top by 35 mm, arcade decks stick out 50 mm, and
        # plants scale off their own radius. Comparing raw footprints would
        # flag all of those as errors.
        if cabinetish and fam in ("blue", "yellow", "red"):
            kind = "arcade"
        elif cabinetish and long_side >= 1.6:
            kind = "counter"
        elif cabinetish:
            kind = "shelf"
        elif short_side >= 1.1 and long_side >= 1.6 and n >= 8:
            kind = "bed" if (short_side >= 1.4 and against) else "sofa"
        elif n >= 6:
            kind = "table"
        elif n >= 2 and short_side <= 0.9:
            kind = "chair"
        else:
            kind = "crate"

        turn = 0.0
        if kind == "arcade":
            # build_room.py line 720 clamps the per-cabinet footprint to
            # min(step - 0.06, 0.76); arcade_cabinet() then raises it back to
            # max(0.56, ...). Both clamps matter: a 0.42 m deep footprint
            # becomes a 0.56 m deep cabinet, so the drawn box is wider than
            # the footprint, not narrower.
            k = max(1, int(round(L / CAB_UNIT)))
            step = L / k
            bw = max(0.56, min(step - 0.06, 0.76))
            bd = max(0.56, min(D - 0.06, 0.76))
            # deck widens each cabinet body by 0.03 per side
            drawn_long = (k - 1) * step + bw + 0.06
            # back face at +bd/2; deck reaches 0.13 past the -bd/2 front
            drawn_short = bd + 0.13
            # the deck overhangs the FRONT only (local -y), so the box centre
            # sits 0.065 m toward the room from the footprint centre
            shift_short = 0.065

            # build_room.py then measures which side the wall is on (line 681)
            # and adds turn = 0, pi, -pi/2 or +pi/2 (line 699) ON TOP of the
            # 90 deg rot used for depth-along-y pieces. That turn is what
            # decides which world axis ends up short, so it must be replayed
            # or a 1.26 x 0.89 cabinet reads as a 0.89 x 1.26 one.
            cx_first, cy_first = cells[0]
            for dx, dy, tag in ((0, 1, 'y+'), (0, -1, 'y-'),
                                (1, 0, 'x+'), (-1, 0, 'x-')):
                probes = 0
                hit = 0
                for ccx, ccy in cells:
                    if obj[ccy][ccx] != obj[cy_first][cx_first]:
                        continue
                    nx, ny = ccx + dx, ccy + dy
                    if not (0 <= nx < gw and 0 <= ny < gh):
                        continue
                    probes += 1
                    if wall[ny][nx]:
                        hit += 1
                if probes and hit / probes > 0.5:
                    turn = {'y+': math.pi, 'y-': 0.0,
                            'x+': -math.pi / 2, 'x-': math.pi / 2}[tag]
                    break
        elif kind == "counter":
            # The body is inset 20 mm on every side; the 35 mm-overhanging top
            # is a SEPARATE object (counter_top) and is excluded from this
            # comparison, so the body box is L - 0.04 x D - 0.04. Verified
            # against the measured 10.04 x 0.80 for a 10.08 x 0.84 footprint.
            drawn_long = L - 0.04
            drawn_short = D - 0.04
            shift_short = 0.0
        elif kind in ("shelf", "sofa", "bed"):
            drawn_long, drawn_short = L, D
            shift_short = 0.0
        elif kind == "table":
            # top is exactly the footprint at height h; legs sit inside
            drawn_long, drawn_short = L, D
            shift_short = 0.0
        elif kind == "plant":
            pl, pd = max(0.5, L), max(0.5, D)
            r = min(pl, pd) * 0.34
            drawn_long = drawn_short = 1.78 * r
            shift_short = 0.0
        elif kind == "chair":
            drawn_long = max(0.38, min(L, 0.55))
            drawn_short = max(0.38, min(D, 0.55))
            shift_short = 0.0
        else:
            drawn_long = max(0.35, L) + 0.05
            drawn_short = max(0.35, D) + 0.05
            shift_short = 0.0

        # Convert the local-frame drawn box into world-axis extents. The total
        # rotation is build_room.py's `turn` on top of the 90 deg `rot` used
        # when the long axis runs along y; it is always a multiple of 90 deg,
        # so the conversion is a possible x/y swap plus a sign on the centre.
        total = turn + (0.0 if along_x else math.pi / 2)
        quarter = int(round(total / (math.pi / 2))) % 4
        if quarter % 2 == 0:
            ext_x, ext_y = drawn_long, drawn_short
        else:
            ext_x, ext_y = drawn_short, drawn_long
        # shift_short is a local -y offset of the box centre (deck overhang)
        lcy = -shift_short
        if quarter == 0:
            off_x, off_y = 0.0, lcy
        elif quarter == 1:
            off_x, off_y = -lcy, 0.0
        elif quarter == 2:
            off_x, off_y = 0.0, -lcy
        else:
            off_x, off_y = lcy, 0.0

        out.append({
            "kind": kind, "n": n,
            "px": round(px, 4), "py": round(py, 4),
            "long": round(L, 4), "short": round(D, 4),
            "along_x": along_x,
            "ext_x": round(ext_x, 4),
            "ext_y": round(ext_y, 4),
            "off_x": round(off_x, 4),
            "off_y": round(off_y, 4),
            "shift_short": round(shift_short, 4),
        })
    return out


def main():
    plans_path, interiors = sys.argv[1], sys.argv[2]
    with open(plans_path, encoding="utf-8") as f:
        plans = json.load(f)
    by_loc = {p["location"]: p for p in plans}

    rooms = [
        ("Arcade", 0), ("ByersGarage", 0), ("ByersHouse", 0),
        ("GroceryStore", 0), ("GroceryStore", 1), ("HopperHome", 0),
        ("HuntingStore", 0), ("MelvaldsStore", 0), ("PoliceStation", 0),
    ]

    fails = 0
    for loc, idx in rooms:
        tag = "%s_Room_%02d" % (loc, idx)
        room = by_loc[loc]["rooms"][idx]
        expected = rebuild_furniture(room)

        with open(os.path.join(interiors, tag + ".json"), encoding="utf-8") as f:
            desc = json.load(f)

        # Count non-architecture pieces in each. Cabinet runs expand to k
        # cabinets per piece, so compare PIECES, not cabinets.
        KIND_ALIAS = {"table_top": "table", "arcade_body": "arcade"}
        measured = []
        for o in desc["objects"]:
            if o["is_architecture"]:
                continue
            if o["kind"] in ("arcade_screen", "arcade_marquee", "arcade_controls",
                             "counter_top", "table_legs"):
                continue
            m = dict(o)
            m["kind"] = KIND_ALIAS.get(o["kind"], o["kind"])
            measured.append(m)

        # The piece COUNT is the exact check: build_room.py emits one merged
        # object per grid component (split into ~1.2 m buckets), so this number
        # is fully determined by floorplans.json.
        #
        # Compare against the PREDICTED drawn box for each piece's kind (see
        # rebuild_furniture), which accounts for the builders' insets, clamps
        # and overhangs. Match greedily by nearest predicted size.
        unmatched = []
        wrong_kind = []
        used = [False] * len(measured)
        for e in expected:
            best_i = -1
            best_err = 1e9
            for i, m in enumerate(measured):
                if used[i]:
                    continue
                # match on kind first: a table and a chair can share a footprint
                if m["kind"] != e["kind"]:
                    continue
                mx, my, _mz = m["size"]
                err = abs(mx - e["ext_x"]) + abs(my - e["ext_y"])
                if err < best_err:
                    best_err = err
                    best_i = i
            if best_i < 0:
                # separate "right shape, wrong kind" from "no shape at all"
                shape_i, shape_err = -1, 1e9
                for i, m in enumerate(measured):
                    if used[i]:
                        continue
                    mx, my, _mz = m["size"]
                    long_meas, short_meas = max(mx, my), min(mx, my)
                    err = (abs(long_meas - max(e["ext_x"], e["ext_y"]))
                           + abs(short_meas - min(e["ext_x"], e["ext_y"])))
                    if err < shape_err:
                        shape_err, shape_i = err, i
                if shape_i >= 0 and shape_err < 0.02:
                    used[shape_i] = True
                    wrong_kind.append((e["kind"], measured[shape_i]["kind"],
                                       e["px"], e["py"]))
                else:
                    unmatched.append(e)
                continue
            m = measured[best_i]
            used[best_i] = True
            if best_err > 0.02:
                unmatched.append(e)
                continue

            # Position: the drawn box centre. The arcade deck overhangs the
            # local -y front only, so the body box is offset by off_x/off_y
            # (already rotated into world axes in rebuild_furniture).
            cx, cy, _ = m["center"]
            if abs(cx - (e["px"] + e["off_x"])) > 0.02 or \
                    abs(cy - (e["py"] + e["off_y"])) > 0.02:
                unmatched.append(e)

        extra = sum(1 for u in used if not u)
        status = "OK  " if not unmatched and not wrong_kind and extra == 0 else "FAIL"
        if status == "FAIL":
            fails += 1
        print("%s %-22s pieces=%3d/%3d unmatched=%d wrong_kind=%d extra=%d" % (
            status, tag, len(measured), len(expected), len(unmatched),
            len(wrong_kind), extra))
        for e in unmatched[:4]:
            print("       no match: kind=%s at (%.3f, %.3f) footprint %.2f x %.2f"
                  " drawn %.2f x %.2f" % (e["kind"], e["px"], e["py"],
                                          e["long"], e["short"],
                                          e["drawn_long"], e["drawn_short"]))
        for wk in wrong_kind[:4]:
            print("       kind mismatch: expected %s measured %s at (%.3f, %.3f)" % (
                wk[0], wk[1], wk[2], wk[3]))

    print("\n%s" % ("GEOMETRY REPRODUCED EXACTLY" if fails == 0
                    else "%d rooms differ" % fails))
    return 0 if fails == 0 else 1


if __name__ == "__main__":
    sys.exit(main())