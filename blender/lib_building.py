# lib_building.py - procedural commercial-building kit for the Godot town.
#
# Conventions
# -----------
# Metres; scene unit scale 1.0; Z up in Blender (the glTF exporter converts to
# Y up).  Origin is the centre of the footprint and the lowest vertex sits at
# z = 0.  Every shopfront faces -Y.
#
# Facade coordinates
# ------------------
# A wall is described by a Fac:
#     axis    'x'  wall runs along x, normal is y   (front / back walls)
#             'y'  wall runs along y, normal is x   (side walls)
#     plane   normal coordinate of the OUTER face
#     inward  +1 / -1, direction from the outer face into the building
#     t       wall thickness
# u runs along the wall, l is depth INTO the wall (0 = outer face, t = inner
# face), v is world z.  A recessed shopfront therefore sits at l = REVEAL.
#
# Each material owns one MeshBuilder, so a joined building has exactly one
# material slot per material and one draw call per slot.
# ---------------------------------------------------------------------------

import bpy
import os
import struct
import json
import math
import random
from math import sin, cos, pi, radians

HERE = os.path.dirname(os.path.abspath(__file__))
BLEND_DIR = os.path.abspath(os.path.join(HERE, '..', 'blend'))
OUT_DIR = os.path.abspath(os.path.join(HERE, '..', 'godot', 'assets', 'buildings'))

REVEAL = 0.10
MULL_W = 0.075
FRAME_W = 0.085
GLASS_T = 0.012          # glazing slab thickness (never a zero-thickness sheet)


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(h, k=1.0):
    h = h.lstrip('#')
    if len(h) == 3:
        h = ''.join(c * 2 for c in h)
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_linear(r) * k, srgb_to_linear(g) * k,
            srgb_to_linear(b) * k, 1.0)


# name -> (hex, roughness, metallic[, alpha])
PALETTE = {
    'Brick_Red':        ('#8e4a35', 0.85, 0.0),
    'Brick_Painted':    ('#7d4f43', 0.82, 0.0),
    'Brick_Pilaster':   ('#a2533a', 0.85, 0.0),
    'Brick_Buff':       ('#b09a7c', 0.85, 0.0),
    'Stone_Lintel':     ('#cfc7b3', 0.72, 0.0),
    'Stone_Sill':       ('#c2b9a4', 0.75, 0.0),
    'Concrete':         ('#a9a59b', 0.92, 0.0),
    'Concrete_Step':    ('#b7b2a6', 0.90, 0.0),
    'Stucco_Cream':     ('#e6dcc4', 0.90, 0.0),
    'Stucco_Buff':      ('#d9caa7', 0.90, 0.0),
    'Glass_Storefront': ('#d2e6ec', 0.02, 0.0, 0.20),
    'Glass_Window':     ('#c8dce4', 0.04, 0.0, 0.18),
    'Glass_Dark':       ('#6a7e85', 0.08, 0.0, 0.50),
    'Shop_Interior':    ('#6d675b', 0.95, 0.0),
    'Shop_Backdrop':    ('#d8cfba', 0.90, 0.0),
    'Shop_Floor':       ('#b3a899', 0.86, 0.0),
    'Shop_Ceiling':     ('#e0dacb', 0.92, 0.0),
    'Shop_Prop':        ('#4e4a42', 0.80, 0.0),
    'Light_Panel':      ('#fff2d6', 0.60, 0.0),
    'Window_Trim':      ('#ece7db', 0.60, 0.0),
    'Steel_Frame':      ('#3b3f42', 0.45, 0.60),
    'Chrome_Trim':      ('#d7dbde', 0.25, 0.90),
    'Asphalt_Roof':     ('#4a4743', 0.95, 0.0),
    'Timber_Door':      ('#5c3a24', 0.70, 0.0),
    'Paint_Red':        ('#a3242b', 0.55, 0.0),
    'Paint_Teal':       ('#1c6f74', 0.55, 0.0),
    'Paint_Yellow':     ('#d9a521', 0.55, 0.0),
    'Paint_Navy':       ('#1d2f4f', 0.55, 0.0),
    'Sign_Blank':       ('#e8e2d4', 0.70, 0.0),
    'Sign_Black':       ('#1e1e20', 0.55, 0.0),
    'Awning_Fabric':    ('#7f2b25', 0.90, 0.0),
    'Metal_Railing':    ('#777c7e', 0.35, 0.85),
    'Door_Threshold':   ('#8b8b86', 0.60, 0.55),
    'Timber_Awning':    ('#6b3b2a', 0.75, 0.0),
    'Timber_Bench':     ('#a9744a', 0.72, 0.0),
    'Glass_Grocery':    ('#a9c4ce', 0.10, 0.0),
}

# Procedural masonry: (brick_colour_hex, mortar_hex, brick_w, brick_h, mortar)
BRICK_MATS = {
    'Brick_Red':      ('#8e4a35', '#9d9483', 0.215, 0.075, 0.0055),
    'Brick_Pilaster': ('#a2533a', '#a89b84', 0.215, 0.075, 0.0055),
    'Brick_Painted':  ('#7d4f43', '#95897a', 0.215, 0.075, 0.0050),
    'Brick_Buff':     ('#b09a7c', '#bdb4a1', 0.215, 0.075, 0.0055),
}

NOISE_MATS = {
    'Brick_Red': (30.0, 0.25),
    'Brick_Painted': (30.0, 0.20),
    'Brick_Pilaster': (30.0, 0.25),
    'Brick_Buff': (30.0, 0.25),
    'Stucco_Cream': (18.0, 0.10),
    'Stucco_Buff': (18.0, 0.10),
    'Asphalt_Roof': (10.0, 0.12),
    'Concrete': (14.0, 0.08),
}

_mat_cache = {}
TEX_DIR = os.path.join(OUT_DIR, 'textures')


# 4 bricks (215 mm + 10 mm joint) x 8 courses (76 mm + 10 mm joint)
BRICK_TILE = (0.86, 0.688)    # metres covered by one texture repeat


def brick_texture(name, tile_w_px=1024):
    """Generate a seamless running-bond brick tile and return its path.

    glTF cannot carry Blender's procedural nodes, so the pattern has to be
    baked to an image for the export to carry it into Godot.
    """
    import numpy as np
    col, mortar, bw, bh, mj = BRICK_MATS[name]
    os.makedirs(TEX_DIR, exist_ok=True)
    path = os.path.join(TEX_DIR, name + '_brick.png')
    if os.path.exists(path):
        return path
    tw, th = BRICK_TILE
    W = int(tile_w_px)
    H = int(round(W * th / tw))
    ppm = W / tw                      # pixels per metre, both axes
    cols, rows = 4, 8
    cw, ch = W / cols, H / rows
    rnd = random.Random(sum(ord(c) for c in name))
    base = np.array([int(col.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)],
                    dtype=float)
    mort = np.array([int(mortar.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)],
                    dtype=float)
    jitter = np.array([[rnd.uniform(-14, 14) for _ in range(3)]
                       for _ in range(cols * rows)])

    yy, xx = np.mgrid[0:H, 0:W].astype(float)
    row = (yy // ch).astype(int) % rows
    # half-brick stagger on alternate courses
    xo = (xx + np.where(row % 2 == 0, 0.0, cw * 0.5)) % W
    colidx = (xo // cw).astype(int) % cols
    lx = xo % cw
    ly = yy % ch
    jx, jy = mj * 2.4 * ppm, mj * 2.0 * ppm
    is_mortar = (lx < jx) | (ly < jy)

    shade = jitter[row * cols + colidx]                       # (H,W,3)
    grad = (0.955 + 0.10 * (ly / ch))[..., None]
    rgb = np.clip(base[None, None, :] + shade, 0, 255) * grad
    rgb = np.where(is_mortar[..., None], mort[None, None, :], rgb)
    rgba = np.dstack([rgb, np.full((H, W), 255.0)]) / 255.0

    img = bpy.data.images.new(name + '_brick', W, H, alpha=False)
    img.pixels.foreach_set(np.ascontiguousarray(rgba, dtype=np.float32).ravel())
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    return path


def brick_uv(ob, tile=BRICK_TILE):
    """Box-project UVs in world metres for every face that carries a texture.

    Only faces whose material slot points at a `*_tex` image are touched, so
    the flat-colour slots keep whatever UVs they had (they don't need any).
    """
    me = ob.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uv = me.uv_layers.active.data
    texed = {i for i, m in enumerate(me.materials)
             if m is not None and m.name.endswith('_tex')}
    if not texed:
        return
    tx, tz = tile
    for poly in me.polygons:
        if poly.material_index not in texed:
            continue
        n = poly.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if ax == 0:
                u, v = co.y, co.z
            elif ax == 1:
                u, v = co.x, co.z
            else:
                u, v = co.x, co.y
            uv[li].uv = (u / tx, v / tz)


def brick_image_material(name):
    """Principled material driven by the baked brick texture."""
    key = name + '_tex'
    if key in _mat_cache:
        return _mat_cache[key]
    path = brick_texture(name)
    m = bpy.data.materials.new(key)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(path, check_existing=True)
    tex.interpolation = 'Smart'
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.88
    _mat_cache[key] = m
    return m


def mat(name):
    if name in _mat_cache:
        return _mat_cache[name]
    if name not in PALETTE:
        raise KeyError('unknown material ' + name)
    entry = PALETTE[name]
    hexs, rough, metal = entry[:3]
    alpha = entry[3] if len(entry) > 3 else 1.0
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = hex_rgba(hexs)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if alpha < 1.0:
        # Real transparency, so the lit interior behind each pane is
        # visible from the street instead of reading as a frosted panel.
        bsdf.inputs['Alpha'].default_value = alpha
        m.blend_method = 'BLEND'
        m.show_transparent_back = False
        m.use_backface_culling = False
    if name == 'Light_Panel':
        bsdf.inputs['Emission Color'].default_value = hex_rgba('#ffe7bd')
        bsdf.inputs['Emission Strength'].default_value = 14.0
    if name in BRICK_MATS:
        # Running-bond brick in a real shader: mortar joints, half-brick
        # stagger and per-brick colour variation.  Painting course lines as
        # geometry reads as pinstripes, and costs triangles on top.
        col, mortar, bw, bh, mj = BRICK_MATS[name]
        nt = m.node_tree
        tc = nt.nodes.new('ShaderNodeTexCoord')
        br = nt.nodes.new('ShaderNodeTexBrick')
        br.offset = 0.5
        br.offset_frequency = 2
        br.squash = 1.0
        br.inputs['Color1'].default_value = hex_rgba(col)
        br.inputs['Color2'].default_value = hex_rgba(col, 0.82)
        br.inputs['Mortar'].default_value = hex_rgba(mortar)
        br.inputs['Scale'].default_value = 1.0
        br.inputs['Mortar Size'].default_value = mj
        br.inputs['Mortar Smooth'].default_value = 0.35
        br.inputs['Bias'].default_value = 0.0
        br.inputs['Brick Width'].default_value = bw
        br.inputs['Row Height'].default_value = bh
        nt.links.new(tc.outputs['Object'], br.inputs['Vector'])
        nt.links.new(br.outputs['Color'], bsdf.inputs['Base Color'])
        # bump from the same pattern so the mortar reads in raking light
        bmp = nt.nodes.new('ShaderNodeBump')
        bmp.inputs['Strength'].default_value = 0.30
        bmp.inputs['Distance'].default_value = 0.012
        nt.links.new(br.outputs['Fac'], bmp.inputs['Height'])
        nt.links.new(bmp.outputs['Normal'], bsdf.inputs['Normal'])
        m.diffuse_color = hex_rgba(col)
        _mat_cache[name] = m
        return m
    if name in NOISE_MATS:
        nt = m.node_tree
        sc, strength = NOISE_MATS[name]
        tc = nt.nodes.new('ShaderNodeTexCoord')
        nz = nt.nodes.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = sc
        nz.inputs['Detail'].default_value = 8.0
        bmp = nt.nodes.new('ShaderNodeBump')
        bmp.inputs['Strength'].default_value = strength
        bmp.inputs['Distance'].default_value = 0.02
        nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
        nt.links.new(nz.outputs['Fac'], bmp.inputs['Height'])
        nt.links.new(bmp.outputs['Normal'], bsdf.inputs['Normal'])
    m.diffuse_color = hex_rgba(hexs)
    _mat_cache[name] = m
    return m


# ---------------------------------------------------------------------------
# mesh builder
# ---------------------------------------------------------------------------
FACES = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
         (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]


class MB:
    """Accumulate geometry for one material slot.

    `double=True` emits every quad twice with opposite winding, used for
    glazing and thin sign panels so they read from both sides.
    """

    def __init__(self, name, double=False):
        self.name = name
        self.double = double
        self.v = []
        self.f = []

    def quad(self, a, b, c, d):
        i = len(self.v)
        self.v.extend((a, b, c, d))
        self.f.append((i, i + 1, i + 2, i + 3))
        if self.double:
            self.f.append((i + 3, i + 2, i + 1, i))

    def tri(self, a, b, c):
        i = len(self.v)
        self.v.extend((a, b, c))
        self.f.append((i, i + 1, i + 2))
        if self.double:
            self.f.append((i + 2, i + 1, i))

    def box(self, x0, y0, z0, x1, y1, z1):
        x0, x1 = (x0, x1) if x0 <= x1 else (x1, x0)
        y0, y1 = (y0, y1) if y0 <= y1 else (y1, y0)
        z0, z1 = (z0, z1) if z0 <= z1 else (z1, z0)
        i = len(self.v)
        self.v.extend([
            (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
            (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)])
        for q in FACES:
            self.f.append(tuple(i + k for k in q))
            if self.double:
                self.f.append(tuple(i + k for k in reversed(q)))

    def curve(self, pts, r, n=6):
        for k in range(len(pts) - 1):
            self._segment(pts[k], pts[k + 1], r, n)

    def _segment(self, p0, p1, r, n):
        from mathutils import Vector
        p0 = Vector(p0)
        p1 = Vector(p1)
        ax = p1 - p0
        if ax.length < 1e-6:
            return
        q = Vector((0, 0, 1)).rotation_difference(ax.normalized())
        base = len(self.v)
        for end in (p0, p1):
            for i in range(n):
                a = 2 * pi * i / n
                off = q @ Vector((cos(a) * r, sin(a) * r, 0))
                self.v.append(tuple(end + off))
        for i in range(n):
            j = (i + 1) % n
            a, b2 = base + i, base + j
            c, d = base + n + j, base + n + i
            self.f.append((a, b2, c, d))

    def build(self, name):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        me.validate(verbose=False)
        me.update()
        ob = bpy.data.objects.new(name, me)
        ob.data.materials.append(mat(self.name))
        bpy.context.scene.collection.objects.link(ob)
        return ob


def triangulate(prof):
    """Ear clipping; prof is a list of (u, v)."""
    n = len(prof)
    if n < 3:
        return []
    area = 0.0
    for i in range(n):
        x0, y0 = prof[i]
        x1, y1 = prof[(i + 1) % n]
        area += x0 * y1 - x1 * y0
    idx = list(range(n))
    if area < 0:
        idx.reverse()

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    def inside(p, a, b, c):
        d1, d2, d3 = cross(a, b, p), cross(b, c, p), cross(c, a, p)
        neg = d1 < -1e-9 or d2 < -1e-9 or d3 < -1e-9
        pos = d1 > 1e-9 or d2 > 1e-9 or d3 > 1e-9
        return not (neg and pos)

    tris = []
    guard = 0
    while len(idx) > 3 and guard < 5000:
        guard += 1
        m = len(idx)
        done = False
        for k in range(m):
            i0, i1, i2 = idx[(k - 1) % m], idx[k], idx[(k + 1) % m]
            a, b, c = prof[i0], prof[i1], prof[i2]
            if cross(a, b, c) <= 1e-9:
                continue
            ok = True
            for j in idx:
                if j in (i0, i1, i2):
                    continue
                if inside(prof[j], a, b, c):
                    ok = False
                    break
            if ok:
                tris.append((a, b, c))
                idx.pop(k)
                done = True
                break
        if not done:
            break
    if len(idx) == 3:
        tris.append((prof[idx[0]], prof[idx[1]], prof[idx[2]]))
    return tris


# ---------------------------------------------------------------------------
# facades with openings
# ---------------------------------------------------------------------------
class Fac:
    """One wall plane.

    axis 'x': wall along x at y=plane, u is x.
    axis 'y': wall along y at x=plane, u is y.
    inward is +1/-1: the direction the wall mass continues in.
    l is measured from the OUTER face (l=0) into the wall.
    """

    def __init__(self, axis, plane, inward, t=0.30):
        self.axis = axis
        self.plane = plane
        self.inward = inward
        self.t = t

    def pt(self, u, l, v):
        c = self.plane + self.inward * l
        return (u, c, v) if self.axis == 'x' else (c, u, v)

    def rect(self, b, u0, u1, l0, l1, v0, v1):
        """Axis-aligned box from facade rect (u0..u1, v0..v1) extruded l*."""
        a = self.plane + self.inward * l0
        c = self.plane + self.inward * l1
        if self.axis == 'x':
            b.box(u0, a, v0, u1, c, v1)
        else:
            b.box(a, u0, v0, c, u1, v1)

    def wall(self, b, u0, u1, v0, v1, ops, l0=0.0, l1=None):
        """Solid wall with rectangular holes [(uA,uB,vA,vB), ...].

        Openings may overlap in u as long as they do not overlap in area
        (a shopfront below, sash windows above, a door inside a shopfront
        bay).  The wall is decomposed on the grid formed by all opening
        edges, which keeps every emitted box disjoint 鈥?overlapping
        coplanar boxes are what produced z-fighting black patches.
        """
        l1 = self.t if l1 is None else l1
        if not ops:
            self.rect(b, u0, u1, l0, l1, v0, v1)
            return
        eps = 1e-6
        us = {u0, u1}
        vs = {v0, v1}
        for (uA, uB, vA, vB) in ops:
            us.add(min(max(uA, u0), u1))
            us.add(min(max(uB, u0), u1))
            vs.add(min(max(vA, v0), v1))
            vs.add(min(max(vB, v0), v1))
        us = sorted(us)
        vs = sorted(vs)
        for i in range(len(us) - 1):
            a, c = us[i], us[i + 1]
            if c - a < eps:
                continue
            for j in range(len(vs) - 1):
                lo, hi = vs[j], vs[j + 1]
                if hi - lo < eps:
                    continue
                uc, vc = (a + c) / 2, (lo + hi) / 2
                if any(o[0] - eps <= uc <= o[1] + eps and
                       o[2] - eps <= vc <= o[3] + eps for o in ops):
                    continue
                self.rect(b, a, c, l0, l1, lo, hi)

    # -- facade-local details ------------------------------------------------
    def glass(self, b, u0, u1, v0, v1, l=REVEAL, t=GLASS_T):
        """A real pane: a thin slab, not a zero-thickness sheet.

        Coincident double-sided quads are what made every window render
        black 鈥?in Cycles each face shadows its own twin, so the surface
        sees 100% occlusion.  A slab has outward normals on both sides
        and shades correctly from either direction.
        """
        self.rect(b, u0, u1, l, l + t, v0, v1)

    def pane(self, b, u0, u1, v0, v1, l=REVEAL, t=GLASS_T):
        """Glazing that is visible from both sides (shop windows, screens)."""
        self.glass(b, u0, u1, v0, v1, l, t)

    def frame_strip(self, b, u0, u1, v0, v1, l=REVEAL, d=0.06):
        self.rect(b, u0, u1, l - d * 0.35, l + d * 0.65, v0, v1)

    def shop_glass(self, b_glass, b_frame, u0, u1, v0, v1, mulls=2,
                   fw=FRAME_W, l=REVEAL, transom=True):
        """Plate glass opening: recessed pane + perimeter + mullions."""
        self.frame_strip(b_frame, u0, u0 + fw, v0, v1, l)
        self.frame_strip(b_frame, u1 - fw, u1, v0, v1, l)
        self.frame_strip(b_frame, u0, u1, v1 - fw, v1, l)
        self.frame_strip(b_frame, u0, u1, v0, v0 + 0.06, l)
        iw = u1 - u0 - 2 * fw
        for i in range(mulls):
            u = u0 + fw + iw * (i + 1) / (mulls + 1)
            self.frame_strip(b_frame, u - MULL_W / 2, u + MULL_W / 2, v0, v1, l)
        if transom and v1 - v0 > 1.7:
            tv = v1 - 0.62
            self.frame_strip(b_frame, u0 + fw, u1 - fw, tv - 0.032, tv + 0.032, l)
        self.pane(b_glass, u0 + fw * 0.45, u1 - fw * 0.45, v0 + 0.05,
                  v1 - 0.05, l + 0.012)
        # outer recess reveal: thin sill + head trim in stone
        self.rect(b_frame, u0 - 0.05, u1 + 0.05, -0.01, 0.11, v0 - 0.10, v0 - 0.02)

    def window(self, b_glass, b_trim, b_sash, u0, u1, v0, v1, mulls=1,
               casing=0.075, l=0.14, sill=True):
        """Cased sash window, glass l metres behind the outer face."""
        self.rect(b_trim, u0, u0 + casing, 0, l + 0.02, v0, v1)
        self.rect(b_trim, u1 - casing, u1, 0, l + 0.02, v0, v1)
        self.rect(b_trim, u0, u1, 0, l + 0.02, v1 - casing, v1 + 0.05)
        self.rect(b_trim, u0, u1, 0, l + 0.02, v0, v0 + casing)
        self.glass(b_glass, u0 + casing, u1 - casing, v0 + casing,
                   v1 - casing, l)
        iw = u1 - u0 - 2 * casing
        ih = v1 - v0 - 2 * casing
        for i in range(mulls):
            u = u0 + casing + iw * (i + 1) / (mulls + 1)
            self.rect(b_sash, u - 0.022, u + 0.022, l - 0.02, l + 0.01,
                      v0 + casing, v1 - casing)
        zm = v0 + casing + ih * 0.52
        self.rect(b_sash, u0 + casing, u1 - casing, l - 0.02, l + 0.01,
                  zm - 0.032, zm + 0.032)
        if sill:
            self.rect(b_trim, u0 - 0.08, u1 + 0.08, -0.06, 0.14, v0 - 0.09, v0 - 0.01)
            self.rect(b_trim, u0 - 0.05, u1 + 0.05, -0.02, 0.10, v0 - 0.16, v0 - 0.09)

    def door(self, b_glass, b_trim, b_leaf, b_metal, u0, u1, h, l=REVEAL,
             push_bar=1.05, threshold=True):
        """Recessed glass entry door occupying (u0..u1, 0..h)."""
        fw = 0.085
        self.rect(b_trim, u0 - fw, u0, 0, l + 0.16, 0, h + fw)
        self.rect(b_trim, u1, u1 + fw, 0, l + 0.16, 0, h + fw)
        self.rect(b_trim, u0 - fw, u1 + fw, 0, l + 0.16, h, h + 0.12)
        # Leaf: a stile-and-rail frame with a glazed centre, not a solid
        # panel.  A solid leaf is the first thing you see through the
        # entrance, so every door in the row read as a black rectangle.
        L = l + 0.12
        st = 0.12                       # stile width
        top = 0.16                      # top rail
        bot = 0.72                      # bottom rail
        for (ua, ub) in ((u0 + 0.01, u0 + 0.01 + st),
                         (u1 - 0.01 - st, u1 - 0.01)):
            self.rect(b_leaf, ua, ub, L, L + 0.055, 0.02, h)
        self.rect(b_leaf, u0 + 0.01 + st, u1 - 0.01 - st, L, L + 0.055,
                  0.02, bot)
        self.rect(b_leaf, u0 + 0.01 + st, u1 - 0.01 - st, L, L + 0.055,
                  h - top, h)
        self.glass(b_glass, u0 + 0.01 + st, u1 - 0.01 - st, bot, h - top,
                   L + 0.020)
        # glazing beads around the pane
        self.rect(b_metal, u0 + 0.01 + st - 0.012, u0 + 0.01 + st + 0.012,
                  L + 0.010, L + 0.032, bot, h - top)
        self.rect(b_metal, u1 - 0.01 - st - 0.012, u1 - 0.01 - st + 0.012,
                  L + 0.010, L + 0.032, bot, h - top)
        self.rect(b_metal, u0 + 0.01 + st, u1 - 0.01 - st, L + 0.010,
                  L + 0.032, bot - 0.012, bot + 0.012)
        self.rect(b_metal, u0 + 0.01 + st, u1 - 0.01 - st, L + 0.010,
                  L + 0.032, h - top - 0.012, h - top + 0.012)
        self.rect(b_metal, u0 + 0.12, u1 - 0.12, L + 0.06, L + 0.10,
                  push_bar, push_bar + 0.045)
        if threshold:
            self.rect(b_metal, u0 - fw, u1 + fw, -0.02, l + 0.16, 0.0, 0.045)

    def lintel(self, b, u0, u1, v, h=0.16, out=0.035, l=0.0, t=0.34):
        self.rect(b, u0, u1, l - out, l + t, v, v + h)

    def band(self, b, u0, u1, v0, v1, out=0.06, l=0.0, t=0.30):
        self.rect(b, u0, u1, l - out, l + t, v0, v1)


# ---------------------------------------------------------------------------
# scene helpers
# ---------------------------------------------------------------------------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.scale_length = 1.0
    sc.unit_settings.length_unit = 'METERS'


def join_as(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    main = objs[0]
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = main
    bpy.ops.object.join()
    main.name = name
    main.data.name = name + '_mesh'
    bpy.context.view_layer.objects.active = main
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return main


def measure(ob):
    me = ob.data
    me.calc_loop_triangles()
    tris = len(me.loop_triangles)
    mn = [1e9, 1e9, 1e9]
    mx = [-1e9, -1e9, -1e9]
    for v in me.vertices:
        for i in range(3):
            mn[i] = min(mn[i], v.co[i])
            mx[i] = max(mx[i], v.co[i])
    return len(me.vertices), tris, mn, mx, [m.name for m in me.materials]


def export(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    path = os.path.join(OUT_DIR, name + '.glb')
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True,
        export_apply=True, export_yup=True)
    return path


# ---------------------------------------------------------------------------
# compound pieces
# ---------------------------------------------------------------------------
def roof_deck(b, x0, x1, y0, y1, zdeck, inset=0.30, th=0.16):
    b.box(x0 + inset, y0 + inset, zdeck - th,
          x1 - inset, y1 - inset, zdeck)


def cornice(b, x0, x1, y0, y1, z, depth=0.30, h=0.26, over=0.14):
    """Two-step projecting cornice on all four sides of the body rectangle."""
    b.box(x0 - over, y0 - over, z, x1 + over, y0 + depth, z + h * 0.55)
    b.box(x0 - over, y1 - depth, z, x1 + over, y1 + over, z + h * 0.55)
    b.box(x0 - over, y0 + depth, z, x0 + depth, y1 - depth, z + h * 0.55)
    b.box(x1 - depth, y0 + depth, z, x1 + over, y1 - depth, z + h * 0.55)
    o2 = over + 0.02
    b.box(x0 - o2, y0 - o2, z + h * 0.55,
          x1 + o2, y0 + depth - 0.05, z + h)
    b.box(x0 - o2, y1 - depth + 0.05, z + h * 0.55,
          x1 + o2, y1 + o2, z + h)
    b.box(x0 - o2, y0 + depth - 0.05, z + h * 0.55,
          x0 + depth - 0.05, y1 - depth + 0.05, z + h)
    b.box(x1 - depth + 0.05, y0 + depth - 0.05, z + h * 0.55,
          x1 + o2, y1 - depth + 0.05, z + h)


def dentils(b, axis, plane, out, u0, u1, z, step=0.30, size=0.10, depth=0.09):
    """A row of small projecting blocks, the classic cornice dentil course."""
    n = max(2, int((u1 - u0) / step))
    for i in range(n):
        u = u0 + (u1 - u0) * (i + 0.5) / n
        l0 = -abs(out)
        if axis == 'x':
            b.box(u - size / 2, plane + l0, z, u + size / 2,
                  plane + 0.02, z + 0.11)
        else:
            b.box(plane + l0, u - size / 2, z, plane + 0.02,
                  u + size / 2, z + 0.11)


def awning(b_fabric, b_edge, plane, u0, u1, ztop, proj=1.2, drop=0.55,
           thick=0.06):
    """Sloping fabric awning off a -Y facade; `plane` is the wall's y."""
    y1 = plane - proj
    zb = ztop - drop
    t = thick
    b_fabric.quad((u0, plane, ztop), (u1, plane, ztop),
                  (u1, y1, zb), (u0, y1, zb))
    b_fabric.quad((u0, y1, zb - t), (u1, y1, zb - t),
                  (u1, plane, ztop - t), (u0, plane, ztop - t))
    b_fabric.quad((u0, y1, zb), (u0, plane, ztop),
                  (u0, plane, ztop - t), (u0, y1, zb - t))
    b_fabric.quad((u1, plane, ztop), (u1, y1, zb),
                  (u1, y1, zb - t), (u1, plane, ztop - t))
    # fascia board on the outer edge
    b_edge.box(u0 - 0.04, y1 - 0.07, zb - 0.17, u1 + 0.04, y1 + 0.03, zb + 0.02)
    # side valances
    b_edge.box(u0 - 0.02, y1, zb - 0.14, u0 + 0.04, plane, zb)
    b_edge.box(u1 - 0.04, y1, zb - 0.14, u1 + 0.02, plane, zb)
    # wall fixing bar
    b_edge.box(u0, plane - 0.05, ztop - 0.05, u1, plane + 0.01, ztop + 0.06)
    # tie rods back to the wall: the give-away of a real shop awning
    span = (u1 - u0) / 6.0
    for k in range(1, 6):
        x = u0 + span * k
        b_edge.curve([(x, plane + 0.01, ztop + 0.55),
                      (x, plane - proj * 0.55, ztop - drop * 0.55 + 0.05)],
                     0.013, n=4)


def arc_shell(b, cx, cy, r_out, t, z0, z1, a0, a1, n):
    """Solid curved wall segment: outer + inner + top + end faces."""
    def P(rad, ang, z):
        return (cx + rad * cos(ang), cy + rad * sin(ang), z)

    ri = r_out - t
    for i in range(n):
        a = a0 + (a1 - a0) * i / n
        c = a0 + (a1 - a0) * (i + 1) / n
        o1, o2 = P(r_out, a, z0), P(r_out, c, z0)
        i1, i2 = P(ri, a, z0), P(ri, c, z0)
        o1h, o2h = P(r_out, a, z1), P(r_out, c, z1)
        i1h, i2h = P(ri, a, z1), P(ri, c, z1)
        b.quad(o1, o2, o2h, o1h)
        b.quad(i1, i1h, i2h, i2)
        b.quad(o1h, o2h, i2h, i1h)
        if i == 0:
            b.quad(o1, o1h, i1h, i1)
        if i == n - 1:
            b.quad(o2, i2, i2h, o2h)


def arc_disc(b, cx, cy, r, z0, z1, a0, a1, n):
    """A solid pie slice: the floor / ceiling of a round or canted bay."""
    def P(rad, ang, z):
        return (cx + rad * cos(ang), cy + rad * sin(ang), z)

    for i in range(n):
        a = a0 + (a1 - a0) * i / n
        c = a0 + (a1 - a0) * (i + 1) / n
        lo1, lo2 = P(r, a, z0), P(r, c, z0)
        hi1, hi2 = P(r, a, z1), P(r, c, z1)
        # z0 face points up, z1 face points down (both windings)
        b.tri((cx, cy, z0), lo1, lo2)
        b.tri((cx, cy, z1), hi2, hi1)
        # curved rim of the slice
        b.quad(lo1, lo2, hi2, hi1)


def arc_pane(b, cx, cy, r, z0, z1, a0, a1, n):
    """Glazing on a curved bay, built as a thin slab of real thickness.

    Two coincident quads with opposite windings were used before; in Cycles
    they occlude each other completely and the bay renders black.
    """
    arc_shell(b, cx, cy, r + GLASS_T, GLASS_T, z0, z1, a0, a1, n)


def arc_bar(b, cx, cy, rad0, rad1, z0, z1, ang, halfw, n=1):
    """A radial mullion / chrome band post on a curved bay."""
    def P(rad, a, z):
        return (cx + rad * cos(a), cy + rad * sin(a), z)

    a0, a1 = ang - halfw, ang + halfw
    o1, o2 = P(rad1, a0, z0), P(rad1, a1, z0)
    i1, i2 = P(rad0, a0, z0), P(rad0, a1, z0)
    o1h, o2h = P(rad1, a0, z1), P(rad1, a1, z1)
    i1h, i2h = P(rad0, a0, z1), P(rad0, a1, z1)
    b.quad(o1, o2, o2h, o1h)
    b.quad(i1, i1h, i2h, i2)
    b.quad(o1h, o2h, i2h, i1h)
    b.quad(o1, o1h, i1h, i1)
    b.quad(o2, i2, i2h, o2h)


def shop_interior(b_floor, b_wall, b_ceil, b_light, x0, x1, y0, y1,
                  z_top, light_rows=2, light_cols=4, back=True, props=()):
    """Fit out the cavity inside the wall shell as a lit sales floor.

    The shell's own inner faces serve as the room walls, so this only adds a
    floor, a ceiling and emissive strip lights.  Without it the enclosure is
    completely unlit and every pane renders as a black hole.

    `props` is a list of (material builder, x0, x1, y0, y1, z0, z1) boxes --
    counters, display tables, racks -- so the view through the glass has
    something in it.
    """
    b_floor.box(x0, y0, 0.0, x1, y1, 0.035)
    b_ceil.box(x0, y0, z_top - 0.045, x1, y1, z_top)
    # a back wall just inside the rear wall closes the room, so no stray
    # daylight leaks in behind the display
    if back:
        b_wall.box(x0, y1 - 0.10, 0.0, x1, y1, z_top)
    for r in range(light_rows):
        # first row sits close to the glass; a row set back by half the
        # depth leaves the window zone in shadow, which reads as a black
        # band along the bottom of every pane
        yy = y0 + (y1 - y0) * (r + 0.42) / light_rows
        for c in range(light_cols):
            a = x0 + (x1 - x0) * (c + 0.14) / light_cols
            d = x0 + (x1 - x0) * (c + 0.86) / light_cols
            b_light.box(a, yy - 0.17, z_top - 0.10, d, yy + 0.17,
                        z_top - 0.050)
    for (mb, px0, px1, py0, py1, pz0, pz1) in props:
        mb.box(px0, py0, pz0, px1, py1, pz1)


def ribbon_window(glass_b, frame_b, trim_b, F, u0, u1, v0, v1, mulls=4,
                  fw=0.06, base_band=True):
    """A continuous window band along one flat facade."""
    F.rect(trim_b, u0 - 0.03, u1 + 0.03, -0.04, 0.10, v0 - 0.08, v0)
    F.rect(trim_b, u0 - 0.03, u1 + 0.03, -0.04, 0.10, v1, v1 + 0.08)
    F.rect(frame_b, u0, u1, 0.015, 0.105, v0, v0 + fw)
    F.rect(frame_b, u0, u1, 0.015, 0.105, v1 - fw, v1)
    F.rect(frame_b, u0, u0 + fw, 0.015, 0.105, v0, v1)
    F.rect(frame_b, u1 - fw, u1, 0.015, 0.105, v0, v1)
    for i in range(mulls):
        u = u0 + fw + (u1 - u0 - 2 * fw) * (i + 1) / (mulls + 1)
        F.rect(frame_b, u - 0.03, u + 0.03, 0.02, 0.11, v0, v1)
    F.pane(glass_b, u0 + fw, u1 - fw, v0 + fw, v1 - fw, 0.10)
    if base_band:
        F.rect(trim_b, u0, u1, -0.05, 0.10, v0 - 0.16, v0 - 0.08)

# @@END@@

