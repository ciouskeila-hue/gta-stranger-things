"""Cluster every strongly purple pixel in the stitched world art.

The purple ellipses that show up on the road in game are NOT engine geometry:
a straight-down crop of hawkins_world.png at the same spot shows the exact same
rings. So they are painted into the atlas. This finds all of them and prints
each blob's centre, radius and pixel box in scene metres, so the source can be
traced (a tile that carries a ring, a marker layer, or a bad tile placement).

Usage: python -I tools/purple_blobs.py [png] [worldW] [worldD]
"""
import struct
import sys
import zlib

path = sys.argv[1] if len(sys.argv) > 1 else 'C:/Users/pc/gta-web/godot/assets/world/hawkins_world.png'
world_w = float(sys.argv[2]) if len(sys.argv) > 2 else 672.0
world_d = float(sys.argv[3]) if len(sys.argv) > 3 else 384.0


def read_png(p):
    data = open(p, 'rb').read()
    pos, w, h, ctype, idat = 8, 0, 0, 6, b''
    while pos < len(data):
        ln = struct.unpack('>I', data[pos:pos + 4])[0]
        typ = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + ln]
        if typ == b'IHDR':
            w, h, _b, ctype = struct.unpack('>IIBB', chunk[:10])
        elif typ == b'IDAT':
            idat += chunk
        elif typ == b'IEND':
            break
        pos += 12 + ln
    raw = zlib.decompress(idat)
    nch = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[ctype]
    stride = w * nch
    out = bytearray(h * stride)
    prev = bytearray(stride)
    i = 0
    for y in range(h):
        f = raw[i]
        i += 1
        line = bytearray(raw[i:i + stride])
        i += stride
        if f == 1:
            for x in range(nch, stride):
                line[x] = (line[x] + line[x - nch]) & 0xFF
        elif f == 2:
            for x in range(stride):
                line[x] = (line[x] + prev[x]) & 0xFF
        elif f == 3:
            for x in range(stride):
                a = line[x - nch] if x >= nch else 0
                line[x] = (line[x] + ((a + prev[x]) >> 1)) & 0xFF
        elif f == 4:
            for x in range(stride):
                a = line[x - nch] if x >= nch else 0
                b = prev[x]
                c = prev[x - nch] if x >= nch else 0
                p_ = a + b - c
                pa, pb, pc = abs(p_ - a), abs(p_ - b), abs(p_ - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[x] = (line[x] + pr) & 0xFF
        out[y * stride:(y + 1) * stride] = line
        prev = line
    return w, h, nch, out


def is_purple(r, g, b):
    # The rings measured: fill around (120,90,180)-(150,110,200), rim near
    # (150,40,240). Both are purple: blue and red well above green.
    return b > 110 and r > 55 and g < b - 40 and g < r + 30 and b - g > 45


W, H, nch, px = read_png(path)
print(f'{path}: {W}x{H} ch={nch}  ({W / world_w:.2f} px/m)')

# 2 px grid, simple flood fill over the mask.
step = 2
hits = set()
for y in range(0, H, step):
    row = y * W * nch
    for x in range(0, W, step):
        o = row + x * nch
        if is_purple(px[o], px[o + 1], px[o + 2]):
            hits.add((x, y))

print(f'purple samples: {len(hits)}')

blobs = []
while hits:
    seed = hits.pop()
    stack = [seed]
    members = [seed]
    while stack:
        cx, cy = stack.pop()
        for dx in range(-step * 3, step * 3 + 1, step):
            for dy in range(-step * 3, step * 3 + 1, step):
                p = (cx + dx, cy + dy)
                if p in hits:
                    hits.discard(p)
                    stack.append(p)
                    members.append(p)
    if len(members) < 6:
        continue
    xs = [m[0] for m in members]
    ys = [m[1] for m in members]
    blobs.append((len(members), min(xs), min(ys), max(xs), max(ys)))

blobs.sort(reverse=True)
print(f'blobs: {len(blobs)}')
print('  n  px box            centre scene m       size m')
for n, x0, y0, x1, y1 in blobs[:40]:
    cx = (x0 + x1) * 0.5 / W * world_w - world_w * 0.5
    cy = (y0 + y1) * 0.5 / H * world_d - world_d * 0.5
    sw = (x1 - x0) / W * world_w
    sh = (y1 - y0) / H * world_d
    print(f'{n:5d} [{x0},{y0}..{x1},{y1}]  ({cx:8.1f},{cy:8.1f})  {sw:6.1f} x {sh:5.1f}')
