"""
build_room.py — rebuild a Stranger Things room from the extracted plan data as
a shaded Blender scene, and render two views for side-by-side comparison with
the original sprite.

    blender -b -P build_room.py -- --location Arcade --room 0 --out <dir>

Everything in the plan comes from web/assets/floorplans.json, decoded from the
game's own top-down room sprites:

    grid     RLE of walkable floor cells
    walls    RLE of structural wall cells
    objects  per-cell palette index of furniture (0 = floor)
    palette  the colours the sprite actually uses
    floorColor the measured average floor tone

So the layout is a reconstruction, not an invention. The modelling work is
turning each furniture footprint — a flat blob of colour in the sprite — into
something with a silhouette: a row of cabinets becomes a row of cabinets with
marquees and screens, an L of brown becomes a counter with a top and a kick
recess, a wide low blob becomes a sofa with cushions and arms.

Outputs into --out:
    <loc>_<room>_top.png    orthographic plan view, framed like the sprite
    <loc>_<room>_hero.png   eye-level interior view
    <loc>_<room>.blend      the scene
"""

import bpy
import json
import math
import os
import sys
from mathutils import Vector, Matrix

DEFAULTS = {
    'plan': 'C:/Users/pc/gta-web/web/assets/floorplans.json',
    'location': 'Arcade',
    'room': 0,
    'out': 'C:/Users/pc/gta-web/renders',
    'samples': 48,
    'width': 1400,
    'height': 788,
    'cell': 0.42,
    'wallh': 3.0,
    'hero': 1,
}


def parse_args():
    argv = sys.argv
    argv = argv[argv.index('--') + 1:] if '--' in argv else []
    a = dict(DEFAULTS)
    i = 0
    while i < len(argv):
        key = argv[i].lstrip('-')
        val = argv[i + 1]
        i += 2
        if key in ('samples', 'width', 'height', 'room', 'hero'):
            a[key] = int(val)
        elif key in ('cell', 'wallh'):
            a[key] = float(val)
        else:
            a[key] = val
    return a


# ---------------------------------------------------------------------------
# plan decoding
# ---------------------------------------------------------------------------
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


def load_room(plan_path, location, room_idx):
    with open(plan_path, 'r', encoding='utf-8') as f:
        plans = json.load(f)
    loc = next(p for p in plans if p['location'].lower() == location.lower())
    room = loc['rooms'][room_idx]
    walk = decode_rle(room['grid'], room['gw'])
    wall = decode_rle(room['walls'], room['gw'])
    obj = []
    for row in room['objects']:
        vals = [int(v) for v in row.split(',')]
        vals = vals[:room['gw']]
        vals += [0] * (room['gw'] - len(vals))
        obj.append(vals)
    return loc, room, walk, wall, obj


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
def reset_scene(samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 5
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 2
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.render.film_transparent = False
    return scene


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_rgba(h, k=1.0):
    h = h.lstrip('#')
    if len(h) == 3:
        h = ''.join(c * 2 for c in h)
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_linear(r) * k, srgb_to_linear(g) * k, srgb_to_linear(b) * k, 1.0)


def mix(a, b, t):
    return tuple(a[i] * (1 - t) + b[i] * t for i in range(3)) + (1.0,)


_mat_cache = {}


def material(name, base, rough=0.7, metal=0.0, noise=0.0, bump=0.0,
             emission=None, emission_strength=0.0, coat=0.0):
    key = (name, tuple(round(c, 4) for c in base), rough, metal, noise, bump,
           None if emission is None else tuple(round(c, 4) for c in emission),
           emission_strength, coat)
    if key in _mat_cache:
        return _mat_cache[key]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = base
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if 'Coat Weight' in bsdf.inputs:
        bsdf.inputs['Coat Weight'].default_value = coat
    if emission is not None:
        bsdf.inputs['Emission Color'].default_value = emission
        bsdf.inputs['Emission Strength'].default_value = emission_strength

    if noise > 0.0:
        tc = nt.nodes.new('ShaderNodeTexCoord')
        nz = nt.nodes.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = noise
        nz.inputs['Detail'].default_value = 6.0
        tc.outputs['Object']
        nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
        bmp = nt.nodes.new('ShaderNodeBump')
        bmp.inputs['Strength'].default_value = bump
        bmp.inputs['Distance'].default_value = 0.01
        nt.links.new(nz.outputs['Fac'], bmp.inputs['Height'])
        nt.links.new(bmp.outputs['Normal'], bsdf.inputs['Normal'])

    _mat_cache[key] = mat
    return mat


BOX_FACES = [
    (0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
    (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7),
]


def box_verts(x0, y0, z0, x1, y1, z1):
    return [
        (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
        (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1),
    ]


class Batch:
    """Accumulate boxes into one mesh object: one material, one draw call."""

    def __init__(self, name, mat, bevel=0.0, collection=None, rot=None, offset=None):
        self.name = name
        self.mat = mat
        self.bevel = bevel
        self.collection = collection
        self.rot = rot
        self.offset = offset or Vector((0, 0, 0))
        self.verts = []
        self.faces = []

    def add_box(self, x0, y0, z0, x1, y1, z1):
        base = len(self.verts)
        pts = box_verts(x0, y0, z0, x1, y1, z1)
        if self.rot is not None:
            pts = [tuple(self.rot @ Vector(p) + self.offset) for p in pts]
        else:
            pts = [tuple(Vector(p) + self.offset) for p in pts]
        self.verts.extend(pts)
        for f in BOX_FACES:
            self.faces.append(tuple(base + i for i in f))

    def build(self):
        if not self.faces:
            return None
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(self.verts, [], self.faces)
        me.validate()
        me.update()
        ob = bpy.data.objects.new(self.name, me)
        ob.data.materials.append(self.mat)
        (self.collection or bpy.context.scene.collection).objects.link(ob)
        if self.bevel > 0.0:
            b = ob.modifiers.new('bevel', 'BEVEL')
            b.width = self.bevel
            b.segments = 2
            b.limit_method = 'ANGLE'
            b.angle_limit = math.radians(40)
        return ob


# ---------------------------------------------------------------------------
# furniture pieces — local space, origin at the footprint centre, +z up
# ---------------------------------------------------------------------------
# Upright arcade cabinet proportions, in metres. A cabinet is 1.83 m tall:
# kick 0.00-0.14, coin door 0.14-0.88, control deck 0.88-1.00, screen
# 1.00-1.52, marquee 1.52-1.76, cap 1.76-1.83. The deck and screen both
# overhang the body, which is what gives the silhouette its stepped front.
CAB_H = 1.83
CAB_FRONT = -1.0        # local -y is the front, i.e. away from the wall


def arcade_cabinet(batch, w, d):
    w = max(0.56, min(w, 0.78))
    d = max(0.56, min(d, 0.78))
    fy, by = -d / 2, d / 2          # front / back faces in local y
    batch.add_box(-w / 2, fy + 0.10, 0.00, w / 2, by, 0.14)              # kick
    batch.add_box(-w / 2, fy + 0.02, 0.14, w / 2, by, 0.88)              # coin door
    batch.add_box(-w / 2 - 0.03, fy - 0.13, 0.88, w / 2 + 0.03, fy + 0.22, 1.00)  # deck
    batch.add_box(-w / 2, fy + 0.02, 1.00, w / 2, by, 1.52)              # screen box
    batch.add_box(-w / 2 - 0.02, fy - 0.05, 1.52, w / 2 + 0.02, fy + 0.10, 1.76)  # marquee
    batch.add_box(-w / 2, fy + 0.02, 1.76, w / 2, by, CAB_H)             # cap


def arcade_screen(batch, w, d):
    w = max(0.56, min(w, 0.78))
    d = max(0.56, min(d, 0.78))
    fy = -d / 2
    batch.add_box(-w / 2 + 0.055, fy - 0.005, 1.055,
                  w / 2 - 0.055, fy + 0.02, 1.465)


def arcade_marquee(batch, w, d):
    w = max(0.56, min(w, 0.78))
    d = max(0.56, min(d, 0.78))
    fy = -d / 2
    batch.add_box(-w / 2 + 0.03, fy - 0.062, 1.545,
                  w / 2 - 0.03, fy - 0.038, 1.735)


def arcade_controls(batch, w, d):
    """Stick + buttons on the deck, so the machine reads as playable."""
    w = max(0.56, min(w, 0.78))
    d = max(0.56, min(d, 0.78))
    fy = -d / 2
    batch.add_box(-w / 2 + 0.10, fy - 0.06, 1.00, -w / 2 + 0.16, fy + 0.0, 1.10)
    for i in range(3):
        x = w / 2 - 0.26 + i * 0.07
        batch.add_box(x, fy - 0.05, 1.00, x + 0.045, fy + 0.0, 1.035)


def counter(batch, w, d, h, top_mat=None, top_batch=None):
    o = 0.035
    batch.add_box(-w / 2 + 0.02, -d / 2 + 0.02, 0.08, w / 2 - 0.02, d / 2 - 0.02, h - 0.06)
    batch.add_box(-w / 2 + 0.02, -d / 2 + 0.02, 0, w / 2 - 0.02, -d / 2 + 0.09, 0.08)
    if top_batch is not None:
        top_batch.add_box(-w / 2 - o, -d / 2 - o, h - 0.055, w / 2 + o, d / 2 + o, h)


def shelving(batch, w, d, h, tiers=4):
    s = 0.035
    batch.add_box(-w / 2, -d / 2, 0, -w / 2 + s, d / 2, h)
    batch.add_box(w / 2 - s, -d / 2, 0, w / 2, d / 2, h)
    batch.add_box(-w / 2, d / 2 - 0.025, 0, w / 2, d / 2, h)
    for i in range(tiers + 1):
        z = h * i / tiers
        batch.add_box(-w / 2, -d / 2, max(0.0, z - 0.016), w / 2, d / 2, z + 0.016)


def table_top(batch, w, d, h):
    batch.add_box(-w / 2, -d / 2, h - 0.045, w / 2, d / 2, h)


def table_legs(batch, w, d, h):
    leg = 0.055
    for sx in (-1, 1):
        for sy in (-1, 1):
            x = sx * (w / 2 - leg - 0.03)
            y = sy * (d / 2 - leg - 0.03)
            batch.add_box(x - leg / 2, y - leg / 2, 0, x + leg / 2, y + leg / 2, h - 0.045)
    batch.add_box(-w / 2 + 0.06, -d / 2 + 0.06, h - 0.12, w / 2 - 0.06, d / 2 - 0.06, h - 0.045)


def chair(batch, w, d):
    seat = 0.45
    leg = 0.036
    batch.add_box(-w / 2, -d / 2, seat, w / 2, d / 2, seat + 0.05)
    batch.add_box(-w / 2, d / 2 - 0.05, seat + 0.05, w / 2, d / 2, 0.92)
    for sx in (-1, 1):
        for sy in (-1, 1):
            x = sx * (w / 2 - leg)
            y = sy * (d / 2 - leg)
            batch.add_box(x - leg / 2, y - leg / 2, 0, x + leg / 2, y + leg / 2, seat)


def sofa(batch, w, d):
    arm = min(0.17, w * 0.12)
    seat = 0.42
    batch.add_box(-w / 2, -d / 2, 0.08, w / 2, d / 2, seat)
    batch.add_box(-w / 2, d / 2 - 0.19, seat, w / 2, d / 2, 0.88)
    batch.add_box(-w / 2, -d / 2, seat, -w / 2 + arm, d / 2 - 0.19, 0.64)
    batch.add_box(w / 2 - arm, -d / 2, seat, w / 2, d / 2 - 0.19, 0.64)
    n = max(1, int(round((w - 2 * arm) / 0.62)))
    cw = (w - 2 * arm) / n
    for i in range(n):
        x0 = -w / 2 + arm + i * cw
        batch.add_box(x0 + 0.015, -d / 2 + 0.03, seat,
                      x0 + cw - 0.015, d / 2 - 0.21, seat + 0.09)
    for sx in (-1, 1):
        for sy in (-1, 1):
            x = sx * (w / 2 - 0.07)
            y = sy * (d / 2 - 0.07)
            batch.add_box(x - 0.03, y - 0.03, 0, x + 0.03, y + 0.03, 0.08)


def bed(batch, w, d):
    batch.add_box(-w / 2, -d / 2, 0.10, w / 2, d / 2, 0.30)
    for sx in (-1, 1):
        for sy in (-1, 1):
            x = sx * (w / 2 - 0.06)
            y = sy * (d / 2 - 0.06)
            batch.add_box(x - 0.04, y - 0.04, 0, x + 0.04, y + 0.04, 0.10)
    batch.add_box(-w / 2 + 0.04, -d / 2 + 0.04, 0.30, w / 2 - 0.04, d / 2 - 0.04, 0.52)
    batch.add_box(-w / 2 + 0.04, d / 2 - 0.44, 0.52, w / 2 - 0.04, d / 2 - 0.14, 0.64)
    batch.add_box(-w / 2, d / 2 - 0.08, 0, w / 2, d / 2, 0.95)


def plant(batch, w, d):
    r = min(w, d) * 0.34
    batch.add_box(-r, -r, 0, r, r, 0.42)
    pts = [(-0.55, 0.0), (0.55, 0.0), (0.0, 0.55), (0.0, -0.55), (0.3, 0.35)]
    for i, (px, py) in enumerate(pts):
        top = 1.1 + 0.35 * ((i * 7) % 3) / 2
        batch.add_box(px * r - r * 0.34, py * r - r * 0.34, 0.42,
                      px * r + r * 0.34, py * r + r * 0.34, top)


def crate(batch, w, d, h=0.62):
    s = 0.025
    batch.add_box(-w / 2, -d / 2, 0, w / 2, d / 2, h)
    batch.add_box(-w / 2 - s, -d / 2 - s, h - 0.05, w / 2 + s, d / 2 + s, h)
    batch.add_box(-w / 2 - s, -d / 2 - s, 0, w / 2 + s, d / 2 + s, 0.045)


def tv(batch, w, d, h):
    batch.add_box(-w / 2, -d / 2, 0, w / 2, d / 2, 0.42)
    batch.add_box(-w / 2, -0.03, 0.42, w / 2, 0.03, h)


# ---------------------------------------------------------------------------
# colour family — what a sprite colour means
# ---------------------------------------------------------------------------
def family(rgba):
    r, g, b = rgba[0], rgba[1], rgba[2]
    mx, mn = max(r, g, b), min(r, g, b)
    if mx < 0.02:
        return 'black'
    if b > r * 1.6 and b > g * 1.2:
        return 'blue'
    if g > r * 1.35 and g > b * 1.2:
        return 'green'
    if r > g * 1.6 and r > b * 1.5:
        return 'red'
    if r > 0.16 and g > 0.10 and b < g * 0.55 and r > b * 2.0:
        return 'yellow'
    if mn / max(mx, 1e-6) > 0.70:
        return 'grey'
    return 'wood'


# ---------------------------------------------------------------------------
# build
# ---------------------------------------------------------------------------
def main():
    args = parse_args()
    scene = reset_scene(args['samples'])

    loc, room, walk, wall, obj = load_room(args['plan'], args['location'], args['room'])
    gw, gh = room['gw'], room['gh']
    cell = args['cell']
    WALLH = args['wallh']
    palette = [hex_to_rgba(c) for c in room['palette']]
    floor_rgb = hex_to_rgba(room['floorColor'])

    xs = [x for y in range(gh) for x in range(gw) if walk[y][x] or wall[y][x] or obj[y][x]]
    ys = [y for y in range(gh) for x in range(gw) if walk[y][x] or wall[y][x] or obj[y][x]]
    if not xs:
        raise SystemExit('empty plan')
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    ox = -((maxx - minx + 1) * cell) / 2
    oy = -((maxy - miny + 1) * cell) / 2
    cellx = lambda x: ox + x * cell
    celly = lambda y: oy + y * cell

    Wtot = (maxx - minx + 1) * cell
    Dtot = (maxy - miny + 1) * cell
    cxm = cellx(minx) + Wtot / 2
    cym = celly(miny) + Dtot / 2

    col_arch = bpy.data.collections.new('architecture')
    col_props = bpy.data.collections.new('furniture')
    col_lights = bpy.data.collections.new('lights')
    for c in (col_arch, col_props, col_lights):
        scene.collection.children.link(c)

    # ---- materials -------------------------------------------------------
    # Wall colour comes from the sprite's own trim band — the painted edge every
    # sprite draws just inside the room outline. Lifting it to a plausible
    # albedo keeps the room's hue (warm tan in the arcade, plank brown in the
    # Byers house) instead of falling back to the generic white box.
    def lift(c, lo, hi, lum_target=0.24, desat=0.0):
        lum = sum(c[:3]) / 3.0
        k = lum_target / lum if lum > 1e-4 else 1.0
        k = max(lo, min(k, hi))
        v = [min(1.0, x * k) for x in c[:3]]
        if desat > 0.0:   # pull toward the colour's own grey
            g = sum(v) / 3.0
            v = [x * (1 - desat) + g * desat for x in v]
        return tuple(v) + (1.0,)

    # The trim band is a painted *edge*, drawn saturated so the room outline
    # reads at 1x zoom. Painting walls with it at full strength gives an
    # orange room; desaturating most of the way keeps the hue as a warm tint on
    # plaster, which is what those rooms actually look like.
    if room.get('wallColor'):
        wall_base = lift(hex_to_rgba(room['wallColor']), 0.85, 3.4, 0.20, 0.62)
    else:
        wall_base = mix(floor_rgb, (0.62, 0.62, 0.60, 1.0), 0.72)
    m_wall = material('wall_plaster', wall_base, rough=0.88, noise=38.0, bump=0.10)
    m_trim = material('baseboard', (0.035, 0.032, 0.030, 1.0), rough=0.42, coat=0.25)
    m_ceil = material('ceiling', (0.235, 0.237, 0.240, 1.0), rough=0.94, noise=55.0, bump=0.05)
    m_wood = material('wood', (0.085, 0.050, 0.028, 1.0), rough=0.38, noise=110.0, bump=0.08, coat=0.35)
    m_wood_light = material('wood_light', (0.20, 0.125, 0.070, 1.0), rough=0.45, noise=90.0, bump=0.07, coat=0.2)
    WOOD_LIGHT = (0.20, 0.125, 0.070, 1.0)
    m_metal = material('metal', (0.115, 0.120, 0.130, 1.0), rough=0.32, metal=1.0, noise=220.0, bump=0.02)
    m_screen = material('screen', (0.004, 0.006, 0.010, 1.0), rough=0.10,
                        emission=(0.10, 0.42, 0.95, 1.0), emission_strength=1.6, coat=0.6)
    m_marquee = material('marquee', (0.05, 0.045, 0.035, 1.0), rough=0.28,
                         emission=(1.0, 0.42, 0.10, 1.0), emission_strength=3.0)
    m_lamp = material('lamp', (1.0, 1.0, 1.0, 1.0), rough=0.35,
                      emission=(1.0, 0.94, 0.86, 1.0), emission_strength=14.0)

    # ---- floor -----------------------------------------------------------
    verts, faces = [], []
    for y in range(gh):
        for x in range(gw):
            if not walk[y][x]:
                continue
            x0, y0, x1, y1 = cellx(x), celly(y), cellx(x + 1), celly(y + 1)
            b = len(verts)
            verts.extend([(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0)])
            faces.append((b, b + 1, b + 2, b + 3))
    m_floor = material('floor', floor_rgb, rough=0.62, noise=20.0, bump=0.04, coat=0.28)
    nt = m_floor.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    # one checker square per source tile (1 grid cell), as the sprite draws it
    mp.inputs['Scale'].default_value = (1.0 / cell, 1.0 / cell, 1.0)
    chk = nt.nodes.new('ShaderNodeTexChecker')
    # Use the sprite's own two dominant floor tones rather than one average.
    # The sprites are drawn dim, so both tones are lifted together: normalise
    # the pair to a plausible floor albedo and keep their *ratio*, which is the
    # part that makes the room read as the same floor.
    tones = [hex_to_rgba(c['hex']) for c in room.get('floorColours', [])][:2]
    if len(tones) < 2:
        tones = [hex_to_rgba(room['floorColor'], 1.22), hex_to_rgba(room['floorColor'], 0.86)]
    else:
        lum = sum(sum(t[:3]) / 3.0 for t in tones) / 2.0
        k = 0.085 / lum if lum > 1e-4 else 1.0
        k = max(0.8, min(k, 3.2))
        tones = [tuple(min(1.0, c * k) for c in t[:3]) + (1.0,) for t in tones]
    chk.inputs['Color1'].default_value = tones[0]
    chk.inputs['Color2'].default_value = tones[1]
    chk.inputs['Scale'].default_value = 1.0
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], chk.inputs['Vector'])
    nt.links.new(chk.outputs['Color'], bsdf.inputs['Base Color'])
    new_object = lambda n, v, f, m, col, bev=0.0: _mk(n, v, f, m, col, bev)
    new_object('floor', verts, faces, m_floor, col_arch)

    # ---- walls -----------------------------------------------------------
    # Only the faces a person can actually see are emitted: the room-side face
    # of every wall cell, and its top edge where the wall is thin. Building the
    # walls as one box per row instead (the obvious approach) puts a bevel and a
    # shading seam every 0.42 m, which reads on screen as vertical stripes.
    def solid(x, y):
        return x < 0 or y < 0 or x >= gw or y >= gh or wall[y][x] == 1

    wv, wf = [], []

    def wquad(ax, ay, bx, by, nx, nz, u0, u1, z0=0.0, z1=WALLH):
        b = len(wv)
        wv.extend([(ax, ay, z0), (bx, by, z0), (bx, by, z1), (ax, ay, z1)])
        for _ in range(4):
            wf.append((b, b + 1, b + 2, b + 3))

    for y in range(gh):
        for x in range(gw):
            if not wall[y][x]:
                continue
            x0, x1 = cellx(x), cellx(x + 1)
            y0, y1 = celly(y), celly(y + 1)
            # winding below is chosen so the normal points into the room
            if not solid(x, y - 1):
                wquad(x0, y0, x1, y0, 0, 1, x0, x1)
            if not solid(x, y + 1):
                wquad(x1, y1, x0, y1, 0, 1, x1, x0)
            if not solid(x - 1, y):
                wquad(x0, y1, x0, y0, 1, 0, y1, y0)
            if not solid(x + 1, y):
                wquad(x1, y0, x1, y1, 1, 0, y0, y1)
            # wall cap, only where it is visible from the room
            if not (solid(x - 1, y) and solid(x + 1, y) and solid(x, y - 1) and solid(x, y + 1)):
                b = len(wv)
                wv.extend([(x0, y0, WALLH), (x1, y0, WALLH), (x1, y1, WALLH), (x0, y1, WALLH)])
                wf.append((b, b + 1, b + 2, b + 3))
    wall_ob = new_object('walls', wv, wf, m_wall, col_arch)

    # ---- skirting --------------------------------------------------------
    bv, bf = [], []
    def skirt(x0, y0, x1, y1):
        b = len(bv)
        bv.extend(box_verts(x0, y0, 0, x1, y1, 0.105))
        for f in BOX_FACES:
            bf.append(tuple(b + i for i in f))
    for y in range(gh):
        for x in range(gw):
            if not wall[y][x]:
                continue
            if y + 1 < gh and walk[y + 1][x]:
                skirt(cellx(x), celly(y + 1), cellx(x + 1), celly(y + 1) + 0.022)
            if y - 1 >= 0 and walk[y - 1][x]:
                skirt(cellx(x), celly(y) - 0.022, cellx(x + 1), celly(y))
            if x + 1 < gw and walk[y][x + 1]:
                skirt(cellx(x + 1), celly(y), cellx(x + 1) + 0.022, celly(y + 1))
            if x - 1 >= 0 and walk[y][x - 1]:
                skirt(cellx(x) - 0.022, celly(y), cellx(x), celly(y + 1))
    new_object('skirting', bv, bf, m_trim, col_arch)

    # ---- ceiling ---------------------------------------------------------
    x0c, x1c = cellx(minx), cellx(maxx + 1)
    y0c, y1c = celly(miny), celly(maxy + 1)
    ceil = new_object('ceiling',
                      [(x0c, y0c, WALLH), (x1c, y0c, WALLH), (x1c, y1c, WALLH), (x0c, y1c, WALLH)],
                      [(0, 1, 2, 3)], m_ceil, col_arch)

    # ---- furniture -------------------------------------------------------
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

    counts = {'arcade': 0, 'counter': 0, 'shelf': 0, 'table': 0, 'chair': 0,
              'sofa': 0, 'bed': 0, 'plant': 0, 'crate': 0, 'tv': 0}

    def split_long(cells):
        """Break a component into pieces no longer than `unit` cells.

        The object grid merges any touching same-colour cells, so a row of eight
        arcade cabinets along a wall arrives as one 41-cell blob. Modelled as a
        single object that becomes a 17 metre slab; split first, then each piece
        is a cabinet. Splitting happens on the component's long axis, in grid
        space, and each piece keeps its own footprint.
        """
        cx0 = min(c[0] for c in cells); cx1 = max(c[0] for c in cells)
        cy0 = min(c[1] for c in cells); cy1 = max(c[1] for c in cells)
        span_x = cx1 - cx0 + 1
        span_y = cy1 - cy0 + 1
        if max(span_x, span_y) <= 3:
            return [cells]
        # ~1.2 m per piece on the long axis, at least 2 cells
        limit = max(2, int(round(1.2 / cell)))
        axis = 0 if span_x >= span_y else 1
        buckets = {}
        for c in cells:
            key = c[axis] // limit
            buckets.setdefault(key, []).append(c)
        return list(buckets.values())

    pieces = []
    for cells in comps:
        pieces.extend(split_long(cells))

    for cells in pieces:
        cx0 = min(c[0] for c in cells); cx1 = max(c[0] for c in cells) + 1
        cy0 = min(c[1] for c in cells); cy1 = max(c[1] for c in cells) + 1
        n = len(cells)
        if n < 2:                      # single-pixel speckle: ignore
            continue
        w = (cx1 - cx0) * cell
        d = (cy1 - cy0) * cell
        px = cellx(cx0) + w / 2
        py = celly(cy0) + d / 2
        pi = obj[cells[0][1]][cells[0][0]]
        base = palette[pi - 1] if 0 < pi <= len(palette) else (0.3, 0.3, 0.3, 1.0)
        fam = family(base)
        against = touches_wall(cells)
        long_side, short_side = max(w, d), min(w, d)
        along_x = w >= d

        rot = Matrix.Identity(4) if along_x else Matrix.Rotation(math.pi / 2, 4, 'Z')
        # local frame: length runs along local x, depth along local y
        L, D = long_side, short_side
        off = Vector((px, py, 0))

        def mk(name, mat, bev=0.0):
            return Batch(name, mat, bev, col_props, rot, off)

        # Anything saturated, shallow and wall-hugging is a machine row. The
        # sprites place arcade cabinets exactly like this: a two-cell-deep band
        # of blue bodies with yellow marquees running along a wall.
        cabinetish = against and short_side <= 1.3 and long_side >= 1.0

        if cabinetish and (fam in ('blue', 'yellow', 'red')):
            unit = 0.72
            k = max(1, int(round(L / unit)))
            step = L / k

            # Face the cabinet away from the wall it stands against. The
            # builders put the screen on local -y, so a cabinet is only right
            # if -y points into the room. Work out which side the wall is on
            # and add a 180° turn when it is the -y side.
            cx_first, cy_first = cells[0]
            wall_side = None
            for dx, dy, tag in ((0, 1, 'y+'), (0, -1, 'y-'), (1, 0, 'x+'), (-1, 0, 'x-')):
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
                    wall_side = tag
                    break

            # local frame after `rot`: local +y maps to world direction fwd
            turn = 0.0
            if wall_side == 'y+':
                turn = math.pi          # wall behind local +y -> face local -y
            elif wall_side == 'y-':
                turn = 0.0
            elif wall_side == 'x+':
                turn = -math.pi / 2
            elif wall_side == 'x-':
                turn = math.pi / 2
            rot2 = Matrix.Rotation(turn, 4, 'Z') @ rot

            def mkf(name, mat, bev=0.0):
                return Batch(name, mat, bev, col_props, rot2, off)

            body_mat = material('arcade_%d' % pi, mix(base, (0.02, 0.02, 0.03, 1), 0.35),
                                rough=0.42, noise=70.0, bump=0.05, coat=0.25)
            body = mkf('arcade_body', body_mat, 0.006)
            scr = mkf('arcade_screen', m_screen)
            mq = mkf('arcade_marquee', m_marquee)
            ctl = mkf('arcade_controls', m_metal)
            for i in range(k):
                cx = -L / 2 + step * (i + 0.5)
                bw, bd = min(step - 0.06, 0.76), min(D - 0.06, 0.76)
                arcade_cabinet(_Shift(body, cx), bw, bd)
                arcade_screen(_Shift(scr, cx), bw, bd)
                arcade_marquee(_Shift(mq, cx), bw, bd)
                arcade_controls(_Shift(ctl, cx), bw, bd)
            body.build(); scr.build(); mq.build(); ctl.build()
            counts['arcade'] += k

        elif cabinetish and long_side >= 1.6:
            body = mk('counter', material('counter_%d' % pi, mix(base, (0.05, 0.05, 0.05, 1), 0.55),
                                          rough=0.5, noise=60.0, bump=0.05))
            top = mk('counter_top', m_wood_light, 0.006)
            counter(body, L, D, 0.92, top_batch=top)
            body.build(); top.build()
            counts['counter'] += 1

        elif cabinetish:
            sh = mk('shelf', material('shelf_%d' % pi, mix(base, (0.05, 0.05, 0.05, 1), 0.6),
                                      rough=0.55, noise=70.0, bump=0.05))
            shelving(sh, L, D, 1.85)
            sh.build()
            counts['shelf'] += 1

        elif short_side >= 1.1 and long_side >= 1.6 and n >= 8:
            # wide low blob: sofa if deep, bed if it is a room-corner block
            if short_side >= 1.4 and against:
                b = mk('bed', material('bed_%d' % pi, mix(base, (0.9, 0.9, 0.9, 1), 0.25), rough=0.8))
                bed(b, L, D)
                b.build(); counts['bed'] += 1
            else:
                b = mk('sofa', material('sofa_%d' % pi, base, rough=0.78, noise=90.0, bump=0.06))
                sofa(b, L, D)
                b.build(); counts['sofa'] += 1

        elif n >= 6:
            top = mk('table_top', material('table_%d' % pi, mix(base, WOOD_LIGHT, 0.5),
                                           rough=0.4, noise=80.0, bump=0.05, coat=0.2))
            legs = mk('table_legs', m_metal, 0.004)
            table_top(top, L, D, 0.74)
            table_legs(legs, L, D, 0.74)
            top.build(); legs.build()
            counts['table'] += 1

        elif fam == 'green':
            p = mk('plant', material('plant_%d' % pi, base, rough=0.72))
            plant(p, max(0.5, L), max(0.5, D))
            p.build(); counts['plant'] += 1

        elif short_side <= 0.9:
            c = mk('chair', material('chair_%d' % pi, base, rough=0.6, noise=80.0, bump=0.04))
            chair(c, max(0.38, min(L, 0.55)), max(0.38, min(D, 0.55)))
            c.build(); counts['chair'] += 1

        else:
            c = mk('crate', material('crate_%d' % pi, mix(base, (0.1, 0.08, 0.06, 1), 0.35),
                                     rough=0.6, noise=60.0, bump=0.05))
            crate(c, max(0.35, L), max(0.35, D))
            c.build(); counts['crate'] += 1

    # ---- ceiling fittings ------------------------------------------------
    lv, lf = [], []
    step = max(4, int(round(3.2 / cell)))
    for y in range(miny + 1, maxy, step):
        for x in range(minx + 1, maxx, step):
            if not walk[y][x]:
                continue
            b = len(lv)
            lv.extend(box_verts(cellx(x) - 0.30, celly(y) - 0.30, WALLH - 0.055,
                                cellx(x + 1) + 0.30, celly(y + 1) + 0.30, WALLH))
            for f in BOX_FACES:
                lf.append(tuple(b + i for i in f))
    lamps = []
    ceiling_light_objs = []
    if lf:
        ceiling_light_objs.append(new_object('ceiling_lights', lv, lf, m_lamp, col_arch))
        # a real emitter under each fitting, sized to the fitting
        for i in range(0, len(lv), 24):
            x = (lv[i][0] + lv[i + 2][0]) / 2
            y = (lv[i][1] + lv[i + 3][1]) / 2
            lamps.append((x, y))

    # ---- lighting --------------------------------------------------------
    def area(name, loc_, rot_, sx, sy, energy, color):
        ld = bpy.data.lights.new(name, 'AREA')
        ld.shape = 'RECTANGLE'
        ld.size = sx
        ld.size_y = sy
        ld.energy = energy
        ld.color = color
        ob = bpy.data.objects.new(name, ld)
        ob.location = loc_
        ob.rotation_euler = rot_
        col_lights.objects.link(ob)
        return ob

    # Panel lights just under the ceiling, pointing down. Putting them above the
    # ceiling (the obvious place) lights nothing at all: the ceiling blocks
    # every ray. This is the fix for the black interiors.
    for i, (lx, ly) in enumerate(lamps[:14]):
        area('down_%d' % i, (lx, ly, WALLH - 0.12), (0, 0, 0), 1.25, 1.25,
             130.0, (1.0, 0.93, 0.84))

    # a gentle bounce from the floor keeps undersides from going pure black
    area('bounce', (cxm, cym, 0.35), (math.pi, 0, 0), Wtot * 0.7, Dtot * 0.7,
         60.0, (0.75, 0.80, 0.92))

    world = bpy.data.worlds.new('World')
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.035, 0.042, 0.055, 1.0)
    bg.inputs['Strength'].default_value = 1.0

    # ---- cameras ---------------------------------------------------------
    cam_top_data = bpy.data.cameras.new('top_cam')
    cam_top_data.type = 'ORTHO'
    cam_top_data.ortho_scale = max(Wtot, Dtot) * 1.04
    cam_top = bpy.data.objects.new('top_cam', cam_top_data)
    cam_top.location = (cxm, cym, WALLH + 14.0)
    col_lights.objects.link(cam_top)

    cam_hero_data = bpy.data.cameras.new('hero_cam')
    cam_hero_data.lens = 22
    cam_hero = bpy.data.objects.new('hero_cam', cam_hero_data)

    # Stand where a player could stand. A fixed offset from the room centre
    # lands inside a wall or a counter on most plans, and the render then shows
    # the inside of a slab. Instead: score every floor cell by how much clear
    # space surrounds it, and stand at the best one.
    best = None
    R = 5
    for y in range(miny + 1, maxy):
        for x in range(minx + 1, maxx):
            if not walk[y][x] or obj[y][x]:
                continue
            clear = 0
            for dy in range(-R, R + 1):
                for dx in range(-R, R + 1):
                    nx, ny = x + dx, y + dy
                    if not (0 <= nx < gw and 0 <= ny < gh):
                        continue
                    if walk[ny][nx] and not wall[ny][nx] and not obj[ny][nx]:
                        clear += 1        # open floor nearby is what we want
            if best is None or clear > best[0]:
                best = (clear, x, y)
    if best is None:
        hx, hy = cxm, cym
    else:
        hx, hy = cellx(best[1]) + cell / 2, celly(best[2]) + cell / 2

    cam_hero.location = (hx, hy, 1.62)
    # look at the furthest wall from here, so most of the room is in frame
    far = max(((cx, cy) for cy in range(miny, maxy + 1) for cx in range(minx, maxx + 1)
               if wall[cy][cx]),
              key=lambda c: (cellx(c[0]) - hx) ** 2 + (celly(c[1]) - hy) ** 2,
              default=None)
    if far:
        tx, ty = cellx(far[0]) + cell / 2, celly(far[1]) + cell / 2
        # pull the aim point back toward the centre so the view is not a wall
        tx = (tx + cxm) / 2
        ty = (ty + cym) / 2
    else:
        tx, ty = cxm, cym
    target = Vector((tx, ty, 1.35))
    cam_hero.rotation_euler = (target - cam_hero.location).to_track_quat('-Z', 'Y').to_euler()
    col_lights.objects.link(cam_hero)

    # ---- render ----------------------------------------------------------
    scene.render.resolution_percentage = 100
    os.makedirs(args['out'], exist_ok=True)
    tag = '%s_%s' % (loc['location'], room['name'])
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(args['out'], tag + '.blend'))

    # The plan view has to see the floor, so the ceiling and the interior
    # downlights are hidden and a dedicated softbank is placed above the room.
    # Without both of those the camera looks down on an unlit opaque slab.
    scene.camera = cam_top
    scene.render.resolution_x = args['width']
    scene.render.resolution_y = max(1, int(round(args['width'] * Dtot / Wtot)))
    scene.render.filepath = os.path.join(args['out'], tag + '_top.png')

    hidden = [ceil, *ceiling_light_objs]
    for ob in hidden:
        if ob is not None:
            ob.hide_render = True
    interior = [ob for ob in col_lights.objects if ob.type == 'LIGHT']
    for ob in interior:
        ob.hide_render = True

    plan_light = area('plan_soft', (cxm, cym, WALLH + 9.0), (0, 0, 0),
                      max(Wtot, Dtot) * 1.1, max(Wtot, Dtot) * 1.1, 2600.0,
                      (1.0, 0.96, 0.90))
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(plan_light, do_unlink=True)

    for ob in hidden:
        if ob is not None:
            ob.hide_render = False
    for ob in interior:
        ob.hide_render = False

    if args['hero']:
        scene.camera = cam_hero
        scene.render.resolution_x = args['width']
        scene.render.resolution_y = args['height']
        scene.render.filepath = os.path.join(args['out'], tag + '_hero.png')
        bpy.ops.render.render(write_still=True)

    print('BUILD_OK', tag, ' '.join('%s=%d' % kv for kv in counts.items()),
          'lamps=%d' % len(lamps))


def _mk(name, verts, faces, mat, collection, bevel=0.0):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    me.update()
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(mat)
    collection.objects.link(ob)
    if bevel > 0.0:
        b = ob.modifiers.new('bevel', 'BEVEL')
        b.width = bevel
        b.segments = 2
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(40)
    return ob


class _Shift:
    """Proxy that offsets a Batch's local x by `dx`, so a run of units can be
    emitted through the same builder functions."""

    def __init__(self, batch, dx):
        self.b = batch
        self.dx = dx

    def add_box(self, x0, y0, z0, x1, y1, z1):
        self.b.add_box(x0 + self.dx, y0, z0, x1 + self.dx, y1, z1)


main()
