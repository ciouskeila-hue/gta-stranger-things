"""Minimal pure-Python reader for uncompressed Blender .blend files.

Only what is needed to pull mesh geometry out of a 4.x file:

  * container header (BLENDER, pointer size, endianness, version)
  * block stream (BHEAD records) with old-pointer addressing
  * DNA1 / SDNA catalogue -> exact struct field offsets

No Blender, no bpy. Everything is read-only and bounds-checked: a malformed
file raises BlendError instead of returning garbage.

Layout facts this relies on (verified against the on-disk files, v405):
  header   "BLENDER" + ptr char + endian char + 3 version digits
  block    code[4] int32 len, int(p) old_ptr, int32 sdna_index, int32 count
  payload  payload_len = len  (len is the TOTAL payload size in bytes; count
           is the number of elements, i.e. len == count * sizeof(struct))
  DNA1     SDNA NAME n_names (name0) TYPE n_types (type0) TLEN uint16[]
           STRC n_structs (uint16 type, uint16 nfields, (uint16 type,
           uint16 name)*nfields)
"""

import struct


class BlendError(Exception):
    pass


# DNA primitive name -> (struct char, size). Pointer size handled separately.
_PRIM = {
    "char": 1, "uchar": 1, "int8_t": 1, "uint8_t": 1,
    "short": 2, "ushort": 2, "int16_t": 2, "uint16_t": 2,
    "int": 4, "uint": 4, "int32_t": 4, "uint32_t": 4, "float": 4,
    "double": 8, "int64_t": 8, "uint64_t": 8, "long": 8, "ulong": 8,
}


def _align(p, a):
    if a <= 1:
        return p
    return p + ((-p) % a)


class SDNA:
    """Parsed DNA catalogue with per-struct field offsets."""

    def __init__(self, dna, ptr_size):
        self.ptr = ptr_size
        self.names = []
        self.types = []
        self.tlen = []
        self.struct_names = []
        self.structs = {}
        self._parse(dna)

    def _parse(self, d):
        if d[:4] != b"SDNA":
            raise BlendError("DNA block missing SDNA magic")
        p = 4
        p = self._expect(d, p, b"NAME")
        n_names = struct.unpack_from("<I", d, p)[0]
        p = _align(p + 4, 4)
        for _ in range(n_names):
            e = d.index(b"\x00", p)
            self.names.append(d[p:e].decode("ascii", "replace"))
            p = e + 1
        p = _align(p, 4)
        p = self._expect(d, p, b"TYPE")
        n_types = struct.unpack_from("<I", d, p)[0]
        p = _align(p + 4, 4)
        for _ in range(n_types):
            e = d.index(b"\x00", p)
            self.types.append(d[p:e].decode("ascii", "replace"))
            p = e + 1
        p = _align(p, 4)
        p = self._expect(d, p, b"TLEN")
        self.tlen = list(struct.unpack_from("<%dH" % n_types, d, p))
        p = _align(p + 2 * n_types, 4)
        p = self._expect(d, p, b"STRC")
        n_structs = struct.unpack_from("<I", d, p)[0]
        p += 4
        raw = []
        for _ in range(n_structs):
            ti, nf = struct.unpack_from("<HH", d, p)
            p += 4
            fields = []
            for _ in range(nf):
                ft, fn = struct.unpack_from("<HH", d, p)
                p += 4
                fields.append((self.types[ft], self.names[fn]))
            raw.append((self.types[ti], fields))
            self.struct_names.append(self.types[ti])

        # Type sizes are independent of struct declaration order, so build the
        # table up front: tlen is the size of one instance of each named type,
        # including struct types. Struct alignment is capped at pointer size.
        self.type_size = {}
        for i, tname in enumerate(self.types):
            self.type_size.setdefault(tname, self.tlen[i])

        self.structs = {}
        self.mismatch = []
        for name, fields in raw:
            offsets = self._offsets(fields)
            size = self.type_size[name]
            self.structs[name] = (size, fields, offsets)
            # Sanity check: computed end-of-struct must not exceed TLEN.
            if offsets:
                end = max(o + s for o, s, _, _ in offsets.values())
                if end > size:
                    self.mismatch.append((name, end, size))

    def _expect(self, d, p, tag):
        if d[p:p + 4] == tag:
            return p + 4
        q = d.find(tag, p, p + 16)
        if q < 0:
            raise BlendError("expected %r near %d" % (tag, p))
        return q + 4

    def _offsets(self, fields):
        """Compute (offset, size, basis, dims) per field using C alignment."""
        out = {}
        off = 0
        for ftype, fname in fields:
            # Blender encodes pointer-ness with leading '*' on the field NAME.
            stars = len(fname) - len(fname.lstrip("*"))
            star = stars > 0
            base = ftype.strip("*")
            # dimension suffixes: name[4][4] / name[66]
            dims = []
            name = fname.lstrip("*")
            while name.endswith("]"):
                br = name.rindex("[")
                dims.append(int(name[br + 1:-1]))
                name = name[:br]
            dims.reverse()
            if star:
                size, align = self.ptr, self.ptr
            elif base in _PRIM:
                size, align = _PRIM[base], _PRIM[base]
            elif base in self.type_size:
                size, align = self.type_size[base], min(self.type_size[base], self.ptr) or 1
            else:
                raise BlendError("unresolvable field type %r" % ftype)
            count = 1
            for dm in dims:
                count *= dm
            off = _align(off, align)
            out[name] = (off, size * count, base if not star else base, dims)
            off += size * count
        return out

    def size_of(self, struct_name):
        return self.structs[struct_name][0]

    def field(self, struct_name, field_name):
        """Resolve a field, allowing "id.name" style embedded-struct paths."""
        if "." in field_name:
            head, rest = field_name.split(".", 1)
            try:
                off, _size, basis, _dims = self.structs[struct_name][2][head]
            except KeyError:
                raise BlendError("%s has no field %r" % (struct_name, head))
            sub_off, sub_size, sub_basis, sub_dims = self.field(basis, rest)
            return (off + sub_off, sub_size, sub_basis, sub_dims)
        try:
            return self.structs[struct_name][2][field_name]
        except KeyError:
            raise BlendError("%s has no field %r" % (struct_name, field_name))

    def read(self, struct_name, buf, base, field_name):
        off, size, basis, dims = self.field(struct_name, field_name)
        return buf[base + off: base + off + size]

    def uint(self, struct_name, buf, base, field_name):
        off, size, _, _ = self.field(struct_name, field_name)
        fmt = {1: "B", 2: "H", 4: "I", 8: "Q"}[size]
        return struct.unpack_from("<" + fmt, buf, base + off)[0]

    def int(self, struct_name, buf, base, field_name):
        off, size, _, _ = self.field(struct_name, field_name)
        fmt = {1: "b", 2: "h", 4: "i", 8: "q"}[size]
        return struct.unpack_from("<" + fmt, buf, base + off)[0]

    def floats(self, struct_name, buf, base, field_name):
        off, size, _, _ = self.field(struct_name, field_name)
        n = size // 4
        return struct.unpack_from("<%df" % n, buf, base + off)

    def ptr_at(self, struct_name, buf, base, field_name):
        off, _, _, _ = self.field(struct_name, field_name)
        return struct.unpack_from("<Q" if self.ptr == 8 else "<I", buf, base + off)[0]

    def string_at(self, struct_name, buf, base, field_name):
        off, size, _, _ = self.field(struct_name, field_name)
        raw = buf[base + off: base + off + size]
        e = raw.find(b"\x00")
        if e >= 0:
            raw = raw[:e]
        return raw.decode("utf-8", "replace")


class BlendFile:
    """Block-level view of one .blend file."""

    def __init__(self, path):
        self.path = path
        with open(path, "rb") as f:
            head = f.read(12)
            self.data = f.read()
        if len(head) < 12 or head[:7] != b"BLENDER":
            raise BlendError("%s: not a .blend file" % path)
        self.ptr_size = {b"_": 4, b"-": 8}.get(head[7:8])
        if self.ptr_size is None:
            raise BlendError("%s: bad pointer-size char %r" % (path, head[7:8]))
        self.endian = {b"v": "<", b"V": ">"}.get(head[8:9])
        if self.endian is None:
            raise BlendError("%s: bad endianness char %r" % (path, head[8:9]))
        self.version = head[9:12].decode("ascii", "replace")
        if self.data[:2] == b"\x1f\x8b":
            raise BlendError("%s: gzip-compressed .blend not supported" % path)
        if self.data[:4] == b"\x28\xb5\x2f\xfd":
            raise BlendError("%s: zstd-compressed .blend not supported" % path)
        self.blocks = []            # (code, dna_index, old_ptr, payload)
        self.by_ptr = {}
        self.dna = None
        self._read_blocks()

    def _read_blocks(self):
        bh = struct.Struct(self.endian + "4si" + ("q" if self.ptr_size == 8 else "i") + "ii")
        body = self.data
        off = 0
        while off + bh.size <= len(body):
            code, length, old, dna_idx, count = bh.unpack_from(body, off)
            code = code.rstrip(b"\x00")
            payload_off = off + bh.size
            total = length
            if length < 0 or count < 0 or payload_off + total > len(body):
                raise BlendError("%s: corrupt block at %d (%r)" % (self.path, off, code))
            payload = body[payload_off: payload_off + total]
            self.blocks.append((code, dna_idx, old, payload))
            if old:
                self.by_ptr[old] = payload
            off = payload_off + total
            if code == b"ENDB":
                break
        if not self.blocks:
            raise BlendError("%s: no blocks" % self.path)
        dna = None
        for code, _, _, payload in self.blocks:
            if code == b"DNA1":
                dna = payload
                break
        if dna is None:
            raise BlendError("%s: no DNA1 block" % self.path)
        self.dna = SDNA(dna, self.ptr_size)

    def struct_of(self, dna_idx):
        if dna_idx < 0 or dna_idx >= len(self.dna.struct_names):
            return None
        return self.dna.struct_names[dna_idx]

    def blocks_of(self, code):
        return [(idx, ptr, pl) for c, idx, ptr, pl in self.blocks if c == code]

    def resolve(self, ptr):
        return self.by_ptr.get(ptr)
