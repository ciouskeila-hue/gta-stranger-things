"""Crop a rectangle out of the stitched ground atlas and save it as a PNG.

The straight-down game shots put the camera above (scene_x, scene_z) with 8 px
per metre, so atlas pixel = ((scene + world/2) * 8). This tool cuts the same
patch out of the PNG so the game image and the raw art can be compared pixel
for pixel - which is the only way to prove whether a mark is painted into the
texture or drawn by the engine on top of it.

Usage: python -I tools/crop_ground.py <src.png> <out.png> <px> <py> <w> <h> [zoom]
"""
import struct
import sys
import zlib

src, dst = sys.argv[1], sys.argv[2]
cx, cy = int(sys.argv[3]), int(sys.argv[4])
cw, chh = int(sys.argv[5]), int(sys.argv[6])
zoom = int(sys.argv[7]) if len(sys.argv) > 7 else 1


def read_png(p):
    data = open(p, 'rb').read()
    pos, w, h, ctype, idat = 8, 0, 0, 6, b''
    while pos < len(data):
        ln = struct.unpack('>I', data[pos:pos + 4])[0]
        typ = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + ln]
        if typ == b'IHDR':
            w, h, _bit, ctype = struct.unpack('>IIBB', chunk[:10])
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


def write_png(p, w, h, rgb):
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        raw += rgb[y * w * 3:(y + 1) * w * 3]

    def chunk(t, d):
        return (struct.pack('>I', len(d)) + t + d
                + struct.pack('>I', zlib.crc32(t + d) & 0xFFFFFFFF))

    out = b'\x89PNG\r\n\x1a\n'
    out += chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
    out += chunk(b'IDAT', zlib.compress(bytes(raw), 6))
    out += chunk(b'IEND', b'')
    open(p, 'wb').write(out)


W, H, nch, px = read_png(src)
print(f'src {src} {W}x{H} ch={nch}')
x0 = max(0, min(W - 1, cx))
y0 = max(0, min(H - 1, cy))
x1 = min(W, x0 + cw)
y1 = min(H, y0 + chh)
ow, oh = (x1 - x0) * zoom, (y1 - y0) * zoom
rgb = bytearray(ow * oh * 3)
for y in range(y0, y1):
    for x in range(x0, x1):
        o = (y * W + x) * nch
        r, g, b = px[o], px[o + 1], px[o + 2]
        for zy in range(zoom):
            row = ((y - y0) * zoom + zy) * ow
            for zx in range(zoom):
                d = (row + (x - x0) * zoom + zx) * 3
                rgb[d] = r
                rgb[d + 1] = g
                rgb[d + 2] = b
write_png(dst, ow, oh, rgb)
print(f'wrote {dst} {ow}x{oh} from px({x0},{y0})')
