"""crop_png.py - crop + upscale a region of a PNG so it can be inspected."""
import struct
import sys
import zlib


def read_png(p):
    d = open(p, "rb").read()
    i = 8
    w = h = ct = None
    idat = b""
    while i < len(d):
        ln = struct.unpack(">I", d[i:i + 4])[0]
        typ = d[i + 4:i + 8]
        dat = d[i + 8:i + 8 + ln]
        i += 12 + ln
        if typ == b"IHDR":
            w, h, _bd, ct = struct.unpack(">IIBB", dat[:10])
        elif typ == b"IDAT":
            idat += dat
        elif typ == b"IEND":
            break
    raw = zlib.decompress(idat)
    ch = {0: 1, 2: 3, 4: 2, 6: 4}[ct]
    stride = w * ch
    rows = []
    prev = bytearray(stride)
    pos = 0
    for _y in range(h):
        f = raw[pos]
        pos += 1
        line = bytearray(raw[pos:pos + stride])
        pos += stride
        if f == 1:
            for x in range(ch, stride):
                line[x] = (line[x] + line[x - ch]) & 255
        elif f == 2:
            for x in range(stride):
                line[x] = (line[x] + prev[x]) & 255
        elif f == 3:
            for x in range(stride):
                a = line[x - ch] if x >= ch else 0
                line[x] = (line[x] + ((a + prev[x]) >> 1)) & 255
        elif f == 4:
            for x in range(stride):
                a = line[x - ch] if x >= ch else 0
                b = prev[x]
                c = prev[x - ch] if x >= ch else 0
                pp = a + b - c
                pa, pb, pc = abs(pp - a), abs(pp - b), abs(pp - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[x] = (line[x] + pr) & 255
        rows.append(bytes(line))
        prev = line
    return w, h, ch, rows


def write_png(p, w, h, ch, rows):
    ct = {1: 0, 2: 4, 3: 2, 4: 6}[ch]
    raw = b"".join(b"\x00" + r for r in rows)

    def chunk(t, d):
        return (struct.pack(">I", len(d)) + t + d
                + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF))

    out = (b"\x89PNG\r\n\x1a\n"
           + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, ct, 0, 0, 0))
           + chunk(b"IDAT", zlib.compress(raw, 6))
           + chunk(b"IEND", b""))
    open(p, "wb").write(out)


src, dst, x0, y0, x1, y1, scale = sys.argv[1:8]
x0, y0, x1, y1, scale = int(x0), int(y0), int(x1), int(y1), int(scale)
w, h, ch, rows = read_png(src)
sub = [rows[y][x0 * ch:x1 * ch] for y in range(y0, y1)]
ow, oh = (x1 - x0) * scale, (y1 - y0) * scale
out = []
for r in sub:
    wide = bytearray()
    for x in range(x1 - x0):
        px = r[x * ch:(x + 1) * ch]
        wide += px * scale
    for _ in range(scale):
        out.append(bytes(wide))
write_png(dst, ow, oh, ch, out)
print("wrote", dst, ow, oh)