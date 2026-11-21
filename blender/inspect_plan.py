"""Print composition statistics for a room plan, so furniture rules can be
designed against the real data instead of guessed.

    python inspect_plan.py [location] [room]
"""
import json
import sys

PLAN = 'C:/Users/pc/gta-web/web/assets/floorplans.json'


def decode_rle(rows, gw):
    out = []
    for row in rows:
        line = []
        for tok in row.split(','):
            n = int(tok)
            line.extend([1 if n > 0 else 0] * abs(n))
        line = line[:gw]
        line += [0] * (gw - len(line))
        out.append(line)
    return out


def main():
    loc_name = sys.argv[1] if len(sys.argv) > 1 else 'Arcade'
    idx = int(sys.argv[2]) if len(sys.argv) > 2 else 0
    plans = json.load(open(PLAN, encoding='utf-8'))
    loc = next(p for p in plans if p['location'].lower() == loc_name.lower())
    room = loc['rooms'][idx]
    gw, gh = room['gw'], room['gh']
    walk = decode_rle(room['grid'], gw)
    wall = decode_rle(room['walls'], gw)
    obj = []
    for row in room['objects']:
        vals = [int(v) for v in row.split(',')]
        vals = vals[:gw] + [0] * (gw - len(vals))
        obj.append(vals)

    pal = room['palette']
    print('room', room['name'], 'grid', gw, 'x', gh,
          'objects', room.get('objects') and 'yes')
    counts = {}
    for y in range(gh):
        for x in range(gw):
            if obj[y][x]:
                counts[obj[y][x]] = counts.get(obj[y][x], 0) + 1
    print('palette:')
    for i, c in enumerate(pal, start=1):
        print('  %2d %s  cells=%d' % (i, c, counts.get(i, 0)))

    # connected components
    seen = [[False] * gw for _ in range(gh)]
    comps = []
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

    print('components:', len(comps))
    sizes = {}
    for cells in comps:
        s = len(cells)
        sizes[s] = sizes.get(s, 0) + 1
    print('size histogram:', dict(sorted(sizes.items())))

    def touches_wall(cells):
        for cx, cy in cells:
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = cx + dx, cy + dy
                if not (0 <= nx < gw and 0 <= ny < gh) or wall[ny][nx]:
                    return True
        return False

    print('largest 40 components:')
    for cells in sorted(comps, key=len, reverse=True)[:40]:
        xs = [c[0] for c in cells]
        ys = [c[1] for c in cells]
        pi = obj[cells[0][1]][cells[0][0]]
        print('  n=%3d  box=%dx%d  pal=%2d %s  wall=%s' % (
            len(cells), max(xs) - min(xs) + 1, max(ys) - min(ys) + 1,
            pi, pal[pi - 1] if 0 < pi <= len(pal) else '?',
            touches_wall(cells)))


main()
