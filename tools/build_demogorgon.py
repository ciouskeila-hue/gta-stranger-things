"""Build the Demogorgon: a show-accurate creature mesh, rigged, ready for Godot.

WHY PROCEDURAL AND NOT A GENERATED MODEL
----------------------------------------
The web generator (Tripo) prices a text-to-model run at 40 credits minimum and
the account holds 15, so it cannot produce this asset. What the show's creature
actually is, though, is describable in geometry: a hunched biped with a petal
"flower" head that opens into a wet throat, no eyes, long arms reaching past the
knees, digitigrade legs, grey-brown mottled hide. This script builds exactly
that from measurements and lets us iterate against renders.

WHAT CHANGED FROM THE FIRST BUILD
---------------------------------
* The head is a real tulip BUD, not a dome with scratches. Each of the five
  petals is an independent thick solid swept in cylindrical coordinates around
  the bud axis: its own azimuth sector, a radius profile that bulges and then
  closes, a concave cross-section so the seams are grooves, alternating radius
  so neighbours overlap in a consistent order, a real 2.8 cm rim of thickness,
  and teeth on the rim. The bud is 1.7x the skull diameter.
* Limbs are single parallel-transport sweeps through the joints, with the
  radius interpolated by the same Catmull-Rom parameter as the path. There is
  no second tube to butt against the first, so the elbow and knee cannot step.
  The upper-arm sweep starts inside the ribcage with a fat radius, which is the
  deltoid blending into the torso instead of a ball bolted on.
* The torso is a lofted superellipse body with separate front and back depth
  per section: ribcage volume, a heavy low rear, a raised upper back. The
  pelvis ellipsoid that used to bulge out of the side is gone.
* Hide colouring gained longitudinal grain and much stronger blotching.

DESIGN NOTES
------------
* Bone names follow Godot's own convention (hip/spine_01..03, neck, head,
  petal_0..4, shoulder_l/r, upperarm_l/r, lowerarm_l/r, hand_l/r,
  upperleg_l/r, lowerleg_l/r, foot_l/r, ball_l/r).
* Each petal is skinned 100% to its own bone. The bone points along the bud
  axis and is rolled so its local Z is the outward radial: rotating every petal
  bone by the same +X angle swings all five outward, i.e. the flower opens
  symmetrically. No per-frame vertex work.
* The creature faces +Y in Blender, which exports to -Z in Godot.

Usage:
  blender.exe --background --python tools/build_demogorgon.py -- <out.glb>
"""
import bpy
import bmesh
import math
import os
import sys
from mathutils import Vector, Matrix

TAU = math.pi * 2.0

argv = sys.argv
if '--' in argv:
    argv = argv[argv.index('--') + 1:]
else:
    argv = []
OUT = argv[0] if argv else 'C:/Users/pc/gta-web/godot/assets/enemies/demogorgon.glb'

bpy.ops.wm.read_factory_settings(use_empty=True)

# ------------------------------------------------------------------ palette
# Measured off the show stills: wet grey-brown hide, median sRGB ~(104,87,79),
# p10 ~(70,66,58), p90 ~(150,145,145). Pulled down overall because the game is
# lit at night, but spread wider than the stills so the blotching survives the
# darker exposure.
# These are the measured sRGB values from the stills, run through lin() below.
# They are deliberately kept at reference luminance rather than darkened: a
# hide at 60% of the reference turns to flat black under the game's night
# lighting, and the whole creature stops reading.
HIDE_DARK = (0.118, 0.100, 0.092)     # sRGB ~ (34, 29, 27) deep creases
HIDE_MID = (0.372, 0.310, 0.282)      # sRGB ~ (95, 79, 72) median, wet not beige
HIDE_LIGHT = (0.500, 0.470, 0.452)    # sRGB ~ (128, 120, 115) wet gleam
HIDE_PALE = (0.600, 0.585, 0.566)     # sRGB ~ (158, 153, 148) dried ridges
HIDE_COOL = (0.318, 0.345, 0.372)     # cool blue shadow, between p10 and median
# Near-black maroon. At (0.23, 0.05, 0.05) any gap between the petals at the
# bud base lit up as a bright red slit. The show's throat is a wet black-red
# cavity that only shows colour when the petals are actually open.
THROAT = (0.115, 0.022, 0.026)
PETAL_INNER = (0.230, 0.072, 0.070)
CLAW_COL = (0.030, 0.024, 0.026)


def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def lin(rgb):
    return tuple(srgb_to_linear(v) for v in rgb)


# --------------------------------------------------------------- dimensions
# Lanky and hunched, 2.5 m at the crown, the head flung a full head-length
# forward of the hips so the silhouette leans over you.
#
# The forward lean is the single most important silhouette fact about this
# creature and it is carried by the TORSO SECTIONS' centre-Y values, not by a
# rotation: the chest sits 0.19 m forward of the pelvis and the neck socket
# 0.30 m forward, so the whole upper body pours over the legs. An upright
# column with a flower on top is what every earlier build looked like.
HIP_Z = 1.44
CHEST_Z = 1.98
SHOULDER_Z = 2.06
NECK_Z = 2.16
HEAD_C = 2.34           # centre of the skull bulb
SKULL_Y = 0.36          # skull well forward of the spine, not stacked on it
HIP_X = 0.155
SHOULDER_X = 0.300
KNEE_Z = 1.03
ANKLE_Z = 0.50
PETALS = 5


# ------------------------------------------------------------------- utils
def new_obj(name, bm, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for p in me.polygons:
        p.use_smooth = smooth
    return ob


def bridge(bm, a, b):
    n = len(a)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))


def cap_fan(bm, loop, apex_pos):
    """Close a ring with a slightly domed cap instead of a flat n-gon disc."""
    apex = bm.verts.new(apex_pos)
    n = len(loop)
    for i in range(n):
        bm.faces.new((loop[i], loop[(i + 1) % n], apex))
    return apex


def cr(p0, p1, p2, p3, t):
    """Catmull-Rom; works for floats and for Vectors alike."""
    t2 = t * t
    t3 = t2 * t
    return 0.5 * ((p1 * 2.0)
                  + (p2 - p0) * t
                  + (p0 * 2.0 - p1 * 5.0 + p2 * 4.0 - p3) * t2
                  + (p1 * 3.0 - p0 - p2 * 3.0 + p3) * t3)


def cr_sample(vals, u, clamp=False):
    """Sample an evenly parameterised control list at u in [0, n-1].

    `clamp` kills Catmull-Rom overshoot: an unclamped curve between radii
    [0.08, 0.15, 0.12] rises above 0.15 on its way through, and that overshoot
    is exactly what made the tops of the thighs balloon out into oval pads.
    With clamp on, a sample can never exceed the two control values that
    bracket it.
    """
    n = len(vals)
    i = max(0, min(n - 2, int(math.floor(u))))
    f = u - i
    p0 = vals[max(0, i - 1)]
    p1 = vals[i]
    p2 = vals[min(n - 1, i + 1)]
    p3 = vals[min(n - 1, i + 2)]
    v = cr(p0, p1, p2, p3, f)
    if clamp:
        lo, hi = (p1, p2) if p1 <= p2 else (p2, p1)
        v = max(lo, min(hi, v))
    return v


def _frames(path):
    """Parallel-transport frames: no sudden twist at a bend, which is what
    keeps the sweep's cross-section from shearing at the elbow."""
    n = len(path)
    tans = []
    for i in range(n):
        if i == 0:
            t = path[1] - path[0]
        elif i == n - 1:
            t = path[-1] - path[-2]
        else:
            t = path[i + 1] - path[i - 1]
        if t.length < 1e-9:
            t = Vector((0, 0, 1))
        tans.append(t.normalized())
    up = Vector((0, 0, 1))
    if abs(tans[0].dot(up)) > 0.90:
        up = Vector((0, 1, 0))
    nrm = (up - tans[0] * up.dot(tans[0])).normalized()
    normals = [nrm]
    for i in range(1, n):
        a, b = tans[i - 1], tans[i]
        v = a.cross(b)
        prev = normals[-1]
        if v.length > 1e-8:
            ang = math.acos(max(-1.0, min(1.0, a.dot(b))))
            prev = (Matrix.Rotation(ang, 4, v.normalized()) @ prev)
        prev = (prev - b * prev.dot(b))
        if prev.length < 1e-8:
            prev = (up - b * up.dot(b))
        normals.append(prev.normalized())
    binorm = [tans[i].cross(normals[i]).normalized() for i in range(n)]
    return tans, normals, binorm


def sweep(name, joints, rw, rd=None, sides=18, per_seg=7,
          cap_start=True, cap_end=True):
    """One continuous tube through the joints.

    Path and radii are sampled with the same Catmull-Rom parameter, so the
    radius is continuous through every joint. This is the fix for the elbow and
    knee steps: there is no second tube whose start ring has to line up with
    the first tube's end ring.
    """
    n = len(joints)
    steps = (n - 1) * per_seg
    us = [i / float(per_seg) for i in range(steps + 1)]
    path = [cr_sample(joints, u) for u in us]
    rws = [max(0.0035, cr_sample(rw, u, clamp=True)) for u in us]
    rds = ([max(0.0035, cr_sample(rd, u, clamp=True)) for u in us]
           if rd else list(rws))
    tans, normals, binorm = _frames(path)

    bm = bmesh.new()
    rings = []
    for i, p in enumerate(path):
        loop = []
        for k in range(sides):
            a = TAU * k / sides
            off = normals[i] * (math.cos(a) * rws[i]) + binorm[i] * (math.sin(a) * rds[i])
            loop.append(bm.verts.new(p + off))
        rings.append(loop)
    for i in range(len(rings) - 1):
        bridge(bm, rings[i], rings[i + 1])
    if cap_start:
        cap_fan(bm, rings[0], path[0] - tans[0] * (max(rws[0], rds[0]) * 0.55))
    if cap_end:
        cap_fan(bm, rings[-1], path[-1] + tans[-1] * (max(rws[-1], rds[-1]) * 0.55))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return new_obj(name, bm)


def loft(name, sections, sides=30, per_seg=5, dome_start=6):
    """Closed superellipse body lofted through
    (z, centre_y, half_width, depth_front, depth_back, exponent).

    Separate front and back depth per section is what gives the chest a real
    breast and the pelvis a heavy low rear without the ellipsoid blob that used
    to stick out through the waist.

    The bottom is closed with `dome_start` shrinking rings plus a point, not a
    single fan: the flat fan turned the torso's narrow bottom section into a
    hard cone that hung between the thighs like a codpiece in the front render.
    """
    n = len(sections)
    cols = [[s[i] for s in sections] for i in range(6)]
    steps = (n - 1) * per_seg
    bm = bmesh.new()
    rings = []
    info = []
    for i in range(steps + 1):
        u = i / float(per_seg)
        z, cy, w, df, db, ex = [cr_sample(c, u, clamp=True) for c in cols]
        info.append((z, cy, w, df, db, ex))
        loop = []
        for k in range(sides):
            a = TAU * k / sides
            ca, sa = math.cos(a), math.sin(a)
            p = 2.0 / max(ex, 1.0)
            xs = math.copysign(abs(ca) ** p, ca) * w
            ys = math.copysign(abs(sa) ** p, sa) * (df if sa >= 0 else db)
            loop.append(bm.verts.new(Vector((xs, cy + ys, z))))
        rings.append(loop)
    for i in range(len(rings) - 1):
        bridge(bm, rings[i], rings[i + 1])
    z1, cy1, w1, df1, db1, _ = info[-1]
    # A shallow cap: at +0.06 this cone poked a knob out above the neck socket
    # at z 2.30, behind the head, and in the side render it read as a second
    # bump on the back of the skull.
    cap_fan(bm, rings[-1], Vector((0, cy1, z1 + 0.015)))

    # Rounded bottom: rings scaled by a cosine, dropping a short distance.
    z0, cy0, w0, df0, db0, ex0 = info[0]
    depth0 = (df0 + db0) * 0.5
    dome_h = min(0.11, depth0 * 1.0)
    prev = rings[0]
    for j in range(1, dome_start + 1):
        ang = (math.pi * 0.5) * (j / float(dome_start))
        s = math.cos(ang)
        loop = []
        p = 2.0 / max(ex0, 1.0)
        for k in range(sides):
            a = TAU * k / sides
            ca, sa = math.cos(a), math.sin(a)
            xs = math.copysign(abs(ca) ** p, ca) * w0 * s
            ys = math.copysign(abs(sa) ** p, sa) * (df0 if sa >= 0 else db0) * s
            loop.append(bm.verts.new(
                Vector((xs, cy0 + ys, z0 - dome_h * math.sin(ang)))))
        bridge(bm, prev, loop)
        prev = loop
    cap_fan(bm, prev, Vector((0, cy0, z0 - dome_h - 0.01)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return new_obj(name, bm), info


def ellipsoid(name, centre, radii, seg=18, rings_n=12):
    bm = bmesh.new()
    top = bm.verts.new(centre + Vector((0, 0, radii.z)))
    bot = bm.verts.new(centre + Vector((0, 0, -radii.z)))
    rows = []
    for r in range(1, rings_n):
        phi = math.pi * r / rings_n
        z = math.cos(phi)
        s = math.sin(phi)
        row = []
        for k in range(seg):
            a = TAU * k / seg
            row.append(bm.verts.new(centre + Vector((
                math.cos(a) * s * radii.x,
                math.sin(a) * s * radii.y,
                z * radii.z))))
        rows.append(row)
    for k in range(seg):
        k2 = (k + 1) % seg
        bm.faces.new((top, rows[0][k], rows[0][k2]))
        bm.faces.new((bot, rows[-1][k2], rows[-1][k]))
    for r in range(len(rows) - 1):
        bridge(bm, rows[r], rows[r + 1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return new_obj(name, bm)


def add_cone(bm, base, direction, radius, length, sides=5):
    """Cone appended to an existing bmesh, so a tooth or claw is part of the
    limb's own mesh and inherits its weights. Winding is outward by
    construction (e1 x e2 == direction), so no normal recalc is needed and the
    open base cannot confuse one."""
    d = direction.normalized()
    up = Vector((0, 0, 1))
    if abs(d.dot(up)) > 0.9:
        up = Vector((1, 0, 0))
    e1 = d.cross(up).normalized()
    e2 = d.cross(e1).normalized()
    loop = []
    for k in range(sides):
        a = TAU * k / sides
        loop.append(bm.verts.new(base + e1 * (math.cos(a) * radius)
                                 + e2 * (math.sin(a) * radius)))
    apex = bm.verts.new(base + d * length)
    for k in range(sides):
        bm.faces.new((loop[k], loop[(k + 1) % sides], apex))
    return apex


def torus(name, centre, axis, ring_r, tube_r, seg=30, sides=10):
    axis = axis.normalized()
    up = Vector((0, 0, 1))
    if abs(axis.dot(up)) > 0.9:
        up = Vector((1, 0, 0))
    e1 = axis.cross(up).normalized()
    e2 = axis.cross(e1).normalized()
    bm = bmesh.new()
    rings = []
    for i in range(seg):
        a = TAU * i / seg
        radial = e1 * math.cos(a) + e2 * math.sin(a)
        c = centre + radial * ring_r
        loop = []
        for k in range(sides):
            b = TAU * k / sides
            loop.append(bm.verts.new(c + radial * (math.cos(b) * tube_r)
                                     + axis * (math.sin(b) * tube_r)))
        rings.append(loop)
    for i in range(seg):
        bridge(bm, rings[i], rings[(i + 1) % seg])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return new_obj(name, bm)


def hash01(x, y, z, seed=0):
    """Deterministic 3D value noise in 0..1 - no numpy, no random module."""
    n = int((x * 127.1 + y * 311.7 + z * 74.7 + seed * 41.3) * 1000.0)
    n = (n ^ (n >> 13)) * 1274126177
    n = n ^ (n >> 16)
    return (n & 0xFFFF) / 65535.0


def smooth_noise(p, scale):
    q = p * scale
    x, y, z = q.x, q.y, q.z
    xi, yi, zi = math.floor(x), math.floor(y), math.floor(z)
    fx, fy, fz = x - xi, y - yi, z - zi

    def s(t):
        return t * t * (3.0 - 2.0 * t)

    fx, fy, fz = s(fx), s(fy), s(fz)
    c = {}
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                c[(dx, dy, dz)] = hash01(xi + dx, yi + dy, zi + dz)
    x00 = c[(0, 0, 0)] * (1 - fx) + c[(1, 0, 0)] * fx
    x10 = c[(0, 1, 0)] * (1 - fx) + c[(1, 1, 0)] * fx
    x01 = c[(0, 0, 1)] * (1 - fx) + c[(1, 0, 1)] * fx
    x11 = c[(0, 1, 1)] * (1 - fx) + c[(1, 1, 1)] * fx
    y0 = x00 * (1 - fy) + x10 * fy
    y1 = x01 * (1 - fy) + x11 * fy
    return y0 * (1 - fz) + y1 * fz


def _mix(a, b, t):
    return [a[i] + (b[i] - a[i]) * t for i in range(3)]


def mottle(p, grain=1.0):
    """Blotch at two scales, a cool undertone in the dark patches, and the fine
    longitudinal grain of stretched hide. The monotone grey of the first build
    came from a single smooth noise term; hence the extra octave and the grain.
    """
# Big patches first: the stills' hide is blotched at roughly 20-30 cm, not
    # at the 2-3 cm a single high frequency gives, which is why the first
    # passes rendered as flat grey - the variation was there but averaged out
    # at render size.
    # Patches at ~12 cm (a 1.5 scale is 65 cm across - the first pass slapped a
    # couple of huge pale blobs on the shoulder and nothing else), with a
    # smaller secondary break-up on top.
    # Anisotropic noise: the sample point's z is compressed, so every blotch
    # stretches vertically into a streak. The previous isotropic version made
    # round pale dots that read as frog skin / lichen, not as stretched hide
    # running down a standing body.
    def aniso(off, s, zs):
        q = p + off
        return smooth_noise(Vector((q.x * s, q.y * s, q.z * s * zs)), 1.0)

    # Finest octave deliberately coarser than the mesh's 1-2 cm vertex spacing
    # on the limbs. At scale 62 the noise was sampled below the vertex
    # resolution and aliased into the big soft blobs the previous render
    # showed; these frequencies resolve as streaks and fine mottling instead.
    # The low octaves carry almost none of the weight. At 0.26 each, the 20 cm
    # "a" term painted a smooth pale cloud over the whole chest and the render
    # looked airbrushed; the stills' variation is mostly fine, streaky grain
    # with only a faint broad tonal drift.
    a = aniso(Vector((0.0, 0.0, 0.0)), 5.0, 0.45)
    b = aniso(Vector((11.3, 5.7, 2.9)), 11.0, 0.50)
    c = aniso(Vector((-4.1, 9.2, 1.4)), 20.0, 0.45)
    d = aniso(Vector((2.7, -3.1, 7.7)), 34.0, 0.40)
    e = aniso(Vector((-7.3, 2.2, 5.1)), 58.0, 0.35)
    v = a * 0.10 + b * 0.18 + c * 0.26 + d * 0.26 + e * 0.20
    v = (v - 0.5) * 2.15 + 0.50

    # Grain: elongated fibres running DOWN the body (z), warped so they read as
    # stretched skin. The previous version modulated by x and y, which on the
    # cylindrical arms and legs painted regular vertical bands - corduroy.
    g = (math.sin(p.z * 26.0 + 3.1 * math.sin(p.x * 5.3) + 2.3 * math.sin(p.y * 4.7))
         * math.sin(p.z * 61.0 + 2.0 * math.sin(p.y * 6.1) - 1.4 * math.sin(p.x * 5.9)))
    v += g * 0.075 * grain

    # Dirt and shadow collect in the folds, so the colour must follow the same
    # crease field that `flesh()` pushed in: the valleys get darker. Without
    # this the geometry has wrinkles but the shading is still flat beige and
    # the creature reads as a smooth mannequin lit from one side.
    n1 = smooth_noise(Vector((p.x * 7.0, p.y * 7.0, p.z * 2.4)), 1.0)
    n2 = smooth_noise(Vector((p.x * 17.0, p.y * 17.0, p.z * 6.5)), 1.0)
    crease = (1.0 - abs(2.0 * n1 - 1.0)) ** 3
    crease2 = (1.0 - abs(2.0 * n2 - 1.0)) ** 4
    v -= (0.38 * crease + 0.26 * crease2) * grain
    v = max(0.0, min(1.0, v))

    if v < 0.5:
        t = v / 0.5
        col = _mix(HIDE_DARK, HIDE_MID, t)
        col = _mix(col, HIDE_COOL, (1.0 - t) * 0.45)
    else:
        t = (v - 0.5) / 0.5
        col = _mix(HIDE_MID, HIDE_LIGHT, t * t)
        # The dry crest of each wrinkle catches the light paler still: the
        # stills' hide goes almost bone-white on the raised veins. Only the
        # top few per cent of the value range reaches this.
        if t > 0.72:
            col = _mix(col, HIDE_PALE, (t - 0.72) / 0.28)
    return lin(col)


def flesh(ob, amp=0.012, seed=0.0, freq=1.0):
    """Push wrinkles into the surface along the vertex normals.

    Colour alone could not stop the creature reading as a smooth mannequin in
    a suit: every sweep is a perfect tube and EEVEE shades it like plastic. The
    stills' hide is a landscape of long vertical folds with swollen pads
    between them. Ridged noise gives valleys with sharp crests; the valleys
    are pushed IN so each fold is a crease rather than a welt.

    `freq` scales the noise frequencies with the part: a fixed wavelength that
    reads as one fold running down the torso wraps the forearm four times and
    turns it into a string of beads.
    """
    me = ob.data
    if len(me.vertices) < 8:
        return
    base = [v.co.copy() for v in me.vertices]
    nrm = [v.normal.copy() for v in me.vertices]
    for i, v in enumerate(me.vertices):
        p = base[i]
        q = Vector((p.x + seed, p.y - seed * 0.5, p.z + seed * 0.25))
        # Vertical folds: z compressed hard, so each stripe runs down the body.
        n1 = smooth_noise(Vector((q.x * 7.0 * freq, q.y * 7.0 * freq,
                                  q.z * 2.4 * freq)), 1.0)
        n2 = smooth_noise(Vector((q.x * 17.0 * freq, q.y * 17.0 * freq,
                                  q.z * 6.5 * freq)), 1.0)
        n3 = smooth_noise(Vector((q.x * 40.0 * freq, q.y * 40.0 * freq,
                                  q.z * 16.0 * freq)), 1.0)
        crease = (1.0 - abs(2.0 * n1 - 1.0)) ** 3
        crease2 = (1.0 - abs(2.0 * n2 - 1.0)) ** 4
        d = -amp * (0.80 * crease + 0.55 * crease2)
        d += amp * 0.30 * (n3 - 0.5)
        v.co = p + nrm[i] * d
    me.update()


def paint_vertices(ob, fn=None, indexed=None):
    me = ob.data
    if not me.color_attributes:
        me.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
    layer = me.color_attributes['Col']
    if indexed is not None:
        for i, v in enumerate(me.vertices):
            rgb = indexed(i, v.co)
            layer.data[i].color = (rgb[0], rgb[1], rgb[2], 1.0)
        return
    if fn is None:
        fn = mottle
    for i, v in enumerate(me.vertices):
        rgb = fn(v.co)
        layer.data[i].color = (rgb[0], rgb[1], rgb[2], 1.0)


# ------------------------------------------------------------------ material
def make_material(name, rough=0.62):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (1.0, 1.0, 1.0, 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = 0.0
    attr = nt.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Col'
    attr.location = (-320, 200)
    nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


# Wet hide: roughness 0.36 (glossier than dry leather, less than wet rubber).
# The previous 0.44 plus a bright key light gave the head a white bloom that
# hid the petal grooves in the close-up.
# Roughness 0.68, not 0.58. At 0.58 the sun's specular lobe clipped to white on
# every thin rim of the bud, so the head close-up showed a bright halo around
# the petal tips that reads as chrome. The stills are wet but very diffuse.
HIDE_MAT = make_material('DemogorgonHide', rough=0.68)
# The inner flesh was glossy 0.34 and, with the petals open, the throat read
# as a polished red tongue rather than a wet cavity. 0.52 keeps it wet without
# a highlight.
INNER_MAT = make_material('DemogorgonInner', rough=0.52)
CLAW_MAT = make_material('DemogorgonClaw', rough=0.28)

PARTS = []


def add(ob, mat=HIDE_MAT):
    ob.data.materials.append(mat)
    PARTS.append(ob)
    return ob


# -------------------------------------------------------------------- torso
# Lofted sections: (z, centre Y, half-width, half-depth front, half-depth back,
# superellipse exponent). The ribcage is boxy (exp 2.5), the waist rounder.
# The show's build is a triangle, not an hourglass: broad bony shoulders over a
# narrow waist and narrow hips. The earlier profile flared at the pelvis and
# pinched at the chest, which read as a pear - the exact opposite.
TORSO_SECTIONS = [
    # The bottom three sections are deliberately as wide and deep as the thigh
    # roots. When they were narrower (0.13 wide) the torso ended in a thin
    # dagger of hide hanging between two huge thighs, and the front view read
    # as a slender waist with two columns bolted on either side of it.
    # The lower torso is deep in Y as well as wide: the profile render showed a
    # flat plank because df/db were 0.15-0.17 while the chest was 0.30 wide.
    # The show's creature carries a heavy barrel under a narrow ribcage.
    # The loft runs DOWN past the crotch to 1.08 and shrinks there, so its
    # bottom cap is buried between the thighs. When it stopped at 1.22 the
    # flat cap fan was visible in the front view as a hard triangular wedge
    # hanging between the legs, like a diaper.
    # The torso stops at the top of the crotch and is rounded off there by the
    # loft's own dome. Running it down to 1.08 with a narrowing section made a
    # dark cone that hung between the thighs and read as a codpiece, no matter
    # how far back it was pushed.
    # The trunk is a TRIANGLE: broad bony shoulders, narrow waist, hips that are
# merely "not pinched". An earlier pass made the pelvis the widest part of the
# loft (0.256 half-width) to carry wide-set thighs, and the front render read
# as a figure in a swimsuit: a waist flare into a wide flat shelf across the
# hips. On this creature the shoulders are the mass and the pelvis is small.
(1.42, -0.062, 0.214, 0.206, 0.210, 2.2),   # crotch, wide enough to bridge
    (1.46, -0.058, 0.208, 0.212, 0.208, 2.3),   # pelvis, modest
    (1.52, -0.056, 0.204, 0.222, 0.210, 2.3),   # low rear, flat not buttocked
    (1.62, -0.034, 0.192, 0.238, 0.220, 2.3),   # belly
    (1.74, 0.000, 0.176, 0.256, 0.232, 2.3),    # waist, gently pinched
    (1.86, 0.044, 0.250, 0.286, 0.248, 2.4),    # lower ribs, flaring
    (1.94, 0.076, 0.320, 0.292, 0.254, 2.6),    # ribcage, boxy
    (2.06, 0.106, 0.354, 0.278, 0.242, 2.6),    # chest, leaning forward
    # The yoke SHRINKS and drops its exponent: a 0.27 half-width at exponent
    # 2.5 is a flat-topped square slab, and in the front render it read as
    # American-football shoulder pads sitting on the chest.
    (2.13, 0.122, 0.344, 0.264, 0.232, 2.3),    # shoulder yoke, sloping
    (2.19, 0.150, 0.262, 0.204, 0.192, 2.1),    # trap hump
    (2.25, 0.174, 0.170, 0.152, 0.154, 2.0),    # neck socket (hidden)
]
torso, TORSO_RINGS = loft('Torso', TORSO_SECTIONS, sides=30, per_seg=5)
add(torso)


def torso_at(z):
    """(cy, half_width, depth_front, depth_back) at height z, on the loft."""
    rings = TORSO_RINGS
    if z <= rings[0][0]:
        return rings[0][1:5]
    if z >= rings[-1][0]:
        return rings[-1][1:5]
    for i in range(len(rings) - 1):
        z0, z1 = rings[i][0], rings[i + 1][0]
        if z0 <= z <= z1:
            f = (z - z0) / max(1e-6, z1 - z0)
            return tuple(rings[i][j] + (rings[i + 1][j] - rings[i][j]) * f
                         for j in (1, 2, 3, 4))
    return rings[-1][1:5]


# --------------------------------------------------------------------- neck
# Thick, short, raked forward. The head sits almost directly on the shoulders
# and juts out over the chest; a slender neck is the single biggest thing that
# makes a monster read as a mannequin in a suit.
# The neck now ends INSIDE the skull (0.365, 2.245 is within the cranium's
# 0.150 radius) and flows forward into it. Its previous end at (0.320, 2.325)
# was above and behind the skull centre, so in the three-quarter view the neck
# emerged as a separate stump behind the head with a gap beside it.
NECK_PTS = [
    Vector((0.0, 0.105, 2.045)),
    Vector((0.0, 0.190, 2.085)),
    Vector((0.0, 0.268, 2.118)),
    Vector((0.0, 0.330, 2.146)),
    Vector((0.0, 0.378, 2.176)),
]
# ONE sweep from chest to the bud base. The neck and the head base used to be
# two separate tubes meeting at an angle - the neck running nearly level, the
# skull sweep running along the 64 deg bud axis. Wherever two tubes of similar
# radius cross like that, you see a ring, and in every render since the head
# went upright that ring was the "stump" the flower appeared to be mounted on.
# A single sweep cannot produce one. Its radius swells at the cranium and then
# tucks IN under the bud's base ring so the collar overlaps it.
add(sweep('Neck', NECK_PTS,
          [0.212, 0.184, 0.158, 0.130, 0.104],
          [0.218, 0.190, 0.164, 0.136, 0.110],
          sides=28, per_seg=7))

# --------------------------------------------------------------------- head
# (Skull is built AFTER the bud axis is known, further down, so the
# cranium can be centred on the bud's own base point.)

# ---------------------------------------------------------------------- bud
# The bud axis: forward and tipped slightly down, the way the show's creature
# carries its closed head on a neck already bent forward.
# Pitched up and forward ~30 deg: the show's creature carries its closed head
# like a tulip on a bent stalk. -12 deg (the first attempt) made the bud read
# as a horizontal beak in profile; past ~45 deg it points at the sky and the
# neck looks broken.
# The angle is measured UP FROM THE FORWARD HORIZONTAL: 0 deg points the bud
# straight ahead, 90 deg straight up. Every earlier value here (13-30) was
# read as "tilted this much from vertical", which is the opposite, and that is
# exactly why the closed head rendered as a horizontal pod for so many passes.
# 64 deg is a mostly upright bud raked ~26 deg forward, which is the show's
# rest pose for the closed flower on a bent neck.
# A NARROW, ELONGATED pod, tilted well forward. The show still of the closed
# head is roughly 2:1 length to width and points forward-down off a visible
# neck, with the shoulders hunched up around it. My previous profile was
# wider than it was long (0.44 across a 0.46 length), which is why every close
# -up read as a passionfruit rather than a clenched beak.
# 50 deg above forward horizontal = 40 deg off vertical, noticeably more raked
# than the 64 deg of the last pass.
BUD_TILT = math.radians(50.0)
BUD_AXIS = Vector((0.0, math.cos(BUD_TILT), math.sin(BUD_TILT))).normalized()
BUD_SIDE = Vector((1.0, 0.0, 0.0))
BUD_UP = -BUD_AXIS.cross(BUD_SIDE).normalized()     # +Z-ish, "up" in bud space
# The bud base sits LOW, almost on the shoulder yoke. In the front render the
# head was carried on a visible 10 cm column of neck while the bud radius is
# only slightly wider than the neck's; that read as a flower on a stalk. The
# stills' creature has no visible neck from the front - the flower base sinks
# into the trap hump.
BUD_BASE = Vector((0.0, 0.330, 2.120))
BUD_LEN = 0.50

# A compact cranium the bud grows out of, stretched along the bud axis so the
# collar does not sit on a sphere: the show's head is a tapering cone of flesh
# from the back of the skull into the base of the flower.
# The skull is CENTRED ON THE BUD BASE, not left behind on the neck. It used
# to sit at y 0.36 while the bud base was at y 0.425, so the ball of the skull
# hung off the back of the flower as a separate lump - visible in the
# three-quarter render as a bead under the head.
def _removed_skull_sweep():
    # Kept as a note, not called. The head base used to be a second tube along
    # the bud axis laid over the neck. Two tubes of similar radius meeting at
    # an angle always show a ring where they cross, and that ring was read in
    # every render as a stump the flower was mounted on. The neck sweep above
    # now widens into the cranium and tucks under the bud's base ring itself.
    pass


# (No separate Jaw ellipsoid either. Two passes of one - at 0.10 and then 0.086
# wide - both showed below the bud as a smooth chin bead in the front and head
# renders. The neck sweep now carries the underside of the head into the bud.)

# Cross-section radius along the bud, evenly parameterised (index / 7).
# Max diameter (0.168 x 2 = 0.336) is ~0.58x the 0.58 length, which matches the
# stills. The widest point sits at ~35% of the length and it tapers smoothly to
# a rounded apex: a tulip, not a garlic bulb. The 0.222 of two builds ago gave
# a bulb, and a flat-topped profile made it look like a closed fist.
# Rounded apex, not a needle: the last control radius is 0.042 rather than
# 0.022 (which tapered to a point in profile and read as a garlic clove), and
# the top 15% is closed by a short curve rather than a straight run to the tip.
# Base ring deliberately NARROWER than the neck's end so the flower sits ON a
# collar of flesh. An earlier pass widened it to 0.19 to hide the neck stalk,
# and the five petals merged into one smooth peach: the seam depth is
# proportional to the radius, but the visual separation is proportional to how
# far each lobe bulges away from its neighbours, and a fat bud has too much
# circumference for one sector to read as a separate roll of flesh.
# Narrow: max half-width 0.150 (0.30 across) on a 0.50 length is close to the
# stills' 2:1 pod. The previous 0.222 was 0.44 across - a ball.
BUD_R_V = [0.116, 0.134, 0.148, 0.150, 0.144, 0.130, 0.106, 0.054]
# Half sector in degrees. Staying >= 36 all the way up means the petals keep
# full azimuthal coverage and overlap into a closed point; the open apex in the
# show is a tiny curl, not a five-pointed star. Letting this drop to 22 deg at
# the tip (the previous build) is exactly what splayed the bud open.
# A LARGE overlap: 46 deg half-angle against a 36 deg sector means each petal
# extends 10 deg under its neighbour on both sides. The previous 40.5 deg gave
# only 4.5 deg of overlap and the head close-up showed a dark red almond through
# a gap between two petals at mid-height - the throat under the seam. With this
# much overlap the neighbour's surface always covers the groove.
BUD_A_V = [46.5, 46.0, 45.5, 45.2, 44.8, 44.4, 44.0, 43.6]

PETAL_THICK = 0.028
PETAL_HINGES = []


def bud_point(t):
    return BUD_BASE + BUD_AXIS * (BUD_LEN * t)


def bud_radius(t):
    return max(0.004, cr_sample(BUD_R_V, t * (len(BUD_R_V) - 1), clamp=True))


def bud_half_angle(t):
    return math.radians(max(4.0, cr_sample(BUD_A_V, t * (len(BUD_A_V) - 1),
                                          clamp=True)))


def bud_radial(az):
    return BUD_SIDE * math.cos(az) + BUD_UP * math.sin(az)


# The throat: a dark funnel inside the bud. Hidden while the flower is shut,
# exposed when the petals rotate open.
add(sweep('Throat',
          [BUD_BASE + BUD_AXIS * -0.06,
           BUD_BASE + BUD_AXIS * 0.04,
           BUD_BASE + BUD_AXIS * 0.14,
           BUD_BASE + BUD_AXIS * 0.22],
          [0.062, 0.048, 0.032, 0.016], sides=20, per_seg=3), INNER_MAT)

# Fleshy collar: the ring of skin the petals are rooted in. It has to be
# DARKER than the petals and mostly sunk into the skull, otherwise a smooth
# torus catches the key light and renders as a white plastic washer around the
# neck of the bud (which is exactly what it did).
# The collar is now a ring tucked INTO the bud base rather than a scarf around
# it: at ring_r 0.098 with tube 0.030 against a 0.128 bud base, the torus stood
# out past the petals on every side and the close-up showed a smooth donut
# between the flower and the shoulders.
# The collar is small and sits INSIDE the bud's base ring: at ring_r 0.098 /
# tube 0.030 against earlier, wider buds it stuck out as a plastic washer.
add(torus('Collar', BUD_BASE - BUD_AXIS * 0.045, BUD_AXIS, 0.062, 0.022,
          seg=34, sides=10), HIDE_MAT)


def build_petal(index):
    """One thick petal solid, swept in cylindrical coordinates around the bud.

    The petal is an annular sector of the bud surface: centreline at azimuth
    `az0`, spanning s in [-1, 1] across its own half-angle. The radius dips
    hard at the s edges so the seam between two petals is a groove; neighbours
    overlap because each sector is 8-12 deg wider than 360/5. Alternate petals
    sit a couple of millimetres proud, so the overlap order is consistent all
    the way round instead of two edges fighting at every seam.
    """
    # Phase chosen so that NEITHER the front shot nor the 50-degree
    # three-quarter shot looks straight down a seam. A five-fold pattern has a
    # seam every 72 deg, so there is always some angle that does; the phase is
    # set to put a lobe near the front and a lobe again near 50 deg, with a
    # seam in the gap between the two cameras. Three-quarter of a petal (54
    # deg) rather than half (36 deg), which centred the front on a lobe but
    # left the three-quarter looking right into the seam.
    az0 = math.pi * 0.5 + (TAU / PETALS) * (index + 0.75)
    proud = 1.0 + (0.020 if index % 2 == 0 else -0.012)
    # nv raised from 14 to 24. At 14 the analytic cross-section was sampled at
    # only 7 points per side and every petal rendered as a flat facet with a
    # hard kink; the bud read as a carved pine cone rather than fleshy lobes.
    nu, nv = 30, 24
    outer, inner = [], []
    for iu in range(nu + 1):
        t = iu / float(nu)
        r_base = bud_radius(t) * proud
        # No tip flare at all. A 3.5 mm outward curl over the last ten per cent
        # was enough to peel the five tips apart into an open tulip cup: the
        # head close-up showed a wide red bowl at the apex. The stills' closed
        # flower has the tips MEETING, with only a hairline where the seams
        # converge.
        half = bud_half_angle(t)
        centre = bud_point(t)
        th = min(PETAL_THICK, r_base * 0.42)
        row_o, row_i = [], []
        for iv in range(nv + 1):
            s = (iv / float(nv)) * 2.0 - 1.0
            az = az0 + s * half
            radial = bud_radial(az)
            # Cross-section: a broad crown with a shoulder ridge near the edge
            # and a sharp dip right at the edge. That dip is the groove between
            # two petals - in the stills it is the dominant line of the closed
            # head, running the full length of the bud. The first build's
            # gentle curve left the seams invisible under smooth shading and
            # the whole head read as one stitched ball.
            edge = abs(s)
            # A genuine circular-arc cross-section per petal, not a flat shelf.
            # The previous linear falloff (1 - 0.115*edge^1.5) stayed within
            # 10% of full radius out to edge 0.8, which is precisely why the
            # closed head rendered as a faceted five-sided leaf rather than
            # five bulging fleshy lobes: nothing rounded off until the rim.
            # An elliptical arc falls to 0.34 at the rim, so each petal is a
            # convex roll of flesh that curls under into the seam.
            cup = 1.0
            # A shallow ellipse across the petal, so each lobe is a rounded
            # roll of flesh instead of a flat shelf. Coefficient 0.50 (rim at
            # 0.71 of full radius) rather than the 0.96 tried earlier, which
            # dropped the rim to a third and pulled the five petals apart.
            cup *= (1.0 - 0.50 * edge ** 2.0) ** 0.55
            # A faint crest down the middle of each petal. Small: at 0.075 the
            # five lobes became five fat rolls and the head read as a
            # passionfruit in the front view. This is a hint of a ridge, enough
            # that each lobe has a spine, not enough to make it a bulge.
            cup += 0.030 * math.exp(-((edge - 0.42) / 0.40) ** 2) * (0.35 + 0.65 * t)
            # Narrow crevice at the seam, at edge ~0.89 (i.e. the 36 deg
            # sector line, since each petal's half-angle is 40.5 deg). Beyond
            # it the rim rises again into a small lip that lies OVER the
            # neighbour - that overlap is what makes the seam read as one
            # petal tucked under another rather than a cut groove.
            # The seam groove is a narrow notch at the true sector line (edge = 0.78,
# since half-angle 46 vs sector half 36 gives 36/46 = 0.78). It has to be DEEP
# and NARROW: a shallow wide dip just rounds the lobe edges together.
            cup -= 0.055 * math.exp(-((edge - 0.780) / 0.055) ** 2)
            # Overlap lip: past the seam one edge of the petal lifts a few mm
            # so it lies OVER its neighbour, and the other edge tucks slightly
            # under. Together with the alternating `proud` this gives every
            # seam the same tuck-under order - the layered look of a real
            # closed flower instead of five equal slices of a sphere.
            past = max(0.0, (edge - 0.78) / 0.22)
            # The lip fades out near the apex. Held at full strength all the way
            # up it lifted the five tips off the core and the head read as
            # garlic cloves; at the tip the petals must still converge.
            lip = (0.45 + 0.55 * t) * (1.0 - 0.98 * t ** 3)
            # The outer part of each sector TUCKS UNDER its neighbour (negative,
            # i.e. pulled inboard) instead of lifting over it. Lifting the outer
            # edge above the neighbour's surface is what made five separate
            # banana-peel lobes with valleys between them.
            if s > 0.0:
                cup -= 0.045 * past ** 1.2 * lip
            else:
                cup -= 0.030 * past ** 1.2 * lip
            # Soft longitudinal folds running the length of the petal, strongest
            # over the upper half - the show's bud is faintly ribbed, not smooth.
            # Faint longitudinal fibres only. At 0.030 over two cycles this
            # term put ten hard ribs around the closed head and it rendered as
            # a peeled onion; the stills' bud is smooth flesh whose only lines
            # are the five load-bearing seams.
            ridge = 1.0 + 0.010 * math.cos(s * math.pi * 2.0) * (0.25 + 0.75 * t)
            r = r_base * cup * ridge
            row_o.append(centre + radial * r)
            row_i.append(centre + radial * max(0.004, r - th))
        outer.append(row_o)
        inner.append(row_i)

    bm = bmesh.new()
    vo = [[bm.verts.new(p) for p in row] for row in outer]
    vi = [[bm.verts.new(p) for p in row] for row in inner]
    # Vertex ranges, so the paint pass can colour each feature without
    # guessing. (Guessing by `idx >= 2 * sheet` painted the TEETH pale too,
    # which is why the closed bud rendered with red studs all over it.)
    outer_vert_count = (nu + 1) * (nv + 1)
    sheet_end = outer_vert_count * 2

    for iu in range(nu):
        for iv in range(nv):
            bm.faces.new((vo[iu][iv], vo[iu][iv + 1], vo[iu + 1][iv + 1], vo[iu + 1][iv]))
            bm.faces.new((vi[iu][iv], vi[iu + 1][iv], vi[iu + 1][iv + 1], vi[iu][iv + 1]))

    # Rim: stitch outer sheet to inner sheet all the way round.
    per_o, per_i = [], []
    for iu in range(nu + 1):
        per_o.append(vo[iu][0])
        per_i.append(vi[iu][0])
    for iv in range(1, nv + 1):
        per_o.append(vo[nu][iv])
        per_i.append(vi[nu][iv])
    for iu in range(nu - 1, -1, -1):
        per_o.append(vo[iu][nv])
        per_i.append(vi[iu][nv])
    for iv in range(nv - 1, 0, -1):
        per_o.append(vo[0][iv])
        per_i.append(vi[0][iv])
    n = len(per_o)
    for k in range(n):
        k2 = (k + 1) % n
        bm.faces.new((per_o[k], per_o[k2], per_i[k2], per_i[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])

    # Teeth: only on the inward rim of the petal, near the apex - they are the
    # fangs that ring the mouth opening, and in the show's CLOSED bud they are
    # barely visible. The previous build grew them along both rims of every
    # petal, which read as a studded collar rather than a mouth. Now each petal
    # carries a short row on each edge of its inner face, pointing down the
    # throat, and nothing on the outside.
    tooth_mark = len(bm.verts)
    for edge_s in (-0.90, 0.90):
        for k in range(7):
            t = 0.60 + 0.34 * (k / 6.0)
            r = bud_radius(t)
            az = az0 + edge_s * bud_half_angle(t)
            radial = bud_radial(az)
            base = bud_point(t) + radial * (r * 0.60)
            d = (-radial * 0.85 + BUD_AXIS * 0.40).normalized()
            add_cone(bm, base, d, 0.0055,
                     0.030 * (0.6 + 0.4 * math.sin(math.pi * min(1.0, (t - 0.5) * 2.4))),
                     sides=5)
    tooth_verts = len(bm.verts) - tooth_mark
    # No bristles. Three passes of them failed the same way: at 800 px across
    # a half-metre head every cone reads as a pale speck, and a field of
    # specks reads as a texture map printed on a smooth egg. The show's closed
    # head is not speckled at all - it is smooth wet hide with deep seams.
    petal = new_obj('Petal_%d' % index, bm)

    teeth_end = sheet_end + tooth_verts

    def petal_colour(idx, co):
        # Inner sheet: the wet red flesh of the mouth side.
        if outer_vert_count <= idx < sheet_end:
            return lin(PETAL_INNER)
        # Teeth: dark red-black keratin.
        if sheet_end <= idx < teeth_end:
            return lin((0.070, 0.020, 0.022))
        return mottle(co, grain=0.55)

    paint_vertices(petal, indexed=petal_colour)

    # Hinge on the base ring, on this petal's own azimuth. The bone points
    # along the bud axis and its roll is set so local Z is the outward radial.
    radial = bud_radial(az0)
    hinge = BUD_BASE + radial * (bud_radius(0.0) * proud)
    PETAL_HINGES.append((hinge, BUD_AXIS.copy(), radial))
    return petal


for i in range(PETALS):
    add(build_petal(i))

# --------------------------------------------------------------------- limbs
ARM_JOINTS = {}
LEG_JOINTS = {}

for sx, side in ((-1, 'l'), (1, 'r')):
    # Shoulder sweep starts inside the ribcage and is fattest at the deltoid,
    # so the arm grows out of the chest. No separate deltoid ball, no seam.
    # Deliberately over-long: the elbow sits below the waist and the wrist lands
    # below the knee, which is the show's most distinctive proportion.
    # Bowed outward at the elbow and swung FORWARD of the chest: in the stills the
    # arms hang like cables in front of the body, and keeping them in the
    # frontal plane (the previous build) made them disappear in profile.
# Beside the torso and only slightly forward of it. The previous pass swung
    # them well in front of the chest (y up to 0.33), which did read in profile
    # but dropped the whole chest into the arms' shadow and made the front view
    # a dark slab between two tubes.
# Set clearly OUTSIDE the torso: the previous mid-arm x of 0.348 with a 0.118
    # radius ended at 0.466 while the chest half-width was 0.264, but the arm
    # still grazed the ribcage because the chest is deepest at y=0.06 where the
    # arm also runs. Pushing the whole arm outboard makes the negative space
    # between arm and flank read.
    # The buried root is deliberately SMALL. At 0.168 radius a root placed at
    # y=0.058 and z=2.03 punched out through the chest's front surface and left
    # two domes on the pectorals in the front render. It is now a slim throat of
    # geometry well inside the ribcage, and the deltoid does the visible work.
    # Y follows the hunched chest forward: the arms hang off the SHOULDERS,
    # which now sit at y~0.19, not off a vertical spine. Keeping the old y
    # values welded the arms to the belly instead of the shoulder.
    # The whole arm bows OUTWARD (never returning inboard) so the flank stays
    # visible between arm and torso from the front. The previous path came back
    # to x=0.352 at the wrist while the thigh was at 0.19, so the forearm lay
    # directly over the leg in the front view.
    # The arm leaves the shoulder header TOWARD the body's midline first, then
    # bows out: in the stills the arm hangs from the inner deltoid and the elbow
    # flares wide of the waist, so the negative space between arm and flank is a
    # long narrow lens. A straight outward path (the previous build) made the
    # arm an even cable with no elbow, which is what read as a mannequin.
    # The arm root is buried deep and LOW, and the deltoid is the first point
    # outside the ribcage. An earlier version had the root and the deltoid
    # crown at almost the same height (z 2.03 and 2.06), which drew a wide
    # horizontal tube straight across the top of the chest - in the front
    # render it read as a sash or a bandolier.
    # The deltoid is now DOWN the chest, not across it: the sequence root
    # (z 1.96, x 0.10) -> deltoid (z 1.90, x 0.27) ran at almost constant
    # height and the ID render showed a bandolier across the pectorals. The
    # shoulder now starts at the yoke edge and falls away immediately.
    arm_pts = [
        Vector((sx * 0.170, 0.070, 2.055)),   # buried in the ribcage
        Vector((sx * 0.330, 0.078, 2.020)),   # deltoid, at the yoke edge
        Vector((sx * 0.402, 0.086, 1.800)),   # upper arm, outside the ribs
        Vector((sx * 0.446, 0.082, 1.560)),   # above the elbow
        Vector((sx * 0.474, 0.070, 1.320)),   # elbow, clear of the thigh
        Vector((sx * 0.478, 0.090, 0.990)),   # forearm
        Vector((sx * 0.448, 0.120, 0.650)),   # wrist, below the knee
    ]
    # Deltoid geometry: a crown point high on the shoulder yoke and a belly
    # point that reaches down over the top ribs. The previous single deltoid
    # point sat at chest half-width and read as a paddle floating beside the
    # body; a two-point deltoid is a cap that the ribcage flows into.
    # Bulked by ~40% across the whole arm. At the old radii the arms hung like
    # ropes and the creature read as a skinny human in a suit; the show's arms
    # are long but heavy, with a big deltoid and a forearm that stays thick
    # almost to the wrist.
    # Bulk trimmed from the previous pass. At rd 0.18 the arm was as deep as
    # the chest and, hanging beside it, covered the whole torso in profile -
    # the side view became one paddle from shoulder to wrist. The arm must be
    # visibly slimmer than the ribcage even though it is long.
    # Thin, and thinner still at the wrist. The ID render showed arm and thigh
    # merging into one silhouette lump: the arm's inner edge (x 0.41 - 0.11)
    # sat inside the thigh's outer edge (0.24 + 0.168). The arm now swings out
    # to 0.478 before coming back to the wrist, so a wedge of sky shows between
    # them all the way down.
    arm_rw = [0.082, 0.128, 0.130, 0.110, 0.090, 0.072, 0.048]
    arm_rd = [0.086, 0.136, 0.138, 0.116, 0.096, 0.077, 0.052]
    add(sweep('Arm_%s' % side, arm_pts, arm_rw, arm_rd, sides=18, per_seg=7))
    ARM_JOINTS[side] = arm_pts

    wrist = arm_pts[-1]
    # Long flat clawed hand: palm, four fingers, a thumb. The show's hand is a
    # wide flat rake - all length, no meat.
    # The hand hangs off the end of the arm along the arm's own direction, not
    # straight down: this arm reaches well past the knee, so a vertical hand
    # put the fingers through the shin. `hand_dir` is the forearm's last
    # segment continued, which is also what the hand bone uses.
    hand_dir = (wrist - arm_pts[-2]).normalized()
    palm_c = wrist + hand_dir * 0.068
    add(ellipsoid('Palm_%s' % side, palm_c,
                  Vector((0.058, 0.072, 0.086)), seg=12, rings_n=10))
    # Palm plane: fingertips continue the hand direction, curl slightly toward
    # the body, and spread in a fan across the palm. Every finger is inside the
    # X extent of its own forearm, so none can cross the opposite leg.
    claws = []
    for f in range(4):
        spread = (f - 1.5) * 0.026
        base = palm_c + Vector((sx * spread, 0.0, 0.0)) + hand_dir * 0.045
        mid = base + hand_dir * 0.098 + Vector((sx * spread * 0.20, 0.0, -0.014))
        tip = mid + hand_dir * 0.078 + Vector((sx * spread * 0.10, -0.012, -0.022))
        claws.append((base, mid, tip, 0.018))
        add(sweep('Finger_%s%d' % (side, f), [base, mid, tip],
                  [0.021, 0.014, 0.010], sides=8, per_seg=4))
    th_base = palm_c + Vector((-sx * 0.048, 0.032, 0.022))
    th_mid = th_base + Vector((-sx * 0.036, 0.050, -0.062))
    th_tip = th_mid + Vector((-sx * 0.008, 0.034, -0.068))
    claws.append((th_base, th_mid, th_tip, 0.021))
    add(sweep('Thumb_%s' % side, [th_base, th_mid, th_tip],
              [0.025, 0.017, 0.010], sides=8, per_seg=4))

    # Digitigrade leg: hip inside the pelvis -> hip -> thigh -> knee -> thin
    # shin -> hock -> pastern -> ball. Huge thigh, thin shank, long foot: the
    # extreme contrast of the show's legs.
    # Legs are set wider than the pelvis so there is a real crotch gap. The
    # previous 0.172 m thighs on 0.150 m hip offsets overlapped across the
    # midline and fused into a single mass in the front render.
    # A real digitigrade Z, not a near-straight column: knee thrust forward,
    # hock swept well back, pastern forward again. The previous knee at y=0.11
    # against a hip at -0.04 made the profile leg one continuous plank, which
    # is most of why the side render read as a mannequin.
    leg_pts = [
        Vector((sx * 0.200, -0.050, 1.470)),   # buried in the pelvis, SMALL
        Vector((sx * 0.232, -0.030, 1.370)),  # hip joint, inside the pelvis
        Vector((sx * 0.256, 0.070, 1.235)),   # mid thigh, driving forward
        Vector((sx * 0.262, 0.165, KNEE_Z)),  # knee, thrust forward
        # Below the knee the leg does NOT come back inboard: it stays out at
        # 0.23 so the two shins never meet at the ankle in the front view.
        # The previous inward taper made a single fused column from the
        # knees to the toes.
        Vector((sx * 0.254, 0.030, 0.800)),   # shin, swept back
        Vector((sx * 0.248, -0.135, ANKLE_Z)),  # hock, well behind
        Vector((sx * 0.248, -0.075, 0.240)),  # pastern, angled forward
        Vector((sx * 0.250, 0.020, 0.100)),   # ball
    ]
    # Massive thigh tapering to a spindly shank: the extreme contrast. The
    # shank is under half the thigh's radius; it was made thicker than the
    # first pass (0.036) because at that size it disappeared entirely in the
    # render and the leg read as a thigh with a foot glued on.
    # The thigh must be heaviest at the HIP and taper steadily, not bulge out at
    # mid-thigh and collapse at the knee - that teardrop profile is what made
    # the front view look like two inflated balloons. The knee keeps a real
    # 0.12 radius so the taper is a wedge, and the shank at 0.068 is the hard
    # contrast the show has.
    # Heaviest right under the hip and falling away continuously. A mid-thigh
    # bulge (the previous 0.168 at the second point) reads as an inflated
    # balloon; the stills' thigh is a wedge that is widest where it joins the
    # body and never widens again.
    # The hip joint is pulled INSIDE the pelvis (x 0.238 vs a 0.248 half-width)
    # and its radius stays modest. At x 0.262 with a 0.158 radius the thigh root
    # sat proud of the pelvis on both sides, and the rear view showed two
    # separate gluteal balls instead of one continuous haunch.
    leg_rw = [0.092, 0.132, 0.126, 0.096, 0.062, 0.052, 0.050, 0.058]
    leg_rd = [0.096, 0.150, 0.146, 0.112, 0.070, 0.059, 0.055, 0.066]
    add(sweep('Leg_%s' % side, leg_pts, leg_rw, leg_rd, sides=18, per_seg=6))
    LEG_JOINTS[side] = leg_pts

    ball = leg_pts[-1]
    # A real foot PAD, not a ball with toes stuck in it. The sweep's end cap on
    # a 0.058 tube is a hemisphere, and in the side render that read as a bead
    # carrying spikes. An elongated pad along the ground, merging into the
    # tarsus above, gives the foot a sole and a direction.
    add(ellipsoid('Foot_%s' % side, Vector((sx * 0.250, -0.020, 0.070)),
                  Vector((0.058, 0.108, 0.052)), seg=14, rings_n=10))
    # Three long toes fanning forward off the pad: the show's foot is mostly
    # toes, planted on the balls of the feet.
    for t in range(3):
        spread = (t - 1) * 0.040
        base = Vector((sx * 0.250 + spread, 0.040, 0.062))
        mid = base + Vector((spread * 0.55, 0.115, -0.024))
        tip = mid + Vector((spread * 0.32, 0.102, -0.014))
        claws.append((base, mid, tip, 0.011))
        add(sweep('Toe_%s%d' % (side, t), [base, mid, tip],
                  [0.030, 0.021, 0.012], sides=8, per_seg=4))
    # Rear dew claw, high on the hock, pointing back and down.
    dew_b = Vector((sx * 0.252, -0.145, 0.360))
    dew_t = dew_b + Vector((0.0, -0.050, -0.095))
    claws.append((dew_b, dew_t, dew_t + Vector((0, -0.010, -0.035)), 0.009))
    add(sweep('Dew_%s' % side, [dew_b, dew_t], [0.024, 0.009], sides=8, per_seg=3))

    # Claws: dark glossy hooks, one object per side. A claw is not the finger
    # continued - it turns down and slightly back from the last phalanx.
    bmc = bmesh.new()
    for a, b, c, r in claws:
        d = ((c - b) + Vector((0.0, -0.30, -0.75))).normalized()
        # Length PROPORTIONAL to the digit's own radius. A fixed 10 cm claw on
        # a 1 cm finger tripled its thickness and the hands and feet rendered
        # as bunches of black spears; the show's claws are a modest hook, a
        # little over twice the finger's width and not much longer than the
        # last phalanx.
        add_cone(bmc, c - d * 0.008, d, r * 0.95, r * 5.0, sides=6)
    add(new_obj('Claws_%s' % side, bmc), CLAW_MAT)

# -------------------------------------------------------- spine ridge bumps
# Vertebrae pushed up out of the actual lofted back surface, blended in heavily
# so they read as a ridge under the hide rather than beads.
# Spine ridge: ONE continuous sweep down the back with a gentle scallop in its
# radius. Discrete ellipsoids always read as a row of beads no matter how flat
# or buried you make them - the silhouette between two spheres dips to nothing
# and the eye reads the gaps. A single tube whose radius modulates is a ridge.
ridge_pts = []
ridge_r = []
for k in range(13):
    t = k / 12.0
    z = HIP_Z - 0.02 + t * (SHOULDER_Z + 0.14 - (HIP_Z - 0.02))
    cy, w, df, db = torso_at(z)
    # Sunk into the hide: the centre sits INSIDE the back surface so only the
    # crest shows. Placing it on the surface (db * 1.02) left half the tube
    # standing proud and the rear view read as a cable running down the spine.
    ridge_pts.append(Vector((0.0, cy - db * 0.90, z)))
    # scallop: fat on each vertebra, pinched between
    ridge_r.append(0.050 - 0.014 * abs(math.sin(k * math.pi)))
# The sweep's "width" runs along the surface normal. Down a vertical back that
# normal is +Y, so the FIRST radius is the one that sticks out of the back and
# must stay small; the second (binormal, along X) is the width of the crest.
add(sweep('SpineRidge', ridge_pts, [r * 0.38 for r in ridge_r],
          ridge_r, sides=10, per_seg=3))

# Shoulder blades: sunk INTO the upper back, not bolted on. The previous pair
# sat proud of the surface and read as two breasts on the back in the rear
# render. This pair is flatter, lower and mostly buried, so it shows only as
# two shallow ridges either side of the spine.
for sx, side in ((-1, 'l'), (1, 'r')):
    add(ellipsoid('Scapula_%s' % side, Vector((sx * 0.115, -0.026, 1.980)),
                  Vector((0.120, 0.048, 0.082)), seg=12, rings_n=9))

# Sternum ridge: a soft raised keel down the chest. It has to follow the
    # lofted front surface, not a guessed y - the old one floated in front of
    # the chest as a free-standing rod once the torso profile moved.
def front_at(z):
    cy, w, df, db = torso_at(z)
    return cy + df


add(sweep('Sternum',
          [Vector((0.0, front_at(2.010) - 0.020, 2.010)),
           Vector((0.0, front_at(1.930) - 0.014, 1.930)),
           Vector((0.0, front_at(1.850) - 0.020, 1.850)),
           Vector((0.0, front_at(1.790) - 0.030, 1.790))],
          [0.018, 0.026, 0.026, 0.014], sides=8, per_seg=4))

# --------------------------------------------------------------- painting
FLESH_OBJ = ('Torso', 'Neck', 'Skull', 'Collar', 'Sternum', 'SpineRidge',
             'Palm', 'Arm', 'Leg', 'Scapula', 'Foot')
for ob in PARTS:
    if ob.name.startswith('Petal_'):
        # Petals get only a whisper of relief: they are thin flaps and a large
        # displacement would ripple the rim into a crinkle-cut crisp.
        flesh(ob, amp=0.0045, seed=len(ob.name) * 2.3)
    elif ob.name.startswith(FLESH_OBJ):
        if ob.name in ('Arm', 'Leg'):
            # Limbs get finer noise as well as less of it: the same 14 cm
            # wavelength that is one fold on the torso wraps four times round
            # a forearm and beads it.
            flesh(ob, amp=0.007, seed=len(ob.name) * 1.7, freq=2.2)
        elif ob.name in ('Torso',):
            flesh(ob, amp=0.016, seed=len(ob.name) * 1.7, freq=1.0)
        elif ob.name in ('Neck',):
            # Stronger relief, but at a LOWER frequency than the generic
            # 1.4. At 1.9 the 40-scale octave landed at scale 76, well above
            # the neck's ~1.2 cm vertex spacing, and the close-up showed
            # hard polygonal facets instead of wrinkles.
            flesh(ob, amp=0.007, seed=len(ob.name) * 1.7, freq=1.0)
        else:
            flesh(ob, amp=0.008, seed=len(ob.name) * 1.7, freq=1.4)

for ob in PARTS:
    if ob.data.color_attributes.get('Col') is not None:
        continue
    mat = ob.data.materials[0] if ob.data.materials else None
    if mat is INNER_MAT:
        paint_vertices(ob, lambda co: lin(THROAT))
    elif mat is CLAW_MAT:
        paint_vertices(ob, lambda co: lin(CLAW_COL))
    else:
        paint_vertices(ob, mottle)

print('parts built: %d' % len(PARTS))
print('SCENE', [(o.name,o.type) for o in bpy.context.scene.objects if o.name not in [p.name for p in PARTS]])

# =============================================================== armature
bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
rig = bpy.context.object
rig.name = 'DemogorgonRig'
rig.data.name = 'DemogorgonRig'
eb = rig.data.edit_bones
for b in list(eb):
    eb.remove(b)


def bone(name, head, tail, parent=None):
    b = eb.new(name)
    b.head = Vector(head)
    b.tail = Vector(tail)
    if parent:
        b.parent = eb[parent]
    return b


bone('hip', (0, -0.048, 1.420), (0, -0.052, 1.580))
bone('spine_01', (0, -0.052, 1.580), (0, -0.030, 1.780), 'hip')
bone('spine_02', (0, -0.030, 1.780), (0, 0.060, 1.980), 'spine_01')
bone('spine_03', (0, 0.060, 1.980), (0, 0.110, 2.070), 'spine_02')
bone('neck', tuple(NECK_PTS[0]), tuple(NECK_PTS[-1]), 'spine_03')
# The head bone runs along the bud axis, so rotating it about local X pitches
# the flower up and down.
bone('head', tuple(NECK_PTS[-1]), tuple(BUD_BASE + BUD_AXIS * 0.40), 'neck')
for i, (hinge, axis, radial) in enumerate(PETAL_HINGES):
    pb = bone('petal_%d' % i, hinge, hinge + axis * (bud_radius(0.0) * 1.4), 'head')
    pb.align_roll(radial)

for sx, side in ((-1, 'l'), (1, 'r')):
    ap = ARM_JOINTS[side]
    # (bone names are fixed by enemy.gd - do not rename)
    # Joint indices into the 7-point arm sweep: 1 deltoid crown, 4 elbow,
    # 6 wrist. The arm carries one extra point compared to earlier builds, so
    # these indices are the contract between the mesh and the rig.
    bone('shoulder_' + side, (sx * 0.118, 0.100, 2.090), tuple(ap[1]), 'spine_03')
    bone('upperarm_' + side, tuple(ap[1]), tuple(ap[4]), 'shoulder_' + side)
    bone('lowerarm_' + side, tuple(ap[4]), tuple(ap[6]), 'upperarm_' + side)
    hand_dir = (ap[6] - ap[5]).normalized()
    bone('hand_' + side, tuple(ap[6]), tuple(ap[6] + hand_dir * 0.20),
         'lowerarm_' + side)
    lp = LEG_JOINTS[side]
    bone('upperleg_' + side, (sx * 0.204, -0.020, 1.490), tuple(lp[3]), 'hip')
    # (bone list is fixed by enemy.gd - do not rename)
    bone('lowerleg_' + side, tuple(lp[3]), tuple(lp[5]), 'upperleg_' + side)
    bone('foot_' + side, tuple(lp[5]), tuple(lp[7]), 'lowerleg_' + side)
    bone('ball_' + side, tuple(lp[7]), (sx * 0.250, 0.230, 0.070), 'foot_' + side)
bpy.ops.object.mode_set(mode='OBJECT')

REQUIRED_BONES = (['hip', 'spine_01', 'spine_02', 'spine_03', 'neck', 'head']
                  + ['petal_%d' % i for i in range(PETALS)]
                  + [p + s for s in ('_l', '_r')
                     for p in ('shoulder', 'upperarm', 'lowerarm', 'hand',
                               'upperleg', 'lowerleg', 'foot', 'ball')])
for name in REQUIRED_BONES:
    if name not in rig.data.bones:
        print('MISSING BONE', name)

# ------------------------------------------------------------------ weights
# Distance-to-bone weighting, three strongest bones with a 1/d^3 falloff. The
# candidate set is the part's own limb, so a hand can never pick up weight from
# the opposite thigh. Petals are rigid to their own bone: they are flaps on a
# hinge and blending them toward `head` would stretch instead of swing them.
SEGMENTS = {}
for b in rig.data.bones:
    SEGMENTS[b.name] = (b.head_local.copy(), b.tail_local.copy())


def seg_dist(p, a, b):
    ab = b - a
    L2 = ab.length_squared
    if L2 < 1e-9:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / L2))
    return (p - (a + ab * t)).length


SPINE_CHAIN = ['hip', 'spine_01', 'spine_02', 'spine_03', 'neck', 'head']
ARM_CHAIN = lambda s: ['shoulder_' + s, 'upperarm_' + s, 'lowerarm_' + s, 'hand_' + s]
LEG_CHAIN = lambda s: ['upperleg_' + s, 'lowerleg_' + s, 'foot_' + s, 'ball_' + s]


def candidates_for(ob):
    n = ob.name
    if n in ('Torso',):
        return ['hip', 'spine_01', 'spine_02', 'spine_03', 'neck']
    if n.startswith('SpineRidge'):
        return ['hip', 'spine_01', 'spine_02', 'spine_03', 'neck']
    if n.startswith('Scapula_'):
        return ['spine_02', 'spine_03', 'neck', 'shoulder_' + n.split('_')[1][0]]
    if n in ('Neck', 'Skull'):
        return ['neck', 'head', 'spine_03']
    if n in ('Collar', 'Throat'):
        return ['head', 'neck']
    if n == 'Sternum':
        return ['spine_02', 'spine_03', 'neck']
    if n.startswith(('Arm_', 'Palm_', 'Finger_', 'Thumb_')):
        return ARM_CHAIN(n.split('_')[1][0]) + ['spine_03']
    if n.startswith(('Leg_', 'Toe_', 'Dew_', 'Foot_')):
        return LEG_CHAIN(n.split('_')[1][0]) + ['hip']
    if n.startswith('Claws_'):
        s = n.split('_')[1][0]
        return ARM_CHAIN(s) + LEG_CHAIN(s)
    return SPINE_CHAIN


for ob in PARTS:
    ob.vertex_groups.clear()
    if ob.name.startswith('Petal_'):
        g = ob.vertex_groups.new(name='petal_' + ob.name.split('_')[1])
        g.add(list(range(len(ob.data.vertices))), 1.0, 'REPLACE')
        ob.parent = rig
        m = ob.modifiers.new('Armature', 'ARMATURE')
        m.object = rig
        m.use_vertex_groups = True
        continue
    cands = [c for c in candidates_for(ob) if c in rig.data.bones]
    if not cands:
        cands = ['spine_02']
    groups = {c: ob.vertex_groups.new(name=c) for c in cands}
    per_bone = {c: [] for c in cands}
    for vi, v in enumerate(ob.data.vertices):
        p = v.co
        ds = [(max(seg_dist(p, *SEGMENTS[c]), 0.006), c) for c in cands]
        ds.sort()
        picks = ds[:3]
        ws = [(1.0 / (d ** 3), c) for d, c in picks]
        tot = sum(w for w, _ in ws)
        for w, c in ws:
            if w / tot > 0.02:
                per_bone[c].append((vi, w / tot))
    for c, items in per_bone.items():
        for vi, w in items:
            groups[c].add([vi], w, 'REPLACE')
    ob.parent = rig
    m = ob.modifiers.new('Armature', 'ARMATURE')
    m.object = rig
    m.use_vertex_groups = True

# ------------------------------------------------------------------- export
os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format='GLB',
    export_skins=True,
    export_animations=False,
    export_apply=True,
    export_yup=True,
    export_draco_mesh_compression_enable=False,
    export_attributes=True,
)
tris = 0
verts = 0
for o in PARTS:
    me = o.data
    me.calc_loop_triangles()
    tris += len(me.loop_triangles)
    verts += len(me.vertices)
print('WROTE', OUT, os.path.getsize(OUT), 'verts', verts, 'tris', tris,
      'bones', len(rig.data.bones))
