"""Where exactly are the magenta ellipses in the ground texture?

The cropped region around the spawn road is clean, yet the game shows four big
magenta rings right there. So either the rings are painted at a different place
in the atlas than the crop assumed, or the crop and the world→pixel mapping
disagree. Find every strongly magenta pixel in hawkins_world.png and print the
bounding boxes of the blobs, in atlas pixels AND in scene metres, so the two
can be compared with what the camera actually sees.

Usage: python -I tools/find_magenta.py <png> [worldW] [worldD]
"""
import struct
import sys
import zlib

path = sys.argv[1] if len(sys.argv) > 1 else 'C:/Users/pc/gta-web/godot/assets/world/hawkins_world.png'
world_w = float(sys.argv[2]) if len(sys.argv) > 2 else 672.0
world_d = float(sys.argv[3]) if len(sys.argv) > 3 else 384.0


def read_png(p):
    data = open(p, 'rb').read()
    assert data[:8] == b'\x89PNG\r\n\x1a\n'
    pos = 8
    w = h = bit = ctype = None
    idat = b''
    while pos < len(data):
        ln = struct.unpack('>I', data[pos:pos + 4])[0]
        typ = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + ln]
        if typ == b'IHDR':
            w, h, bit, ctype = struct.unpack('>IIBB', chunk[:10])
        elif typ == b'IDAT':
            idat += chunk
        elif typ == b'IEND':
            break
        pos += 12 + ln
    raw = zlib.decompress(idat)
    ch = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[ctype]
    stride = w * ch
    out = bytearray(h * stride)
    prev = bytearray(stride)
    i = 0
    for y in range(h):
        f = raw[i]
        i += 1
        line = bytearray(raw[i:i + stride])
        i += stride
        if f == 1:
            for x in range(ch, stride):
                line[x] = (line[x] + line[x - ch]) & 0xFF
        elif f == 2:
            for x in range(stride):
                line[x] = (line[x] + prev[x]) & 0xFF
        elif f == 3:
            for x in range(stride):
                a = line[x - ch] if x >= ch else 0
                line[x] = (line[x] + ((a + prev[x]) >> 1)) & 0xFF
        elif f == 4:
            for x in range(stride):
                a = line[x - ch] if x >= ch else 0
                b = prev[x]
                c = prev[x - ch] if x >= ch else 0
                p_ = a + b - c
                pa, pb, pc = abs(p_ - a), abs(p_ - b), abs(p_ - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[x] = (line[x] + pr) & 0xFF
        out[y * stride:(y + 1) * stride] = line
        prev = line
    return w, h, ch, out


w, h, ch, px = read_png(path)
print(f'{path}: {w}x{h} channels={ch}')

# magenta = high R, low G, high B
hits = 0
minx, maxx, miny, maxy = w, -1, h, -1
buckets = {}
for y in range(h):
    row = y * w * ch
    for x in range(w):
        o = row + x * ch
        r, g, b = px[o], px[o + 1], px[o + 2]
        if r > 120 and b > 120 and g < 90 and abs(r - b) < 90 and r - g > 60 and b - g > 60:
            hits += 1
            minx = min(minx, x); maxx = max(maxx, x)
            miny = min(miny, y); maxy = max(maxy, y)
            buckets[(x // 64, y // 64)] = buckets.get((x // 64, y // 64), 0) + 1

print(f'magenta pixels: {hits}')
if hits:
    print(f'bbox px: x[{minx}..{maxx}] y[{miny}..{maxy}]')
    print(f'bbox scene m: x[{minx / w * world_w:.1f}..{maxx / w * world_w:.1f}] '
          f'y[{miny / h * world_d:.1f}..{maxy / h * world_d:.1f}]')
    top = sorted(buckets.items(), key=lambda kv: -kv[1])[:12]
    print('densest 64px tiles (tile x,y : px^2 scene):')
    for (tx, ty), n in top:
        print(f'  ({tx},{ty}) n={n}  scene=({tx * 64 / w * world_w:.0f},'
              f'{ty * 64 / h * world_d:.0f})')
