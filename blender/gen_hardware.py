"""
gen_hardware.py - the hardware / lumber store for Hawkins, IN.

    blender -b -P gen_hardware.py

Writes C:/Users/pc/gta-web/godot/assets/buildings/shop_hardware.glb.

Authored against the same kit as gen_shops.py (lib_building: Fac / MB / baked
brick textures) so it matches the existing shops: metres, Z up in Blender,
origin at the footprint centre, lowest vertex z = 0, shopfront facing -Y, one
mesh object with one material slot per material.  Brick is baked to an image
because glTF cannot carry Blender's procedural nodes.

What makes this a hardware store rather than another grocery:
  * buff / tan brick instead of red, navy sign, dark shingle roof;
  * a pitched gable roof with modelled shingle courses - the tile feel the
    flat-parapet shops cannot give;
  * a timber-framed porch running the full frontage on square posts, the open
    walkway a lumber yard needs to keep stock dry;
  * a deep recessed shopfront with plate glass either side of a double door;
  * a modelled sales floor of shelving runs and a checkout behind the glass.

Footprint 18 x 12 m: a 10 m deep body set back 2.15 m behind the porch.
"""

import bpy
import os
import sys
import json
import struct
import importlib

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import lib_building as L
importlib.reload(L)

from lib_building import (MB, Fac, reset, join_as, measure, export, REVEAL,
                          shop_interior)

NAME = 'shop_hardware'
LOT_W, LOT_D = 18.0, 12.0

# Shingle roof: a real baked texture, not geometry.
#
# The first version modelled 24 alternating-tone courses per slope as bands
# standing proud of the plane.  It rendered as corrugation - regular pinstripes
# with hard shadow lines - because what a shingle roof actually shows at
# distance is a random tab pattern, not evenly spaced ridges.  A baked tile
# carries the staggered tabs, the per-tab tone jitter and the lap shadow, so
# the roof plane itself can stay one clean slab.
SHINGLE_TILE = (1.70, 1.20)      # metres across one texture repeat
SHINGLE_MAT = 'Roof_Shingle'
SHINGLE_TEX_MAT = 'Roof_Shingle_tex'

# MB.build() resolves every slot through lib_building.mat(), which needs a
# PALETTE entry; the flat entry is only a placeholder that finish() swaps for
# the image material, exactly as the brick slots work.
L.PALETTE[SHINGLE_MAT] = ('#4a4640', 0.93, 0.0)


def shingle_texture():
    """Seamless staggered-shingle tile; returns the PNG path."""
    import numpy as np
    import random
    path = os.path.join(L.TEX_DIR, 'Roof_Shingle.png')
    if os.path.exists(path):
        return path
    os.makedirs(L.TEX_DIR, exist_ok=True)
    tw, th = SHINGLE_TILE
    W = 1024
    H = int(round(W * th / tw))
    ppm = W / tw
    rows, cols = 6, 6                       # 0.20 m exposure, 0.283 m tabs
    ch, cw = H / rows, W / cols
    rnd = random.Random(4711)
    base = np.array([74, 70, 66], dtype=float)
    dark = np.array([38, 36, 34], dtype=float)

    yy, xx = np.mgrid[0:H, 0:W].astype(float)
    row = (yy // ch).astype(int) % rows
    xo = (xx + np.where(row % 2 == 0, 0.0, cw * 0.5)) % W
    col = (xo // cw).astype(int) % cols
    ly = yy % ch

    # per-tab tone, fixed per (row, col) so the pattern is seamless
    jit = np.array([[rnd.uniform(-16, 16) for _ in range(cols)]
                    for _ in range(rows)])
    shade = jit[(row % rows), col]                    # (H, W)

    # each course shadows the top of the one below it: the tab lap
    lap = np.clip(ly / (ch * 0.16), 0.0, 1.0)         # 0 at course top
    rgb = base[None, None, :] + shade[..., None]
    rgb = rgb * (0.72 + 0.28 * lap)[..., None]        # dark under the lap
    # a groove at each tab joint, so the tabs separate
    joint = (xo % cw) < (0.012 * ppm)
    rgb = np.where(joint[..., None], dark[None, None, :], rgb)
    # hairline along the bottom of each course (the exposed butt edge)
    butt = ly > (ch - 0.010 * ppm)
    rgb = np.where(butt[..., None], dark[None, None, :] * 1.15, rgb)

    rgba = np.dstack([np.clip(rgb, 0, 255),
                      np.full((H, W), 255.0)]) / 255.0
    img = bpy.data.images.new('Roof_Shingle_img', W, H, alpha=False)
    img.pixels.foreach_set(np.ascontiguousarray(rgba,
                                                dtype=np.float32).ravel())
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    return path


def shingle_material():
    """Principled material driven by the baked tile.

    Named `Roof_Shingle_tex` deliberately: anything ending in `_tex` is what
    lib_building.brick_uv projects, but at the BRICK tile size. shingle_uv
    below runs afterwards and re-projects only this slot at the shingle scale,
    so the ordering in finish() matters.
    """
    if SHINGLE_TEX_MAT in L._mat_cache:
        return L._mat_cache[SHINGLE_TEX_MAT]
    m = bpy.data.materials.new(SHINGLE_TEX_MAT)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(shingle_texture(), check_existing=True)
    tex.interpolation = 'Smart'
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.93
    m.diffuse_color = (0.29, 0.27, 0.26, 1.0)
    L._mat_cache[SHINGLE_TEX_MAT] = m
    return m


def shingle_uv(ob):
    """Planar UVs in world metres over the roof plane, only on that slot.

    Named without a `_tex` suffix so lib_building.brick_uv leaves it alone:
    that helper projects everything ending in `_tex` at the brick's 0.86 x
    0.69 m scale, which would shrink the shingles to a quarter size.
    """
    me = ob.data
    idx = {i for i, m in enumerate(me.materials)
           if m is not None and m.name == SHINGLE_TEX_MAT}
    if not idx:
        return
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uv = me.uv_layers.active.data
    tx, ty = SHINGLE_TILE
    for poly in me.polygons:
        if poly.material_index not in idx:
            continue
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = (co.x / tx, co.y / ty)

# geometry, full size before the final fit to the lot
X0, X1 = -8.80, 8.80          # body outer faces
YF, YB = -3.85, 5.65          # body front / back outer faces
T = 0.36                      # wall thickness
EAVE_F, EAVE_B = -4.15, 5.95  # eave lines, i.e. the roof overhang edge
EAVE_Z = 5.20                 # roof plane height at the eave line
RIDGE_Y, RIDGE_Z = 0.90, 6.72
# The plane is at 5.29 where it crosses the wall faces; the wall stops at
# 5.24 so its top face is strictly below the plane - a wall top coplanar with
# the roof plane z-fights into a black band along the eave.
H = 5.24
SOFF_Z0, SOFF_Z1 = 5.06, 5.18

GLZ0, GLZ1 = 0.62, 3.30       # shopfront glazing
BAY = 6.30                    # glazed opening half-width
DOOR_HALF = 0.98              # double door, 1.96 m clear

CAN_Z0 = 3.72                 # porch soffit at the outer edge
CAN_Z1 = 3.90                 # porch soffit where it meets the wall
BEAM = 3.42                   # porch head-beam underside
RAF_T = 0.10                  # rafter depth


# ---------------------------------------------------------------------------
def new():
    # Kept to 12 slots deliberately. building_placer sums every model's
    # surface count against MAX_MATERIALS to budget colour variants for the
    # town, so a 22-slot building would eat the whole allowance by itself.
    # Trim, sills and the sign board all read as pale stone, so they share one
    # slot; glass, metalwork and the shop shell are merged the same way.
    names = ['Brick_Buff', 'Stone_Lintel', 'Concrete', 'Glass_Storefront',
             'Steel_Frame', SHINGLE_MAT, 'Timber_Awning', 'Paint_Yellow',
             'Paint_Navy', 'Shop_Backdrop', 'Shop_Prop', 'Light_Panel']
    b = {}
    for n in names:
        b[n] = MB(n, double=n.startswith('Glass'))
    b['Glass_Storefront'].double = False
    b['Glass_Storefront'].double = False
    return b


def finish(b, name):
    objs = []
    for key, mb in b.items():
        if mb.v:
            objs.append(mb.build(name + '_' + key))
    ob = join_as(objs, name)

    # outward normals: the box generator winds outward, custom prisms may not
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')

    # swap flat brick slots for the baked image material and project UVs
    me = ob.data
    for i, slot in enumerate(me.materials):
        if slot is None:
            continue
        if slot.name in L.BRICK_MATS:
            me.materials[i] = L.brick_image_material(slot.name)
        elif slot.name == SHINGLE_MAT:
            me.materials[i] = shingle_material()
    if any(m and m.name.endswith('_tex') for m in me.materials):
        L.brick_uv(ob)
    shingle_uv(ob)          # must run AFTER brick_uv: both project `_tex` slots
    return ob


# ---------------------------------------------------------------------------
# closed prisms.  Every custom quad-built form is emitted as a closed solid:
# a single-sided sheet has no back face, and normals_make_consistent cannot
# orient an open shell, so the underside would render black.
# ---------------------------------------------------------------------------
def hexa(b, top, bot):
    """Closed solid from two matching 4-point rings (top surface, underside)."""
    b.quad(top[0], top[1], top[2], top[3])
    b.quad(bot[3], bot[2], bot[1], bot[0])
    for i in range(4):
        j = (i + 1) % 4
        b.quad(top[i], top[j], bot[j], bot[i])


def slope_pt(x, s, ye, ze, yr, zr, dz=0.0):
    """Point at parameter s (0 = eave, 1 = ridge) on a roof slope, +dz up."""
    return (x, ye + (yr - ye) * s, ze + (zr - ze) * s + dz)


def roof_z_at(y):
    """Height of the roof plane at a given y, on whichever slope covers it.

    Rooftop plant has to sit ON the plane. A fixed height put the hatch and
    vents 0.3 m inside the back slope, where they rendered as dark patches
    flush with the shingles instead of as boxes standing on the roof.
    """
    if y <= RIDGE_Y:
        t = (y - EAVE_F) / (RIDGE_Y - EAVE_F)
    else:
        t = (EAVE_B - y) / (EAVE_B - RIDGE_Y)
    t = max(0.0, min(1.0, t))
    return EAVE_Z + (RIDGE_Z - EAVE_Z) * t


def slope_slab(b, xs0, xs1, ye, ze, yr, zr, s0, s1, dz, th):
    """A sloped slab: the roof plane itself, or one course band on it."""
    top = [slope_pt(xs0, s0, ye, ze, yr, zr, dz),
           slope_pt(xs1, s0, ye, ze, yr, zr, dz),
           slope_pt(xs1, s1, ye, ze, yr, zr, dz),
           slope_pt(xs0, s1, ye, ze, yr, zr, dz)]
    bot = [(p[0], p[1], p[2] - th) for p in top]
    hexa(b, top, bot)


def tri_prism_yz(b, ya, yb, ya2, za, zb, xa, xb):
    """Closed triangular prism, profile in the y-z plane, extruded in x."""
    p = [(ya, za), (yb, za), (ya2, zb)]
    fr = [(xb, y, z) for (y, z) in p]
    bk = [(xa, y, z) for (y, z) in p]
    b.tri(fr[0], fr[1], fr[2])
    b.tri(bk[2], bk[1], bk[0])
    for i in range(3):
        j = (i + 1) % 3
        b.quad(fr[i], fr[j], bk[j], bk[i])


# ===========================================================================
def build_hardware():
    b = new()
    brick = b['Brick_Buff']
    pil = b['Brick_Buff']
    painted = b['Brick_Buff']
    stone = b['Stone_Lintel']
    glass = b['Glass_Storefront']
    wing = b['Glass_Storefront']
    trim = b['Stone_Lintel']
    steel = b['Steel_Frame']
    chrome = b['Steel_Frame']
    roof = b[SHINGLE_MAT]
    metal = b['Steel_Frame']
    conc = b['Concrete']
    step = b['Concrete']
    timber = b['Timber_Awning']
    navy = b['Paint_Navy']
    yellow = b['Paint_Yellow']
    sign = b['Stone_Lintel']

    x0, x1, yf, yb = X0, X1, YF, YB

    F = Fac('x', yf, +1, T)          # street facade
    Bf = Fac('x', yb, -1, T)
    Lf = Fac('y', x0, +1, T)
    Rf = Fac('y', x1, -1, T)

    # ---- front wall ------------------------------------------------------
    F.wall(brick, x0, x1, 0, H, [
        (-BAY, -1.30, GLZ0, GLZ1),            # left plate glass
        (-DOOR_HALF, DOOR_HALF, 0.0, GLZ1),   # double door
        (1.30, BAY, GLZ0, GLZ1)])             # right plate glass

    # stall riser, a panel proud of the wall face so nothing is coplanar
    F.rect(painted, -BAY, BAY, -0.045, -0.004, 0.0, GLZ0 + 0.02)
    F.rect(stone, -BAY, BAY, -0.075, -0.030, GLZ0 + 0.02, GLZ0 + 0.10)

    # plate glass, set back in the reveal with mullions and a transom rail
    F.shop_glass(glass, steel, -BAY + 0.05, -1.30 - 0.05, GLZ0 + 0.04,
                 GLZ1, mulls=4, fw=0.10, l=REVEAL, transom=True)
    F.shop_glass(glass, steel, 1.30 + 0.05, BAY - 0.05, GLZ0 + 0.04,
                 GLZ1, mulls=4, fw=0.10, l=REVEAL, transom=True)
    # double entry door leaves
    F.door(glass, trim, steel, chrome, -DOOR_HALF + 0.01, -0.02, 2.62,
           l=0.10, push_bar=1.02)
    F.door(glass, trim, steel, chrome, 0.02, DOOR_HALF - 0.01, 2.62,
           l=0.10, push_bar=1.02)

    # masonry piers between the three openings
    for (pa, pb) in ((-1.30, -DOOR_HALF), (DOOR_HALF, 1.30)):
        F.rect(pil, pa, pb, -0.05, -0.004, 0.0, GLZ1 + 0.06)
        F.rect(stone, pa - 0.02, pb + 0.02, -0.07, -0.004, GLZ1 + 0.06,
               GLZ1 + 0.16)
    # shopfront head
    F.rect(stone, -BAY - 0.10, BAY + 0.10, -0.07, -0.004, GLZ1 + 0.16,
           GLZ1 + 0.30)

    # corner pilasters with quoins
    for (pa, pb) in ((x0, x0 + 0.52), (x1 - 0.52, x1)):
        F.rect(pil, pa, pb, -0.07, -0.004, 0.0, H - 0.22)
        F.rect(stone, pa - 0.02, pb + 0.02, -0.10, -0.004, H - 0.22, H - 0.08)
        F.rect(stone, pa - 0.02, pb + 0.02, -0.10, -0.004, 0.0, 0.20)
        for k in range(6):
            zz = 0.42 + k * 0.78
            F.rect(stone, pa - 0.03, pb + 0.03, -0.09, -0.004, zz, zz + 0.13)

    # upper wall: three clerestory windows above the canopy
    for uc in (-5.20, 0.0, 5.20):
        F.window(wing, trim, steel, uc - 0.85, uc + 0.85, 4.42, 5.08,
                 mulls=2, casing=0.07, l=0.13, sill=True)

    # rainwater goods at the corners
    for u in (x0 + 0.70, x1 - 0.70):
        F.rect(steel, u - 0.055, u + 0.055, -0.15, -0.02, 0.0, SOFF_Z0 - 0.06)
        F.rect(steel, u - 0.085, u + 0.085, -0.18, -0.02, 1.05, 1.14)
        F.rect(steel, u - 0.085, u + 0.085, -0.18, -0.02, 2.55, 2.64)

    # ---- side walls ------------------------------------------------------
    sd0, sd1 = yf + T + 0.30, yf + T + 1.34          # yard service door
    Lf.wall(brick, yf + T, yb - T, 0, H, [(yf + 1.9, yb - 1.4, 4.30, 5.00)])
    Rf.wall(brick, yf + T, yb - T, 0, H,
            [(yf + 1.9, yb - 1.4, 4.30, 5.00), (sd0, sd1, 0.0, 2.20)])
    Lf.window(wing, trim, steel, yf + 1.9, yb - 1.4, 4.30, 5.00,
              mulls=4, casing=0.07, l=0.13, sill=True)
    Rf.window(wing, trim, steel, yf + 1.9, yb - 1.4, 4.30, 5.00,
              mulls=4, casing=0.07, l=0.13, sill=True)
    # Yard door: a painted leaf in the navy slot, so it reads as a door rather
    # than as brick. It has to be a colour this model actually carries - after
    # the material merge there is no separate "painted timber" slot left.
    Rf.rect(steel, sd0 + 0.04, sd1 - 0.04, -0.05, -0.004, 0.0, 2.14)
    Rf.rect(navy, sd0 + 0.10, sd1 - 0.10, -0.068, -0.046, 0.06, 2.08)
    Rf.rect(stone, sd0 - 0.06, sd1 + 0.06, -0.09, -0.004, 2.14, 2.28)
    # handle and kick plate
    Rf.rect(chrome, sd1 - 0.26, sd1 - 0.18, -0.085, -0.066, 0.98, 1.10)
    Rf.rect(chrome, sd0 + 0.12, sd1 - 0.12, -0.082, -0.066, 0.06, 0.30)

    # ---- back wall: loading bay + strip windows --------------------------
    Bf.wall(brick, x0, x1, 0, H, [
        (-1.85, 1.85, 0.0, 3.15),
        (-7.10, -4.40, 4.10, 4.90),
        (4.40, 7.10, 4.10, 4.90)])
    # roller-shutter loading bay: frame, then laths
    Bf.rect(steel, -1.95, -1.85, 0.0, 0.16, 0.0, 3.28)
    Bf.rect(steel, 1.85, 1.95, 0.0, 0.16, 0.0, 3.28)
    Bf.rect(steel, -1.95, 1.95, 0.0, 0.16, 3.15, 3.28)
    # Shutter curtain. `l` is measured from the OUTER face inward, so a SMALL l
    # is nearer the street and draws in front. The first version put the dark
    # backing plate at l=0.03 and the light laths at l=0.07, which left the
    # plate covering every lath and the whole bay a flat navy rectangle.
    # Backing goes deepest, laths in front of it.
    Bf.rect(navy, -1.83, 1.83, 0.11, 0.15, 0.02, 3.10)
    for k in range(14):
        z = 0.06 + k * 0.222
        Bf.rect(conc, -1.82, 1.82, 0.03, 0.105, z, z + 0.196)
        Bf.rect(steel, -1.82, 1.82, 0.025, 0.032, z + 0.176, z + 0.196)
    # bottom rail and the head box that houses the roller
    Bf.rect(conc, -1.82, 1.82, 0.02, 0.10, 0.0, 0.10)
    Bf.rect(steel, -1.90, 1.90, 0.0, 0.20, 3.15, 3.36)
    for (ua, ub) in ((-7.10, -4.40), (4.40, 7.10)):
        Bf.glass(wing, ua, ub, 4.10, 4.90, 0.13)
        Bf.rect(steel, ua, ua + 0.09, 0.0, 0.18, 4.10, 4.90)
        Bf.rect(steel, ub - 0.09, ub, 0.0, 0.18, 4.10, 4.90)
        Bf.rect(steel, ua, ub, 0.0, 0.18, 4.82, 4.90)
        Bf.rect(steel, ua, ub, 0.0, 0.18, 4.10, 4.18)

    # ---- timber porch ----------------------------------------------------
    # Stack, bottom up: concrete pad 0-0.26, post 0.26-BEAM, head beam
    # BEAM-BEAM+0.22, rafters on top of it, porch deck 3.86-4.06, fascia.
    px_list = (-8.30, -2.85, 2.85, 8.30)
    for px in px_list:
        conc.box(px - 0.15, -5.84, 0.0, px + 0.15, -5.54, 0.26)
        timber.box(px - 0.079, -5.79, 0.26, px + 0.079, -5.49, BEAM)
        # knee brace from post to beam
        timber.box(px - 0.05, -5.76, BEAM - 0.44, px + 0.05, -5.64, BEAM - 0.02)
    # head beam along the porch front, and a tie back to the wall
    timber.box(-8.45, -5.86, BEAM, 8.45, -5.54, BEAM + 0.22)
    timber.box(-8.45, -5.74, BEAM + 0.02, 8.45, yf - 0.01, BEAM + 0.20)
    # rafters spanning the porch depth, sitting on the head beam
    nraf = 19
    for i in range(nraf):
        rx = -8.36 + 16.72 * i / (nraf - 1)
        timber.box(rx - 0.045, -5.94, BEAM + 0.22, rx + 0.045, yf - 0.02,
                   BEAM + 0.22 + RAF_T)
    # porch deck: shallow slope up to the wall, closed solid so the soffit is lit
    deck_lo, deck_hi = BEAM + 0.22 + RAF_T, BEAM + 0.30 + RAF_T
    slope_slab(timber, -8.48, 8.48, -6.02, deck_lo, yf + 0.06, deck_hi,
               0.0, 1.0, 0.0, 0.14)
    # Fascia board on the porch edge, then the sign. The sign panel must stand
    # IN FRONT of the frame it sits in, not inside it: the first version buried
    # a white board in the middle of a navy box and the elevation read as a
    # solid navy slab.
    timber.box(-8.50, -6.06, deck_lo - 0.03, 8.50, -5.96, deck_lo + 0.14)
    navy.box(-6.72, -6.14, 3.53, 6.72, -6.05, 4.05)       # frame, at the back
    yellow.box(-6.72, -6.16, 4.05, 6.72, -6.05, 4.11)     # accent stripe
    sign.box(-6.52, -6.20, 3.63, 6.52, -6.14, 3.97)       # lettering board

    # ---- gable roof ------------------------------------------------------
    roof_x0, roof_x1 = X0 - 0.09, X1 + 0.09
    for (ye, ze) in ((EAVE_F, EAVE_Z), (EAVE_B, EAVE_Z)):
        # One slab per slope, carrying the baked shingle tile. Its underside
        # clears the wall top: the plane at the wall face is at 5.29, so a
        # 0.17-thick slab reaches down to 5.12 and the wall head at 5.24 sits
        # inside the roof rather than flush with it.
        slope_slab(roof, roof_x0, roof_x1, ye, ze, RIDGE_Y, RIDGE_Z,
                   -0.010, 1.010, 0.0, 0.17)
    # ridge cap and eave fascias
    roof.box(roof_x0 - 0.01, RIDGE_Y - 0.22, RIDGE_Z - 0.03,
             roof_x1 + 0.01, RIDGE_Y + 0.22, RIDGE_Z + 0.10)
    metal.box(roof_x0 - 0.01, RIDGE_Y - 0.08, RIDGE_Z + 0.10,
              roof_x1 + 0.01, RIDGE_Y + 0.08, RIDGE_Z + 0.15)
    # Eave: a fascia board under the projecting roof edge with a gutter above
    # it. Both interpenetrate the 0.17 roof slab rather than sitting flush
    # against it - a shared plane is what renders as a black band.
    for ye in (EAVE_F, EAVE_B):
        sg = -1 if ye < 0 else 1
        metal.box(roof_x0, ye - 0.10 * sg, EAVE_Z + 0.02, roof_x1,
                  ye + 0.10 * sg, EAVE_Z + 0.17)
        timber.box(roof_x0, ye - 0.07 * sg, EAVE_Z - 0.14, roof_x1,
                   ye + 0.07 * sg, EAVE_Z + 0.06)
    # gable ends in brick, base tucked under the wall top
    for (xa, xb) in ((x0, x0 + T), (x1 - T, x1)):
        tri_prism_yz(brick, yf, yb, RIDGE_Y, H - 0.03, RIDGE_Z - 0.05,
                     xa, xb)
        # barge board on each gable rake
        for (ye, ze) in ((EAVE_F, EAVE_Z), (EAVE_B, EAVE_Z)):
            top = [slope_pt(xb, -0.01, ye, ze, RIDGE_Y, RIDGE_Z, 0.03),
                   slope_pt(xb + 0.07, -0.01, ye, ze, RIDGE_Y, RIDGE_Z, 0.03),
                   slope_pt(xb + 0.07, 1.01, ye, ze, RIDGE_Y, RIDGE_Z, 0.03),
                   slope_pt(xb, 1.01, ye, ze, RIDGE_Y, RIDGE_Z, 0.03)]
            bot = [(p[0], p[1], p[2] - 0.22) for p in top]
            hexa(timber, top, bot)
    # Rooftop plant, each box based on the plane under it and buried 0.12 into
    # the roof so no face is coplanar with the shingles.
    hy0, hy1 = 1.35, 2.75
    hz = roof_z_at((hy0 + hy1) * 0.5) - 0.12
    conc.box(-3.70, hy0, hz, -2.30, hy1, hz + 0.46)
    steel.box(-3.76, hy0 - 0.06, hz + 0.46, -2.24, hy1 + 0.06, hz + 0.52)
    for vx in (2.30, 3.70):
        vz = roof_z_at(2.38) - 0.10
        steel.box(vx - 0.28, 2.10, vz, vx + 0.28, 2.66, vz + 0.34)
        conc.box(vx - 0.34, 2.04, vz + 0.34, vx + 0.34, 2.72, vz + 0.40)

    # ---- lit sales floor -------------------------------------------------
    prop = b['Shop_Prop']
    gx0, gx1 = x0 + T + 0.03, x1 - T - 0.03
    gy0, gy1 = yf + T + 0.03, yb - T - 0.03
    ztop = 3.12
    runs = []
    # four back-to-back runs of gondola shelving with a capping shelf
    for k in range(4):
        xx = -6.30 + k * 3.30
        for dy in (0.90, 2.40, 3.90):
            runs.append((prop, xx, xx + 2.30, gy0 + dy, gy0 + dy + 0.62,
                         0.0, 1.62))
            runs.append((prop, xx - 0.05, xx + 2.35, gy0 + dy - 0.05,
                         gy0 + dy + 0.67, 1.62, 1.70))
    # timber checkout counter across the entry
    runs.append((prop, -2.60, 2.60, gy0 + 0.34, gy0 + 0.86, 0.0, 0.98))
    runs.append((timber, -2.66, 2.66, gy0 + 0.30, gy0 + 0.90, 0.98, 1.06))
    shop_interior(conc, b['Shop_Backdrop'], b['Shop_Backdrop'],
                  b['Light_Panel'], gx0, gx1, gy0, gy1, ztop,
                  light_rows=2, light_cols=7, props=runs)

    # ---- entrance apron and hard-standing --------------------------------
    conc.box(-8.44, -5.88, 0.0, 8.44, yf + 0.02, 0.10)
    step.box(-2.70, -6.00, 0.0, 2.70, -5.88, 0.10)
    step.box(-2.70, -6.06, 0.0, 2.70, -6.00, 0.05)
    # kerb along the front of the apron on both flanks
    conc.box(-8.44, -5.94, 0.0, -3.60, -5.88, 0.12)
    conc.box(3.60, -5.94, 0.0, 8.44, -5.88, 0.12)

    return finish(b, NAME)


# ---------------------------------------------------------------------------
def glb_json(path):
    with open(path, 'rb') as f:
        data = f.read()
    if data[:4] != b'glTF':
        raise RuntimeError('not a GLB: ' + path)
    ln = struct.unpack('<I', data[12:16])[0]
    return json.loads(data[20:20 + ln].decode('utf-8')), len(data)


def bbox_of(ob):
    mn = [1e9, 1e9, 1e9]
    mx = [-1e9, -1e9, -1e9]
    for v in ob.data.vertices:
        for i in range(3):
            mn[i] = min(mn[i], v.co[i])
            mx[i] = max(mx[i], v.co[i])
    return mn, mx


def fit_to_lot(ob, lot_w, lot_d):
    """Scale the plan so the model spans the lot exactly, centred on origin."""
    mn, mx = bbox_of(ob)
    sx = lot_w / (mx[0] - mn[0])
    sy = lot_d / (mx[1] - mn[1])
    cx, cy = (mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2
    for v in ob.data.vertices:
        v.co[0] = (v.co[0] - cx) * sx
        v.co[1] = (v.co[1] - cy) * sy
    return sx, sy


def main():
    reset()
    L._mat_cache.clear()
    os.makedirs(L.OUT_DIR, exist_ok=True)
    print('')
    print('=' * 74)
    print('HARDWARE STORE')
    print('blender', bpy.app.version_string, '| out:', L.OUT_DIR)
    print('=' * 74)

    ob = build_hardware()
    sx, sy = fit_to_lot(ob, LOT_W, LOT_D)
    nv, nt, mn, mx, mats = measure(ob)
    path = export([ob], NAME)

    print('BUILDING %s' % NAME)
    print('  object        %s' % ob.name)
    print('  vertices      %d' % nv)
    print('  triangles     %d' % nt)
    print('  bbox_min_xyz  %.3f %.3f %.3f' % tuple(mn))
    print('  bbox_max_xyz  %.3f %.3f %.3f' % tuple(mx))
    print('  size_xyz      %.3f %.3f %.3f' % (mx[0] - mn[0], mx[1] - mn[1],
                                               mx[2] - mn[2]))
    print('  lot_scale     %.4f %.4f' % (sx, sy))
    print('  materials(%d) %s' % (len(mats), ', '.join(mats)))
    print('  bytes         %d' % os.path.getsize(path))
    print('  path          %s' % path)

    doc, nbytes = glb_json(path)
    print('  glb_images    %d' % len(doc.get('images', [])))
    print('  glb_meshes    %d  prims %d' %
          (len(doc.get('meshes', [])),
           sum(len(m['primitives']) for m in doc.get('meshes', []))))

    ok = True
    if abs(mn[2]) > 0.001:
        print('  FAIL origin: lowest vertex z=%.4f' % mn[2])
        ok = False
    if not (2000 <= nt <= 12000):
        print('  WARN triangles %d outside 2000-12000' % nt)
    if len(mats) > 12:
        print('  WARN %d material slots, placer ceiling is 12' % len(mats))

    # second pass: re-import and measure, proving origin and scale survive
    reset()
    bpy.ops.import_scene.gltf(filepath=path)
    obs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    co = []
    for o in obs:
        co.extend([o.matrix_world @ v.co for v in o.data.vertices])
    bmn = [min(c[i] for c in co) for i in range(3)]
    bmx = [max(c[i] for c in co) for i in range(3)]
    print('  REIMPORT objects=%d verts=%d' % (len(obs), len(co)))
    print('    blender_bbox_min %.3f %.3f %.3f' % tuple(bmn))
    print('    blender_bbox_max %.3f %.3f %.3f' % tuple(bmx))
    print('    blender_size     %.3f %.3f %.3f' %
          (bmx[0] - bmn[0], bmx[1] - bmn[1], bmx[2] - bmn[2]))
    lo = [1e9] * 3
    hi = [-1e9] * 3
    for mesh in doc.get('meshes', []):
        for prim in mesh.get('primitives', []):
            acc = doc['accessors'][prim['attributes']['POSITION']]
            for k in range(3):
                lo[k] = min(lo[k], acc['min'][k])
                hi[k] = max(hi[k], acc['max'][k])
    print('    glb_json_min     %.3f %.3f %.3f   (gltf Y-up)' % tuple(lo))
    print('    glb_json_max     %.3f %.3f %.3f   (gltf Y-up)' % tuple(hi))
    print('DONE ok=%s' % ok)


if __name__ == '__main__':
    main()
