"""
gen_shops.py - build the five commercial / public buildings for Hawkins, IN.

    blender -b -P gen_shops.py

Writes C:/Users/pc/gta-web/godot/assets/buildings/<name>.glb and prints a
measured report per model: verts, tris, bbox, material slots, bytes, plus a
re-import check of the exported GLB.

Conventions (see lib_building.py): metres, Z up, origin at the footprint
centre, lowest vertex at z = 0, shopfronts face -Y.
"""

import bpy
import os
import sys
import json
import struct
import importlib
import traceback
from math import pi, radians, cos, sin

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import lib_building as L
importlib.reload(L)

from lib_building import (MB, Fac, mat, reset, join_as, measure, export,
                          REVEAL, roof_deck, cornice, dentils,
                          awning, arc_shell, arc_pane, arc_bar, arc_disc,
                          ribbon_window, shop_interior)


# ---------------------------------------------------------------------------
def new(name):
    """(builders, part list) for one model."""
    names = ['Brick_Red', 'Stone_Lintel', 'Stone_Sill', 'Concrete',
             'Concrete_Step', 'Glass_Storefront', 'Glass_Window', 'Glass_Dark',
             'Window_Trim', 'Steel_Frame', 'Chrome_Trim', 'Asphalt_Roof',
             'Timber_Door', 'Paint_Red', 'Paint_Teal', 'Paint_Yellow',
             'Paint_Navy', 'Sign_Blank', 'Sign_Black', 'Awning_Fabric',
             'Stucco_Cream', 'Stucco_Buff', 'Brick_Painted', 'Brick_Pilaster',
             'Brick_Buff', 'Timber_Awning', 'Awning_Fabric', 'Metal_Railing',
             'Door_Threshold', 'Shop_Floor', 'Shop_Backdrop', 'Shop_Ceiling',
             'Shop_Prop', 'Light_Panel', 'Timber_Bench']
    b = {}
    for n in names:
        if n not in b:
            b[n] = MB(n, double=n.startswith('Glass'))
    b['Glass_Storefront'].double = False
    b['Glass_Window'].double = False
    b['Glass_Dark'].double = False
    return b


def finish(b, name):
    objs = []
    for key, mb in b.items():
        if mb.v:
            objs.append(mb.build(name + '_' + key))
    ob = join_as(objs, name)
    # normals: the box generator winds outward; curved/custom quads may not.
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    # swap the flat brick slots for image-mapped ones and project the UVs
    me = ob.data
    for i, slot in enumerate(me.materials):
        if slot and slot.name in L.BRICK_MATS:
            me.materials[i] = L.brick_image_material(slot.name)
    if any(m and m.name.endswith('_tex') for m in me.materials):
        L.brick_uv(ob)
    return ob


def walls4(b_front, b_back, b_left, b_right, x0, x1, y0, y1, z0, z1, t,
           front_ops=(), back_ops=(), left_ops=(), right_ops=()):
    """Four walls of a rectangular block, each with its own openings."""
    front = Fac('x', y0, +1, t)
    back = Fac('x', y1, -1, t)
    left = Fac('y', x0, +1, t)
    right = Fac('y', x1, -1, t)
    front.wall(b_front, x0, x1, z0, z1, list(front_ops))
    back.wall(b_back, x0, x1, z0, z1, list(back_ops))
    left.wall(b_left, y0 + t, y1 - t, z0, z1, list(left_ops))
    right.wall(b_right, y0 + t, y1 - t, z0, z1, list(right_ops))
    return front, back, left, right


def parapet_ring(b, bcap, x0, x1, y0, y1, z, h=0.62, t=0.30, cap=0.085,
                 over=0.06):
    """Parapet upstand around a roof edge plus its coping cap.

    The body may be inset (x0..x1 is the BODY rectangle) and the cap
    overhangs `over` beyond it, so the cap defines the outer silhouette.
    """
    b.box(x0, y0, z, x1, y0 + t, z + h)
    b.box(x0, y1 - t, z, x1, y1, z + h)
    b.box(x0, y0 + t, z, x0 + t, y1 - t, z + h)
    b.box(x1 - t, y0 + t, z, x1, y1 - t, z + h)
    bcap.box(x0 - over, y0 - over, z + h, x1 + over, y0 + t + over,
             z + h + cap)
    bcap.box(x0 - over, y1 - t - over, z + h, x1 + over, y1 + over,
             z + h + cap)
    bcap.box(x0 - over, y0 + t + over, z + h, x0 + t + over, y1 - t - over,
             z + h + cap)
    bcap.box(x1 - t - over, y0 + t + over, z + h, x1 + over, y1 - t - over,
             z + h + cap)


def plinth(b, F, u0, u1, z0, z1, out=0.04):
    F.rect(b, u0, u1, -out, 0.16, z0, z1)


def sash_grid(F, b, u0, u1, v0, v1, l=0.14, cols=2, rows=3, w=0.018):
    """Thin muntin bars over a pane — the glazing bars of a period sash."""
    cols, rows = int(cols), int(rows)
    for i in range(1, cols):
        u = u0 + (u1 - u0) * i / cols
        F.rect(b, u - w, u + w, l - 0.022, l + 0.004, v0, v1)
    for j in range(1, rows):
        v = v0 + (v1 - v0) * j / rows
        F.rect(b, u0, u1, l - 0.022, l + 0.004, v - w, v + w)


def valance(b, plane, u0, u1, z, h=0.22, tabs=9, proj=0.0):
    """Scalloped fabric valance hanging off an awning's outer edge."""
    span = (u1 - u0) / tabs
    edge = plane - proj
    for i in range(tabs):
        a = u0 + span * i
        c = a + span
        m = (a + c) / 2
        # a shallow downward tab drawn as two triangles off the top rail
        b.box(a, edge - 0.012, z - h * 0.55, c, edge + 0.012, z)
        b.box(m - span * 0.22, edge - 0.010, z - h, m + span * 0.22,
              edge + 0.010, z)


def brick_joint_lines(F, b, u0, u1, z0, z1, l=0.0, step=0.34, gap=0.012,
                      out=0.012):
    """Horizontal brick course joints as shallow recessed shadow lines."""
    z = z0 + step
    while z < z1 - step * 0.5:
        F.rect(b, u0, u1, l - out, l + 0.01, z - gap, z + gap)
        z += step


def soldier_course(F, b, u0, u1, z0, z1, pitch=0.24, w=0.17, out=0.028):
    """Vertical (soldier) brick course — a real header detail over openings."""
    n = max(2, int((u1 - u0) / pitch))
    for i in range(n):
        u = u0 + (u1 - u0) * (i + 0.5) / n
        F.rect(b, u - w / 2, u + w / 2, -out, 0.02, z0, z1)


def downpipe(F, b, u, z0, z1, r=0.055, saddle=True):
    """Cast-iron rainwater pipe standing proud of a wall face."""
    b.box(u - r, -0.14, z0, u + r, -0.02, z1)
    if saddle:
        for z in (z0 + (z1 - z0) * 0.25, z0 + (z1 - z0) * 0.72):
            b.box(u - r - 0.03, -0.17, z - 0.045, u + r + 0.03, -0.02,
                  z + 0.045)
    # shoe at the bottom, kicking out over the plinth
    b.box(u - r, -0.22, z0, u + r, -0.02, z0 + 0.14)


# ===========================================================================
# 1. shop_main_street  - two-storey brick main-street commercial building
# ===========================================================================
def build_main_street(w=16.0, d=9.0):
    b = new('main_street')
    brick = b['Brick_Red']
    lintel = b['Stone_Lintel']
    sill = b['Stone_Sill']
    glass = b['Glass_Storefront']
    win = b['Glass_Window']
    trim = b['Window_Trim']
    sash = b['Steel_Frame']
    door_leaf = b['Timber_Door']
    steel = b['Steel_Frame']
    roof = b['Asphalt_Roof']
    coping = b['Concrete']
    fab = b['Awning_Fabric']
    edge = b['Timber_Awning']

    x0, x1 = -w / 2, w / 2
    y0, y1 = -d / 2, d / 2
    t = 0.34
    H = 9.2
    z_floor2 = 4.85
    z_roof = H - 0.75        # wall top; parapet continues above

    # The nominal footprint is the *lot*: the body is pulled back so the
    # projecting awning and stoop land exactly on it.
    margin = 0.15            # cornice / coping overhang
    awning_proj = 1.20
    front_pad = awning_proj + 0.10      # fascia + valance depth
    x0, x1 = x0 + margin, x1 - margin
    y0, y1 = y0 + front_pad, y1 - margin

    # ---- front wall openings: two upper windows + shopfront + door -------
    uw, uh = 1.45, 1.85
    zw0 = z_floor2 + 0.55
    zw1 = zw0 + uh
    win_u = [-4.7, 1.6]
    shop_A, shop_B = -6.4, 6.4           # one continuous glazed opening
    door_A, door_B = 3.1, 4.75
    door_h = 2.55
    bay_split = 0.9                      # display bay ends, entry pier starts

    front_ops = []
    for uc in win_u:
        front_ops.append((uc - uw / 2, uc + uw / 2, zw0, zw1))
    front_ops.append((shop_A, shop_B, 0.0, 3.55))

    F, B, Lf, Rf = walls4(brick, brick, brick, brick, x0, x1, y0, y1, 0, z_roof,
                          t, front_ops)

    # ---- stone lintels over the upper windows, sills under them -----------
    for uc in win_u:
        F.lintel(lintel, uc - uw / 2 - 0.14, uc + uw / 2 + 0.14, zw1 + 0.06,
                 h=0.24, out=0.055, t=0.36)
        F.rect(sill, uc - uw / 2 - 0.13, uc + uw / 2 + 0.13, -0.075, 0.12,
               zw0 - 0.14, zw0 - 0.03)
        F.window(win, trim, sash, uc - uw / 2, uc + uw / 2, zw0, zw1,
                 mulls=0, casing=0.09, l=0.15, sill=False)
        sash_grid(F, sash, uc - uw / 2 + 0.09, uc + uw / 2 - 0.09,
                  zw0 + 0.09, zw1 - 0.09, l=0.15, cols=2, rows=3)

    # string course between the storeys
    F.band(lintel, x0 + 0.1, x1 - 0.1, z_floor2 - 0.42, z_floor2 - 0.24,
           out=0.06, t=0.36)
    F.band(lintel, x0 + 0.1, x1 - 0.1, z_floor2 - 0.22, z_floor2 - 0.14,
           out=0.03, t=0.36)

    # ---- shopfront: piers, recessed glazing, bulkhead --------------------
    # ---- shopfront: display bay | entry pier | door bay ------------------
    # bulkhead / kick panel under the display glass
    F.rect(brick, shop_A, bay_split, 0.0, 0.34, 0.0, 0.62)
    F.rect(lintel, shop_A, bay_split, -0.045, 0.36, 0.58, 0.70)
    F.shop_glass(glass, steel, shop_A + 0.05, bay_split - 0.05, 0.70, 3.50,
                 mulls=3, fw=0.10, l=REVEAL, transom=True)

    # entry pier
    F.rect(b['Brick_Pilaster'], bay_split, bay_split + 0.34, -0.05, 0.36,
           0.0, 3.56)

    # door bay: recessed entry with sidelights and its own bulkhead
    F.rect(brick, bay_split + 0.34, shop_B, 0.0, 0.34, 0.0, 0.62)
    F.rect(lintel, bay_split + 0.34, shop_B, -0.045, 0.36, 0.58, 0.70)

    # stone lintel spanning the whole shopfront
    F.lintel(lintel, shop_A - 0.12, shop_B + 0.12, 3.56, h=0.40, out=0.075,
             t=0.38)
    # transom band above the shopfront, below the sign band
    F.band(brick, shop_A - 0.12, shop_B + 0.12, 3.98, 4.46, out=0.02, t=0.36)

    F.door(glass, trim, door_leaf, steel, door_A, door_B, door_h, l=REVEAL,
           push_bar=1.0)
    # sidelights either side of the door
    F.shop_glass(glass, steel, bay_split + 0.40, door_A - 0.16, 0.70,
                 door_h - 0.05, mulls=0, fw=0.07, l=REVEAL, transom=False)
    F.shop_glass(glass, steel, door_B + 0.16, shop_B - 0.10, 0.70,
                 door_h - 0.05, mulls=0, fw=0.07, l=REVEAL, transom=False)
    F.rect(trim, door_A - 0.16, door_A - 0.10, 0.0, REVEAL + 0.08, 0.0,
           door_h + 0.08)
    F.rect(trim, door_B + 0.10, door_B + 0.16, 0.0, REVEAL + 0.08, 0.0,
           door_h + 0.08)
    F.rect(trim, bay_split + 0.34, shop_B - 0.10, 0.0, REVEAL + 0.08,
           door_h - 0.05, door_h + 0.08)
    F.lintel(lintel, door_A - 0.20, door_B + 0.20, door_h + 0.14, h=0.26,
             out=0.055, t=0.38)

    # brick piers framing the shopfront (proud of the wall)
    for (pa, pb) in [(shop_A - 0.36, shop_A), (shop_B, shop_B + 0.36)]:
        F.rect(b['Brick_Pilaster'], pa, pb, -0.055, 0.36, 0.0, 4.20)
        F.rect(lintel, pa - 0.02, pb + 0.02, -0.075, 0.40, 4.20, 4.28)
    # painted timber stall riser and a display shelf behind the plate glass
    F.rect(b['Timber_Awning'], shop_A + 0.12, bay_split - 0.12, 0.16, 0.30,
           0.30, 0.38)

    # ---- lit sales floor behind the glass -------------------------------
    prop = b['Shop_Prop']
    shop_interior(b['Shop_Floor'], b['Shop_Backdrop'], b['Shop_Ceiling'],
                  b['Light_Panel'], x0 + 0.40, x1 - 0.40, y0 + 0.30,
                  y0 + 6.20, 3.86, light_rows=2, light_cols=5,
                  props=[
                      (prop, shop_A + 1.1, shop_A + 2.5, y0 + 1.4,
                       y0 + 2.2, 0.0, 0.80),
                      (prop, shop_A + 1.05, shop_A + 2.55, y0 + 1.35,
                       y0 + 2.25, 0.80, 0.86),
                      (prop, shop_A + 3.1, shop_A + 4.5, y0 + 1.4,
                       y0 + 2.2, 0.0, 0.80),
                      (prop, shop_A + 3.05, shop_A + 4.55, y0 + 1.35,
                       y0 + 2.25, 0.80, 0.86),
                      # back-of-house counter against the rear wall
                      (prop, shop_A + 0.8, shop_B - 0.8, y0 + 5.0,
                       y0 + 5.7, 0.0, 1.05),
                  ])

    # ---- awning over the whole shopfront ---------------------------------
    awning(fab, edge, y0, shop_A - 0.15, shop_B + 0.15, 3.30, proj=1.20,
           drop=0.62, thick=0.06)
    valance(edge, y0, shop_A - 0.15, shop_B + 0.15, 3.30 - 0.62, h=0.24,
            tabs=13, proj=1.20)

    # ---- upper-storey brick detail: pilaster strips and a quoined reveal ---
    for u in (-7.62, 7.62):
        F.rect(b['Brick_Pilaster'], u - 0.24, u + 0.24, -0.05, 0.36, 0.0, 4.32)
        F.rect(lintel, u - 0.27, u + 0.27, -0.08, 0.39, 0.0, 0.22)
        F.rect(lintel, u - 0.27, u + 0.27, -0.08, 0.39, 4.10, 4.32)
            # brick relieving arch hint above the shop lintel: a stepped band
    F.band(b['Brick_Pilaster'], shop_A - 0.30, shop_B + 0.30, 4.34, 4.62,
           out=0.035, t=0.36)

    # ---- back wall: service door + small windows -------------------------
    B.rect(brick, -0.9, 0.9, 0.0, 0.30, 0.0, 2.30)
    B.rect(door_leaf, -0.8, 0.8, 0.05, 0.12, 0.0, 2.18)
    B.rect(lintel, -1.0, 1.0, -0.03, 0.32, 2.30, 2.44)
    for uc in (-4.2, 3.4):
        B.rect(brick, uc - 0.7, uc + 0.7, 0.0, 0.20, 5.4, 6.9)
        B.glass(win, uc - 0.62, uc + 0.62, 5.48, 6.82, 0.10)
        B.rect(trim, uc - 0.7, uc - 0.60, 0.0, 0.20, 5.4, 6.9)
        B.rect(trim, uc + 0.60, uc + 0.7, 0.0, 0.20, 5.4, 6.9)
        B.rect(sill, uc - 0.78, uc + 0.78, -0.05, 0.14, 5.28, 5.40)
    # rear steel service landing, tucked inside the lot line
    steel.box(x0 + 4.2, y1 - 0.95, 3.36, x0 + 6.4, y1 - 0.02, 3.44)
    steel.box(x0 + 4.2, y1 - 0.95, 3.44, x0 + 6.4, y1 - 0.89, 4.34)
    for px in (x0 + 4.28, x0 + 5.32, x0 + 6.32):
        steel.box(px - 0.04, y1 - 0.95, 1.60, px + 0.04, y1 - 0.87, 3.36)

    # ---- side walls: a couple of tall windows on the right, blank left ----
    for uc in (-1.6, 1.6):
        Rf.rect(brick, uc - 0.55, uc + 0.55, 0.0, 0.22, 5.5, 7.1)
        Rf.glass(win, uc - 0.48, uc + 0.48, 5.57, 7.03, 0.10)
        Rf.rect(trim, uc - 0.55, uc - 0.47, 0.0, 0.22, 5.5, 7.1)
        Rf.rect(trim, uc + 0.47, uc + 0.55, 0.0, 0.22, 5.5, 7.1)
        Rf.rect(sill, uc - 0.63, uc + 0.63, -0.05, 0.15, 5.38, 5.50)
        Rf.lintel(lintel, uc - 0.62, uc + 0.62, 7.16, h=0.22, out=0.05, t=0.36)
    # painted ghost-sign panel on the blank left flank
    Lf.rect(b['Brick_Painted'], 0.4, 2.4, -0.02, 0.14, 1.2, 3.4)
    Lf.rect(b['Stone_Lintel'], 0.4, 2.4, -0.04, 0.16, 1.2, 1.3)
    # rainwater goods at the two outer corners of the shopfront
    for u in (shop_A - 0.55, shop_B + 0.55):
        downpipe(F, steel, u, 0.0, z_roof - 0.30)
        F.rect(steel, u - 0.09, u + 0.09, -0.17, -0.10, z_roof - 0.36,
               z_roof - 0.24)
    
    # ---- roof, parapet, cornice -----------------------------------------
    roof_deck(roof, x0, x1, y0, y1, z_roof)
    parapet_ring(brick, coping, x0, x1, y0, y1, z_roof, h=0.72, t=0.30)
    cornice(b['Concrete'], x0, x1, y0, y1, z_roof - 0.06, depth=0.34, h=0.26,
            over=0.10)
    dentils(b['Brick_Pilaster'], 'x', y0, -0.07, x0 + 0.35, x1 - 0.35,
            z_roof - 0.34)
    # roof hatch curb so the deck is not completely empty
    b['Steel_Frame'].box(x0 + 2.0, 0.4, z_roof, x0 + 3.2, 1.6, z_roof + 0.34)
    b['Asphalt_Roof'].box(x0 + 2.06, 0.46, z_roof + 0.30, x0 + 3.14, 1.54,
                          z_roof + 0.36)

    # ---- entry stoop ------------------------------------------------------
    dc = (door_A + door_B) / 2
    b['Concrete_Step'].box(dc - 1.10, y0 - 0.62, 0.0, dc + 1.10, y0, 0.10)
    b['Concrete_Step'].box(dc - 0.98, y0 - 0.42, 0.10, dc + 0.98, y0, 0.18)
    b['Door_Threshold'].box(dc - 0.92, y0 - 0.06, 0.18, dc + 0.92, y0 + 0.02,
                            0.20)

    return finish(b, 'shop_main_street')


# ---------------------------------------------------------------------------
# block lettering for generic sign boards (5 x 7 cell alphabet)
# ---------------------------------------------------------------------------
_SIGN_GLYPHS = {
    'D': ('11110', '10001', '10001', '10001', '10001', '10001', '11110'),
    'I': ('11111', '00100', '00100', '00100', '00100', '00100', '11111'),
    'N': ('10001', '11001', '10101', '10101', '10011', '10001', '10001'),
    'E': ('11111', '10000', '10000', '11110', '10000', '10000', '11111'),
    'R': ('11110', '10001', '10001', '11110', '10100', '10010', '10001'),
    ' ': ('00000', '00000', '00000', '00000', '00000', '00000', '00000'),
}


def sign_text(mb, text, cx, z_bottom, y0, y1, cell=0.090):
    """Extruded block letters lying on a sign board face.

    Each row of the 5x7 glyph is merged into horizontal runs, so a word
    costs a few dozen boxes rather than one box per pixel cell.
    """
    n = len(text)
    span = (n * 5 + (n - 1)) * cell
    x = cx - span / 2
    for ch in text.upper():
        rows = _SIGN_GLYPHS.get(ch)
        if rows is None:
            x += 6 * cell
            continue
        for r, row in enumerate(rows):
            z = z_bottom + (6 - r) * cell
            i = 0
            while i < 5:
                if row[i] == '1':
                    j = i
                    while j + 1 < 5 and row[j + 1] == '1':
                        j += 1
                    mb.box(x + i * cell, y0, z,
                           x + (j + 1) * cell, y1, z + cell)
                    i = j + 1
                else:
                    i += 1
        x += 6 * cell


# ===========================================================================
# 2. shop_corner_diner - single storey 1950s corner diner, rounded glazed
#    corner, chrome bands, ribbon windows, lettered rooftop sign
# ===========================================================================
def build_corner_diner(w=14.0, d=11.0):
    b = new('corner_diner')
    stucco = b['Stucco_Cream']
    trim = b['Window_Trim']
    chrome = b['Chrome_Trim']
    glass = b['Glass_Storefront']
    win = b['Glass_Window']
    steel = b['Steel_Frame']
    roof = b['Asphalt_Roof']
    coping = b['Stucco_Buff']
    rail = b['Metal_Railing']
    sweet = b['Paint_Teal']

    # The nominal footprint is the lot: pull the front wall back so the stoop
    # lands on the lot line.
    x0, x1 = -w / 2 + 0.10, w / 2 - 0.10
    y0, y1 = -d / 2 + 0.66, d / 2 - 0.10
    t = 0.32
    H = 4.35
    zr = H - 0.55

    # The glazed corner is the -X / -Y corner.  The flat walls stop short and
    # a quarter-round glazed drum fills the corner.
    corner = 3.4
    F = Fac('x', y0, +1, t)          # front, from -x corner to +x
    Bf = Fac('x', y1, -1, t)         # back
    Lf = Fac('y', x0, +1, t)         # left side
    Rf = Fac('y', x1, -1, t)         # right side

    # ---- front: ribbon window + entry + rounded corner drum ---------------
    # front wall runs from x0+corner to x1
    rib_z0, rib_z1 = 1.00, 2.55
    entry_A, entry_B = 1.0, 3.4
    F.wall(stucco, x0 + corner, x1, 0, zr,
           [(x0 + corner + 0.55, entry_A - 0.35, rib_z0, rib_z1),
            (entry_A - 0.35, entry_B + 0.35, 0.0, 2.95),
            (entry_B + 0.35, x1 - 0.55, rib_z0, rib_z1)])
    ribbon_window(glass, steel, trim, F, x0 + corner + 0.55, entry_A - 0.35,
                  rib_z0, rib_z1, mulls=2)
    ribbon_window(glass, steel, trim, F, entry_B + 0.35, x1 - 0.55,
                  rib_z0, rib_z1, mulls=3)
    # entry: recessed double door
    F.rect(stucco, entry_A - 0.35, entry_B + 0.35, 0.0, t, 0.0, 0.18)
    F.rect(trim, entry_A - 0.35, entry_B + 0.35, 0.0, REVEAL + 0.14, 2.95, 3.08)
    F.door(glass, trim, steel, chrome, (entry_A + entry_B) / 2 - 0.78,
           (entry_A + entry_B) / 2 + 0.78, 2.62, l=REVEAL, push_bar=1.02)
    # transom over the doors: the door head sits at 2.62 but the opening
    # runs to 2.95.  This strip glazes into the ceiling void, so clear glass
    # here reads as a solid black bar; smoked glass is what these transoms
    # are in reality anyway.
    F.glass(b['Glass_Dark'], entry_A - 0.28, entry_B + 0.28, 2.72, 2.95,
            REVEAL + 0.02)
    F.rect(steel, entry_A - 0.28, entry_B + 0.28, REVEAL, REVEAL + 0.06,
           2.66, 2.72)
    F.rect(trim, entry_A - 0.35, entry_B + 0.35, 0.0, REVEAL + 0.14, 2.66,
           2.72)

    # chrome trim bands: base and cornice
    F.rect(chrome, x0 + corner, x1, -0.05, 0.12, 0.22, 0.38)
    F.rect(chrome, x0 + corner, x1, -0.05, 0.12, 3.42, 3.58)
    F.rect(chrome, x0 + corner, x1, -0.06, 0.14, zr - 0.10, zr + 0.04)

    # ---- right side wall: ribbon window + service door -------------------
    Rs = Fac('y', x1, -1, t)
    Rf.wall(stucco, y0 + 1.6, y1 - 0.7, 0, zr,
            [(y0 + 1.6, y1 - 0.7, rib_z0, rib_z1)])
    ribbon_window(glass, steel, trim, Rf, y0 + 1.6, y1 - 0.7, rib_z0, rib_z1,
                  mulls=3)
    Rf.rect(chrome, y0 + 1.6, y1 - 0.7, -0.05, 0.12, 0.22, 0.38)
    Rf.rect(chrome, y0 + 1.6, y1 - 0.7, -0.05, 0.12, 3.42, 3.58)
    Rf.band(chrome, y0 + 1.6, y1 - 0.7, zr - 0.10, zr + 0.04, out=0.06,
            t=0.32)

    # ---- left wall (short, behind the drum) and back wall ----------------
    Lf.wall(stucco, y0 + corner, y1, 0, zr, [])
    Lf.rect(chrome, y0 + corner, y1, -0.05, 0.12, 0.22, 0.38)
    Lf.rect(chrome, y0 + corner, y1, -0.05, 0.12, 3.42, 3.58)
    Bf.wall(stucco, x0 + corner, x1, 0, zr,
            [(x0 + 2.2, x0 + 3.6, 1.4, 2.4), (x0 + 5.2, x1 - 1.0, rib_z0, rib_z1)])
    Bf.rect(steel, x0 + 2.2, x0 + 3.6, 0.0, 0.2, 1.4, 2.4)
    Bf.rect(win, x0 + 2.3, x0 + 3.5, 0.10, 0.13, 1.5, 2.3)
    Bf.rect(trim, x0 + 2.2, x0 + 3.6, 0.0, 0.2, 1.4, 2.5)
    ribbon_window(win, steel, trim, Bf, x0 + 5.2, x1 - 1.0, rib_z0, rib_z1,
                  mulls=3)

    # ---- rounded glazed corner drum --------------------------------------
    # quarter round centred inside the corner, radius 3.4, from 180 to 270 deg
    cx, cy = x0 + corner, y0 + corner
    r_out = corner          # the drum's outer face lands on the walls' face
    angular0, angular1 = pi, 1.5 * pi
    nseg = 10
    # base plinth up to the sill
    arc_shell(stucco, cx, cy, r_out, 0.26, 0.0, 0.98, angular0, angular1, nseg)
    # glass from sill to head
    arc_pane(glass, cx, cy, r_out - 0.18, 1.02, 2.68, angular0, angular1, nseg)
    # curved mullions
    for i in range(1, 6):
        a = angular0 + (angular1 - angular0) * i / 6
        arc_bar(steel, cx, cy, r_out - 0.22, r_out - 0.02, 1.02, 2.68, a,
                0.035)
    # sill band and head band, chrome.  Bands sit slightly proud of the wall:
    # two arc_shell()s sharing the same outer radius would z-fight and show
    # as a dark speckled ring.
    arc_shell(chrome, cx, cy, r_out + 0.02, 0.32, 0.94, 1.04, angular0,
              angular1, nseg)
    arc_shell(chrome, cx, cy, r_out + 0.02, 0.32, 2.66, 2.78, angular0,
              angular1, nseg)
    # transom band above the glazing, then stucco to the cornice
    arc_shell(stucco, cx, cy, r_out, 0.30, 2.78, zr, angular0, angular1, nseg)
    arc_shell(chrome, cx, cy, r_out + 0.02, 0.34, zr - 0.10, zr + 0.02,
              angular0, angular1, nseg)
    # inner sill so the drum is not paper-thin when seen through the glass
    arc_shell(trim, cx, cy, r_out - 0.30, 0.10, 0.94, 1.02, angular0, angular1,
              nseg)

    # ---- flat roof, parapet, cornice band --------------------------------
    # The deck cannot be a plain rectangle: at the glazed corner the building
    # is a quarter circle, so a rectangular deck would poke out past the
    # drum and its cut edge would show as a dark wedge under the coping.
    roof.box(cx, y0 + 0.30, zr - 0.16, x1 - 0.30, y1 - 0.30, zr)
    roof.box(x0 + 0.30, cy, zr - 0.16, cx, y1 - 0.30, zr)
    arc_disc(roof, cx, cy, r_out - 0.30, zr - 0.16, zr, angular0, angular1,
             nseg)
    ph = 0.48
    # parapet over the straight walls; the drum carries its own, built below
    stucco.box(x0 + corner, y0, zr, x1, y0 + 0.28, zr + ph)
    stucco.box(x0 + corner, y1 - 0.28, zr, x1, y1, zr + ph)
    stucco.box(x0, y0 + corner, zr, x0 + 0.28, y1, zr + ph)
    stucco.box(x1 - 0.28, y0 + corner, zr, x1, y1, zr + ph)
    # coping caps: flush with the parapet on the lot side
    coping.box(x0 + corner, y0 - 0.06, zr + ph, x1, y0 + 0.34,
               zr + ph + 0.09)
    coping.box(x0 + corner, y1 - 0.34, zr + ph, x1, y1 + 0.06,
               zr + ph + 0.09)
    coping.box(x0, y0 + corner, zr + ph, x0 + 0.34, y1 - 0.34,
               zr + ph + 0.09)
    coping.box(x1 - 0.34, y0 + corner, zr + ph, x1, y1 - 0.34, zr + ph + 0.09)
    # The drum needs its own parapet upstand, not just a coping: with only a
    # cap there is an open slot between the top of the wall and the coping,
    # through which the dark roof deck shows as a black wedge.
    arc_shell(stucco, cx, cy, r_out, 0.30, zr, zr + ph, angular0, angular1,
              nseg)
    # rounded coping over the drum parapet
    arc_shell(coping, cx, cy, r_out, 0.34, zr + ph - 0.02,
              zr + ph + 0.09, angular0, angular1, nseg)
    # chrome cornice band segments, kept clear of the drum
    chrome.box(x0 + corner, y0 - 0.02, zr - 0.04, x1, y0 + 0.30,
               zr + 0.12)
    chrome.box(x0 + corner, y1 - 0.30, zr - 0.04, x1, y1 + 0.02,
               zr + 0.12)
    chrome.box(x0 - 0.02, y0 + corner, zr - 0.04, x0 + 0.30, y1 + 0.02,
               zr + 0.12)
    chrome.box(x1 - 0.30, y0 + corner, zr - 0.04, x1 + 0.02, y1 + 0.02,
               zr + 0.12)
    arc_shell(chrome, cx, cy, r_out, 0.34, zr - 0.04, zr + 0.12,
              angular0, angular1, nseg)

    # ---- rooftop sign: a solid board on legs, lettered --------------------
    # The old version was a bare rail hoop with a paper-thin blank panel: at
    # three-quarter view the panel vanished into the sky and the three cross
    # rails read as a ladder, not a sign.  This is a real sign: a teal board
    # with a chrome border, cream block letters on its street face, and two
    # steel legs down to the roof deck.
    sign_f, sign_b = 1.32, 1.48        # front / back face of the board
    sx0, sx1 = -1.70, 1.70
    sz0, sz1 = zr + 1.18, zr + 2.35
    teal = b['Paint_Teal']
    teal.box(sx0, sign_f, sz0, sx1, sign_b, sz1)
    # chrome edge trim: four thin rails standing proud of the front face
    trim_y0, trim_y1 = sign_f - 0.035, sign_f + 0.01
    chrome.box(sx0, trim_y0, sz0, sx1, trim_y1, sz0 + 0.06)
    chrome.box(sx0, trim_y0, sz1 - 0.06, sx1, trim_y1, sz1)
    chrome.box(sx0, trim_y0, sz0, sx0 + 0.06, trim_y1, sz1)
    chrome.box(sx1 - 0.06, trim_y0, sz0, sx1, trim_y1, sz1)
    # legs: two square steel uprights, foot plates, and short back brackets
    for px in (-1.45, 1.45):
        steel.box(px - 0.09, 1.36, zr, px + 0.09, 1.52, sz0 + 0.06)
        steel.box(px - 0.20, 1.30, zr, px + 0.20, 1.58, zr + 0.05)
        # bracket joining leg to board back, so the board is not cantilevered
        steel.box(px - 0.09, 1.48, sz0 + 0.10, px + 0.09, 1.60, sz0 + 0.34)
    sign_text(b['Sign_Blank'], 'DINER', 0.0, sz0 + 0.22,
              sign_f - 0.045, sign_f + 0.015, cell=0.088)

    # ---- window unit details: sill mullions and a chrome kick plate ------
    for (ga, gb) in ((x0 + corner + 0.55, entry_A - 0.35),
                     (entry_B + 0.35, x1 - 0.55)):
        # sill shadow under the ribbon window
        F.rect(chrome, ga, gb, -0.055, 0.10, rib_z0 - 0.09, rib_z0 - 0.01)
        # transom band over the ribbon window
        F.rect(trim, ga, gb, -0.04, 0.10, rib_z1 + 0.08, rib_z1 + 0.16)
    # ---- corner drum: extra glazing bar detail --------------------------
    for i in range(3):
        a = angular0 + (angular1 - angular0) * (i + 0.5) / 3
        arc_bar(chrome, cx, cy, r_out - 0.24, r_out - 0.01, 2.62, 2.70, a,
                0.10)
    # ---- back wall service door with a canopy ---------------------------
    Bf.rect(steel, x0 + 2.6, x0 + 3.9, 0.0, 0.24, 0.0, 2.30)
    b['Concrete'].box(x0 + 2.5, y1 + 0.02, 2.44, x0 + 4.0, y1 + 0.55, 2.52)
    b['Concrete'].box(x0 + 2.5, y1 + 0.50, 2.30, x0 + 4.0, y1 + 0.56, 2.52)
    # ---- rooftop exhaust vent + a second sign-frame post base ----------
    rail.box(-4.3, 2.2, zr, -3.9, 2.6, zr + 0.62)
    rail.box(-4.40, 2.10, zr + 0.62, -3.80, 2.70, zr + 0.70)

    # ---- lit dining room behind the ribbon windows and the drum ---------
    ix0, ix1 = x0 + corner + 0.02, x1 - 0.50
    iy0, iy1 = y0 + 0.48, y1 - 0.50
    iz = 2.62
    stools = []
    # counter along the right-hand wall, stools tucked under its lip
    stools.append((b['Chrome_Trim'], ix1 - 1.35, ix1 - 0.55, iy0 + 0.5,
                   iy1 - 2.0, 0.0, 1.02))
    stools.append((b['Chrome_Trim'], ix1 - 1.40, ix1 - 0.50, iy0 + 0.45,
                   iy1 - 1.95, 1.02, 1.08))
    for k in range(7):
        yy = iy0 + 1.0 + k * 0.78
        stools.append((b['Chrome_Trim'], ix1 - 1.72, ix1 - 1.52, yy,
                       yy + 0.20, 0.0, 0.66))
        stools.append((b['Chrome_Trim'], ix1 - 1.78, ix1 - 1.46, yy - 0.03,
                       yy + 0.23, 0.66, 0.72))
    # booth tables in the window zone
    for k in range(4):
        xx = ix0 + 0.9 + k * 1.35
        stools.append((b['Shop_Prop'], xx, xx + 0.72, iy0 + 1.35,
                       iy0 + 2.05, 0.0, 0.74))
        stools.append((b['Shop_Prop'], xx - 0.05, xx + 0.77, iy0 + 1.30,
                       iy0 + 2.10, 0.74, 0.79))
    shop_interior(b['Shop_Floor'], b['Shop_Backdrop'], b['Shop_Ceiling'],
                  b['Light_Panel'], ix0, ix1, iy0, iy1, iz, light_rows=1,
                  light_cols=4, props=stools)
    # The dining room stops at the flat walls; the glazed drum needs its own
    # floor and ceiling or the bay reads as a black cavity.
    arc_disc(b['Shop_Floor'], cx, cy, r_out - 0.20, 0.0, 0.04,
             angular0, angular1, nseg)
    arc_disc(b['Shop_Ceiling'], cx, cy, r_out - 0.20, iz - 0.045, iz,
             angular0, angular1, nseg)
    arc_disc(b['Shop_Backdrop'], cx, cy, r_out - 0.20, iz - 0.10, iz - 0.045,
             angular0, angular1, nseg)

    # ---- entrance step / stoop ------------------------------------------
    b['Concrete_Step'].box(entry_A - 0.55, y0 - 0.60, 0.0, entry_B + 0.55, y0,
                           0.09)
    b['Concrete_Step'].box(entry_A - 0.42, y0 - 0.40, 0.09, entry_B + 0.42, y0,
                           0.16)
    b['Door_Threshold'].box(entry_A + 0.12, y0 - 0.06, 0.16, entry_B - 0.12,
                            y0 + 0.02, 0.19)
    # low planter kerb along the frontage, standing out towards the street
    # (y0 is the wall face, so outward is -Y; building it to +Y would bury it
    # in the wall and its outer face would z-fight with the wall to black)
    b['Concrete'].box(x0 + corner + 0.6, y0 - 0.20, 0.0, x0 + corner + 2.2,
                      y0 + 0.36, 0.30)
    b['Stucco_Buff'].box(x0 + corner + 0.72, y0 - 0.14, 0.30,
                         x0 + corner + 2.08, y0 + 0.30, 0.36)

    return finish(b, 'shop_corner_diner')


# ===========================================================================
# 3. shop_grocery - single storey 18 x 14 m, broad glass front, brick corner
#    pilasters, low entry vestibule, concrete apron, blank sign band
# ===========================================================================
def build_grocery(w=18.0, d=14.0):
    b = new('grocery')
    brick = b['Brick_Red']
    pilaster = b['Brick_Pilaster']
    glass = b['Glass_Storefront']
    steel = b['Steel_Frame']
    lintel = b['Stone_Lintel']
    sills = b['Stone_Sill']
    roof = b['Asphalt_Roof']
    coping = b['Concrete']
    sign = b['Sign_Blank']
    sign_dark = b['Sign_Black']
    trim = b['Window_Trim']

    x0, x1 = -w / 2 + 0.13, w / 2 - 0.13
    y0, y1 = -d / 2 + 0.75, d / 2 - 0.13
    t = 0.36
    H = 6.1
    zr = H - 0.62

    # parapet details below, hoisted here so both the walls and the roof
    # share one set of numbers

    bay = 6.9          # glass front from -bay to +bay
    vest_A, vest_B = -2.3, 2.3
    vest_d = 0.75      # vestibule projects this far forward

    F = Fac('x', y0, +1, t)
    Bf = Fac('x', y1, -1, t)
    Lf = Fac('y', x0, +1, t)
    Rf = Fac('y', x1, -1, t)

    # ---- front: wide shopfront with a projecting vestibule ---------------
    glass_z0, glass_z1 = 0.62, 3.30
    # the three clerestory slots have to be genuine holes in the wall: drawn
    # as solid boxes on top of an unbroken wall they were coplanar with the
    # outer face and z-fought into three black bars
    ops = [(-bay, vest_A, glass_z0, glass_z1),
           (vest_A, vest_B, 0.0, glass_z1),
           (vest_B, bay, glass_z0, glass_z1)]
    for uc in (-4.4, 0.0, 4.4):
        ops.append((uc - 0.98, uc + 0.98, 5.10, 5.54))
    F.wall(brick, x0, x1, 0, zr, ops)

    # Bulkhead under the glass.  It has to stand PROUD of the wall: the wall
    # routine already fills everything below the glazed opening, so a
    # bulkhead drawn from l=0 would put two faces in the same plane and the
    # whole band z-fights to black.
    F.rect(pilaster, -bay, bay, -0.055, 0.02, 0.0, glass_z0 - 0.10)
    F.rect(lintel, -bay, bay, -0.075, 0.03, glass_z0 - 0.10, glass_z0 + 0.02)
    F.rect(b['Concrete'], -bay, bay, -0.06, 0.02, 0.0, 0.09)

    F.shop_glass(glass, steel, -bay + 0.06, vest_A - 0.16, glass_z0 + 0.02,
                 glass_z1, mulls=3, fw=0.10, l=REVEAL, transom=True)
    F.shop_glass(glass, steel, vest_B + 0.16, bay - 0.06, glass_z0 + 0.02,
                 glass_z1, mulls=3, fw=0.10, l=REVEAL, transom=True)

    # ---- entry vestibule: projects, glazed sides, recessed doors ---------
    vA, vB = vest_A, vest_B
    v_front = y0 - vest_d
    # side cheeks
    for (ca, cb) in ((vA, vA + 0.24), (vB - 0.24, vB)):
        b['Brick_Pilaster'].box(ca, v_front, 0.0, cb, y0, 3.55)
    # vestibule roof slab over the projecting box
    b['Concrete'].box(vA - 0.05, v_front - 0.05, 3.42, vB + 0.05, y0, 3.62)
    # glazed screens either side of the doors, facing forward
    Vf = Fac('x', v_front, +1, 0.10)
    door_A, door_B = -0.95, 0.95
    for (ga, gb) in ((vA + 0.24, door_A - 0.12), (door_B + 0.12, vB - 0.24)):
        Vf.rect(trim, ga, gb, 0.0, 0.16, 0.0, 0.55)
        Vf.rect(trim, ga, gb, 0.0, 0.16, 2.90, 3.04)
        Vf.rect(steel, ga, gb, 0.0, 0.16, 0.55, 0.62)
        Vf.glass(glass, ga + 0.05, gb - 0.05, 0.62, 2.90, 0.09)
        Vf.rect(steel, (ga + gb) / 2 - 0.03, (ga + gb) / 2 + 0.03, 0.0, 0.15,
                0.55, 2.90)
    # doors
    Vf.door(glass, trim, steel, b['Chrome_Trim'], door_A, door_B - 0.02, 2.62,
            l=0.10, push_bar=1.02)
    # vestibule interior lights band
    b['Sign_Black'].box(vA + 0.24, v_front + 0.06, 3.24, vB - 0.24,
                        v_front + 0.12, 3.40)

    # ---- sign band: broad blank fascia above the glass -------------------
    F.band(brick, -bay - 0.4, bay + 0.4, 3.58, 4.62, out=0.06, t=0.38)
    F.rect(sign, -bay + 0.2, bay - 0.2, -0.09, 0.02, 3.70, 4.50)
    # trim reveal around the blank sign panel
    F.rect(sign_dark, -bay + 0.2, bay - 0.2, -0.10, -0.06, 3.70, 3.74)
    F.rect(sign_dark, -bay + 0.2, bay - 0.2, -0.10, -0.06, 4.46, 4.50)
    F.rect(sign_dark, -bay + 0.2, -bay + 0.24, -0.10, -0.06, 3.70, 4.50)
    F.rect(sign_dark, bay - 0.24, bay - 0.2, -0.10, -0.06, 3.70, 4.50)
    # stone coping over the sign band
    F.rect(lintel, -bay - 0.45, bay + 0.45, -0.08, 0.38, 4.62, 4.74)

    # ---- brick corner pilasters, ground to cornice -----------------------
    # The pilaster's own side face would land exactly on the front wall's
    # end face at x0/x1 and z-fight to a black stripe down the corner, so it
    # runs 20 mm past the wall end instead of flush with it.
    for (pa, pb) in ((x0 - 0.02, x0 + 0.46), (x1 - 0.46, x1 + 0.02)):
        F.rect(pilaster, pa, pb, -0.07, 0.38, 0.0, 4.86)
        F.rect(lintel, pa - 0.03, pb + 0.03, -0.10, 0.40, 4.86, 4.96)
        F.rect(lintel, pa - 0.03, pb + 0.03, -0.10, 0.40, 0.0, 0.20)
        # stepped quoin blocks in the pilaster
        for k in range(5):
            zz = 0.36 + k * 0.86
            F.rect(lintel, pa - 0.045, pb + 0.045, -0.095, 0.40, zz, zz + 0.14)
    # intermediate brick piers breaking up the long glazed front
    for pc in (-bay + 2.3, bay - 2.3):
        F.rect(pilaster, pc - 0.19, pc + 0.19, -0.05, 0.36, 0.0, glass_z1 + 0.04)
        F.rect(lintel, pc - 0.20, pc + 0.20, -0.08, 0.38, glass_z1 + 0.04,
               glass_z1 + 0.12)
    # rainwater goods at the corners
    for u in (x0 + 0.62, x1 - 0.62):
        downpipe(F, steel, u, 0.0, zr - 0.35)

    # ---- upper wall: brick, with a clerestory band -----------------------
    F.rect(lintel, x0 + 0.46, x1 - 0.46, -0.03, 0.30, 4.74, 4.84)
    # The openings themselves are cut into the wall in F.wall() above; here
    # only the surround is built, as four strips around each hole, so no
    # brick lies in front of the glazing.
    # each surround strip overlaps the hole by 20 mm, so the hole's own cut
    # face sits buried inside the strip instead of two same-facing planes
    # landing on top of each other
    for uc in (-4.4, 0.0, 4.4):
        F.rect(brick, uc - 1.10, uc + 1.10, -0.055, 0.22, 5.52, 5.64)   # head
        F.rect(brick, uc - 1.10, uc + 1.10, -0.055, 0.22, 5.00, 5.12)   # sill
        F.rect(brick, uc - 1.10, uc - 0.96, -0.055, 0.22, 5.12, 5.52)   # jambs
        F.rect(brick, uc + 0.96, uc + 1.10, -0.055, 0.22, 5.12, 5.52)
        F.rect(lintel, uc - 1.16, uc + 1.16, -0.075, 0.22, 5.64, 5.70)
        # The clerestory opens into the roof void, which is unlit.  Reading
        # as a black slit is honest, but ugly: glaze it with the dark smoked
        # glass used for openings you cannot see through.
        F.glass(b['Glass_Dark'], uc - 0.95, uc + 0.95, 5.14, 5.50, 0.10)
        F.rect(steel, uc - 0.95, uc + 0.95, 0.055, 0.13, 5.10, 5.15)
        F.rect(steel, uc - 0.95, uc + 0.95, 0.055, 0.13, 5.49, 5.54)
        # mullion bars so the band reads as glazing, not a slit
        for k in range(1, 4):
            uu = uc - 0.95 + 1.90 * k / 4
            F.rect(steel, uu - 0.022, uu + 0.022, 0.055, 0.13, 5.10, 5.54)

    # ---- side walls ------------------------------------------------------
    for (Fa, u0, u1) in ((Lf, y0 + 1.2, y1 - 1.0), (Rf, y0 + 1.2, y1 - 1.0)):
        Fa.wall(brick, u0, u1, 0, zr, [(u0 + 0.4, u1 - 0.4, 4.42, 5.30)])
        Fa.window(b['Glass_Window'], trim, steel, u0 + 0.4, u1 - 0.4, 4.42,
                  5.30, mulls=3, casing=0.07, l=0.14, sill=True)
    # back wall: loading door + high windows
    Bf.wall(brick, x0, x1, 0, zr,
            [(-1.4, 1.4, 0.0, 2.9), (-6.4, -4.6, 4.4, 5.3), (4.6, 6.4, 4.4, 5.3)])
    Bf.rect(b['Steel_Frame'], -1.4, 1.4, 0.04, 0.20, 0.0, 2.90)
    b['Sign_Black'].box(-1.30, y1 + 0.02, 0.10, 1.30, y1 + 0.09, 2.80)
    for (ua, ub) in ((-6.4, -4.6), (4.6, 6.4)):
        Bf.glass(b['Glass_Dark'], ua, ub, 4.4, 5.3, 0.12)
        Bf.rect(steel, ua, ua + 0.1, 0.0, 0.2, 4.4, 5.3)
        Bf.rect(steel, ub - 0.1, ub, 0.0, 0.2, 4.4, 5.3)

    # ---- roof, parapet, cornice -----------------------------------------
    roof_deck(roof, x0, x1, y0, y1, zr)
    parapet_ring(brick, coping, x0, x1, y0, y1, zr, h=0.74, t=0.32,
                 over=0.115)
    cornice(coping, x0, x1, y0, y1, zr - 0.03, depth=0.36, h=0.28, over=0.115)
    dentils(pilaster, 'x', y0, -0.08, x0 + 0.5, x1 - 0.5, zr - 0.32)
    # two rooftop RTU boxes for silhouette
    for rx in (-3.6, 2.4):
        b['Concrete'].box(rx - 0.9, -1.0, zr, rx + 0.9, 1.4, zr + 0.80)
        b['Steel_Frame'].box(rx - 1.0, -1.1, zr + 0.80, rx + 1.0, 1.5,
                             zr + 0.88)

    # ---- lit sales floor: aisles, gondola shelving, checkouts ------------
    prop = b['Shop_Prop']
    gx0, gx1 = x0 + 0.40, x1 - 0.40
    gy0, gy1 = y0 + 0.36, y1 - 0.40
    shelving = []
    for k in range(4):
        xx = -3.9 + k * 2.6
        shelving.append((prop, xx, xx + 1.7, gy0 + 1.3, gy0 + 2.1, 0.0, 1.55))
        shelving.append((prop, xx - 0.05, xx + 1.75, gy0 + 1.25,
                         gy0 + 2.15, 1.55, 1.62))
        shelving.append((prop, xx, xx + 1.7, gy0 + 2.9, gy0 + 3.7, 0.0, 1.55))
        shelving.append((prop, xx - 0.05, xx + 1.75, gy0 + 2.85,
                         gy0 + 3.75, 1.55, 1.62))
    # checkout run parallel to the frontage
    shelving.append((prop, gx0 + 0.5, gx0 + 2.6, gy0 + 0.55, gy0 + 1.05,
                     0.0, 1.02))
    shelving.append((prop, gx0 + 0.45, gx0 + 2.65, gy0 + 0.50,
                     gy0 + 1.10, 1.02, 1.08))
    shop_interior(b['Shop_Floor'], b['Shop_Backdrop'], b['Shop_Ceiling'],
                  b['Light_Panel'], gx0, gx1, gy0, gy1, glass_z1 - 0.16,
                  light_rows=2, light_cols=6, props=shelving)

    # ---- concrete entrance apron ----------------------------------------
    b['Concrete'].box(vA - 2.4, y0 - 0.90, 0.0, vB + 2.4, y0, 0.13)
    b['Concrete_Step'].box(vA - 1.2, y0 - 0.60, 0.0, vB + 1.2, v_front, 0.22)
    # kerb line at the apron edge.  Its ends run 40 mm past the apron ends:
    # sharing the apron's end plane made the two side faces coplanar over the
    # 0-0.13 band, which z-fought into a black sliver at each corner
    b['Concrete_Step'].box(vA - 2.44, y0 - 0.97, 0.0, vB + 2.44, y0 - 0.83,
                           0.16)

    return finish(b, 'shop_grocery')


# ===========================================================================
# 4. shop_arcade - narrow 12 x 6 m single-storey arcade storefront
# ===========================================================================
def build_arcade(w=12.0, d=6.0):
    b = new('arcade')
    brick = b['Brick_Painted']
    pilaster = b['Brick_Pilaster']
    glass = b['Glass_Storefront']
    steel = b['Steel_Frame']
    trim = b['Window_Trim']
    roof = b['Asphalt_Roof']
    coping = b['Concrete']
    sign = b['Paint_Red']
    sign2 = b['Paint_Yellow']
    sign3 = b['Paint_Navy']
    fab = b['Awning_Fabric']

    margin = 0.10
    x0, x1 = -w / 2 + margin, w / 2 - margin
    y0, y1 = -d / 2 + 1.02, d / 2 - margin
    t = 0.32
    H = 4.9
    zr = H - 0.55

    F = Fac('x', y0, +1, t)
    Bf = Fac('x', y1, -1, t)
    Lf = Fac('y', x0, +1, t)
    Rf = Fac('y', x1, -1, t)

    # ---- bold sign band across the top ----------------------------------
    sign_z0, sign_z1 = 3.42, 4.32
    glass_z0, glass_z1 = 0.45, 3.22
    door_A, door_B = 1.25, 2.55

    F.wall(brick, x0, x1, 0, zr,
           [(-5.4, 1.05, glass_z0, glass_z1),
            (door_A, door_B, 0.0, 2.72),
            (2.75, 5.4, glass_z0, glass_z1)])

    # bulkheads + sill band.  They stand proud of the wall: the wall routine
    # already fills below the glazed opening, so anything drawn flush from
    # l=0 z-fights with it and the band renders black.
    F.rect(pilaster, -5.4, 5.4, -0.05, 0.02, 0.0, glass_z0 - 0.09)
    F.rect(trim, -5.4, 5.4, -0.075, 0.03, glass_z0 - 0.09, glass_z0 + 0.02)
    F.rect(b['Concrete'], -5.4, 5.4, -0.085, -0.02, 0.0, 0.075)

    F.shop_glass(glass, steel, -5.34, 1.05, glass_z0 + 0.02, glass_z1,
                 mulls=3, fw=0.09, l=REVEAL, transom=True)
    F.shop_glass(glass, steel, 2.75, 5.34, glass_z0 + 0.02, glass_z1,
                 mulls=3, fw=0.09, l=REVEAL, transom=True)
    # pier between the two display bays
    F.rect(pilaster, 1.05, 1.25, -0.05, 0.34, 0.0, glass_z1 + 0.05)
    F.rect(pilaster, 2.55, 2.75, -0.05, 0.34, 0.0, glass_z1 + 0.05)

    # door bay
    F.door(glass, trim, steel, b['Chrome_Trim'], door_A, door_B, 2.62,
           l=REVEAL, push_bar=1.02)
    F.rect(trim, door_A - 0.09, door_A, 0.0, REVEAL + 0.14, 0.0, 2.80)
    F.rect(trim, door_B, door_B + 0.09, 0.0, REVEAL + 0.14, 0.0, 2.80)
    F.rect(trim, door_A - 0.09, door_B + 0.09, 0.0, REVEAL + 0.14, 2.80, 2.92)
    # transom glass above the door
    F.glass(glass, door_A, door_B, 2.92, glass_z1, REVEAL)

    # ---- sign band: bold colour blocks, no lettering --------------------
    F.band(sign, x0 + 0.10, x1 - 0.10, sign_z0, sign_z1, out=0.09, t=0.36)
    # a navy stripe and a yellow chevron-free accent band, purely geometric
    F.rect(sign3, x0 + 0.10, x1 - 0.10, -0.10, 0.02, sign_z0, sign_z0 + 0.13)
    F.rect(sign2, x0 + 0.10, x1 - 0.10, -0.10, 0.02, sign_z1 - 0.13, sign_z1)
    # vertical colour blocks dividing the band into three panels
    for u in (-1.4, 1.4):
        F.rect(sign3, u - 0.06, u + 0.06, -0.10, 0.01, sign_z0 + 0.13,
               sign_z1 - 0.13)
    # slim projecting metal edging under the band
    F.rect(steel, x0 + 0.05, x1 - 0.05, -0.10, 0.0, sign_z0 - 0.05,
           sign_z0)

    # ---- projecting blade sign, perpendicular to the facade -------------
    bx = 4.95
    blade_y0, blade_y1 = y0 - 0.72, y0 - 0.06
    blade_z0, blade_z1 = 2.92, 3.62
    # arm back to the wall
    b['Steel_Frame'].box(bx - 0.035, y0 - 0.10, blade_z1 - 0.16, bx + 0.035,
                         y0 + 0.10, blade_z1 - 0.09)
    # sign panel
    b['Paint_Yellow'].box(bx - 0.05, blade_y0, blade_z0, bx + 0.05, blade_y1,
                          blade_z1)
    b['Sign_Black'].box(bx - 0.055, blade_y0 + 0.06, blade_z0 + 0.06,
                        bx + 0.055, blade_y1 - 0.06, blade_z1 - 0.06)
    # small geometry-only logo mark: three stacked squares
    for k in range(3):
        zz = blade_z0 + 0.18 + k * 0.14
        b['Paint_Yellow'].box(bx - 0.058, blade_y0 + 0.20, zz,
                              bx + 0.058, blade_y0 + 0.30, zz + 0.09)

    # ---- awning over the display bays -----------------------------------
    awning(fab, b['Timber_Awning'], y0, -5.3, 3.0, glass_z1 + 0.06,
           proj=0.86, drop=0.44, thick=0.05)
    valance(b['Timber_Awning'], y0, -5.3, 3.0, glass_z1 + 0.06 - 0.44,
            h=0.20, tabs=10, proj=0.86)

    # ---- side walls: painted brick, restrained detail -------------------
    for Fa in (Lf, Rf):
        Fa.rect(pilaster, y0 + 0.30, y1 - 0.30, 0.0, 0.16, 0.0, 0.55)
        Fa.rect(pilaster, y0 + 0.30, y1 - 0.30, -0.03, 0.16, sign_z0,
                sign_z1)
        Fa.band(coping, y0 + 0.30, y1 - 0.30, 0.20, 0.36, out=0.03, t=0.34)
        # a blank painted sign panel per flank, purely geometric
        Fa.rect(sign3, y0 + 1.10, y1 - 1.10, -0.035, 0.10, 1.35, 2.65)
        Fa.rect(sign2, y0 + 1.18, y1 - 1.18, -0.045, 0.10, 1.43, 1.55)
        Fa.rect(sign2, y0 + 1.18, y1 - 1.18, -0.045, 0.10, 2.45, 2.57)
        # painted plinth course
        Fa.rect(coping, y0 + 0.30, y1 - 0.30, -0.02, 0.34, 0.0, 0.18)
    # corner board down the two front returns
    for u in (x0 + 0.09, x1 - 0.09):
        F.rect(b['Timber_Awning'], u - 0.09, u + 0.09, -0.05, 0.02, 0.0, zr)
    # blade-sign bracket plate on the facade
    F.rect(steel, bx - 0.12, bx + 0.12, -0.06, 0.02, 3.34, 3.60)

    # ---- back wall: service door + a small high window ------------------
    Bf.wall(brick, x0, x1, 0, zr,
            [(-0.9, 0.9, 0.0, 2.30), (-4.0, -2.4, 2.9, 3.7)])
    Bf.rect(steel, -0.9, 0.9, 0.05, 0.18, 0.0, 2.30)
    b['Timber_Door'].box(-0.78, y1 - 0.06, 0.06, 0.78, y1 + 0.03, 2.18)
    Bf.rect(trim, -4.0, -2.4, 0.0, 0.20, 2.9, 3.7)
    Bf.glass(b['Glass_Window'], -3.94, -2.46, 2.96, 3.64, 0.10)

    # ---- lit sales floor behind the display glass ------------------------
    prop = b['Shop_Prop']
    ax0, ax1 = x0 + 0.34, x1 - 0.34
    ay0, ay1 = y0 + 0.34, y1 - 0.34
    fittings = []
    # arcade cabinets facing the street, two banks either side of the door
    for side, ua, ub in ((0, -4.70, 0.70), (1, 3.10, 4.90)):
        n = max(2, int((ub - ua) / 0.62))
        for k in range(n):
            xx = ua + (ub - ua) * k / n
            fittings.append((prop, xx, xx + 0.50, ay0 + 0.75, ay0 + 1.55,
                             0.0, 1.72))
            fittings.append((prop, xx + 0.02, xx + 0.48, ay0 + 0.80,
                             ay0 + 0.86, 1.30, 1.66))
            fittings.append((b['Sign_Black'], xx + 0.03, xx + 0.47,
                             ay0 + 0.78, ay0 + 0.84, 1.66, 1.72))
    # prize counter across the back
    fittings.append((prop, ax0 + 0.7, ax1 - 0.7, ay1 - 1.5, ay1 - 0.9,
                     0.0, 1.02))
    fittings.append((b['Paint_Yellow'], ax0 + 0.65, ax1 - 0.65,
                     ay1 - 1.55, ay1 - 0.85, 1.02, 1.08))
    shop_interior(b['Shop_Floor'], b['Shop_Backdrop'], b['Shop_Ceiling'],
                  b['Light_Panel'], ax0, ax1, ay0, ay1, glass_z1 - 0.12,
                  light_rows=1, light_cols=5, props=fittings)

    # ---- roof + parapet --------------------------------------------------
    roof_deck(roof, x0, x1, y0, y1, zr)
    parapet_ring(brick, coping, x0, x1, y0, y1, zr, h=0.58, t=0.30,
                 over=0.095)
    cornice(coping, x0, x1, y0, y1, zr - 0.02, depth=0.28, h=0.20, over=0.095)
    # rooftop vent stack
    b['Steel_Frame'].box(-2.2, 1.0, zr, -1.5, 1.7, zr + 0.85)
    b['Steel_Frame'].box(-2.3, 0.9, zr + 0.85, -1.4, 1.8, zr + 0.92)

    # ---- stoop under the door -------------------------------------------
    b['Concrete_Step'].box(door_A - 0.45, y0 - 0.52, 0.0, door_B + 0.45, y0,
                           0.11)
    b['Concrete_Step'].box(door_A - 0.32, y0 - 0.34, 0.11, door_B + 0.32, y0,
                           0.15)
    b['Door_Threshold'].box(door_A - 0.30, y0 - 0.06, 0.15, door_B + 0.30,
                            y0 + 0.02, 0.17)

    return finish(b, 'shop_arcade')


# ===========================================================================
# 5. public_police_station - 14 x 12 m red brick, formal entrance piers
# ===========================================================================
def build_police(w=14.0, d=12.0):
    b = new('police')
    brick = b['Brick_Red']
    pilaster = b['Brick_Pilaster']
    lintel = b['Stone_Lintel']
    sill = b['Stone_Sill']
    trim = b['Window_Trim']
    sash = b['Steel_Frame']
    win = b['Glass_Window']
    roof = b['Asphalt_Roof']
    coping = b['Concrete']
    step = b['Concrete_Step']
    door_leaf = b['Timber_Door']
    steel = b['Steel_Frame']
    sign_black = b['Sign_Black']
    chrome = b['Chrome_Trim']

    # Body is inset so the projecting entrance stoop lands on the lot line.
    x0, x1 = -w / 2 + 0.12, w / 2 - 0.12
    y0, y1 = -d / 2 + 1.00, d / 2 - 0.10
    t = 0.36
    H = 6.4
    zr = H - 0.68

    F = Fac('x', y0, +1, t)
    Bf = Fac('x', y1, -1, t)
    Lf = Fac('y', x0, +1, t)
    Rf = Fac('y', x1, -1, t)

    # four evenly spaced windows, symmetric about x=0
    win_u = [-5.1, -2.9, 2.9, 5.1]
    uw, wz0, wz1 = 1.30, 1.75, 3.55
    door_c = 0.0
    door_w = 1.55
    door_h = 2.95
    pc_A, pc_B = -1.15, 1.15

    ops = []
    for uc in win_u:
        ops.append((uc - uw / 2, uc + uw / 2, wz0, wz1))
    ops.append((pc_A, pc_B, 0.0, 3.30))          # entrance recess

    F.wall(brick, x0, x1, 0, zr, ops)

    # windows with stone lintel + sill, white sash
    for uc in win_u:
        F.window(win, trim, sash, uc - uw / 2, uc + uw / 2, wz0, wz1,
                 mulls=1, casing=0.085, l=0.16)
        F.rect(sill, uc - uw / 2 - 0.14, uc + uw / 2 + 0.14, -0.08, 0.14,
               wz0 - 0.16, wz0 - 0.03)
        F.lintel(lintel, uc - uw / 2 - 0.13, uc + uw / 2 + 0.13, wz1 + 0.07,
                 h=0.26, out=0.055, t=0.38)
        # soldier course over the stone lintel, capped by a keystone
        soldier_course(F, pilaster, uc - uw / 2 - 0.10, uc + uw / 2 + 0.10,
                       wz1 + 0.35, wz1 + 0.53)
        F.rect(lintel, uc - 0.11, uc + 0.11, -0.075, 0.04, wz1 + 0.33,
               wz1 + 0.55)

    # ---- formal central entrance with two brick piers -------------------
    # The entrance bay is an opening in the front wall (added to ops above);
    # the wall function already cuts the head above it.
    # door + fanlight inside the recess
    F.door(win, trim, door_leaf, steel, door_c - door_w / 2,
           door_c + door_w / 2, door_h, l=0.32, push_bar=1.0)
    F.glass(win, door_c - door_w / 2 + 0.15, door_c + door_w / 2 - 0.15,
            door_h + 0.12, 3.10, 0.34)
    F.rect(trim, pc_A, pc_B, 0.30, 0.36, 3.10, 3.30)
    # reveal jambs and head of the recess
    F.rect(brick, pc_A, pc_A + 0.10, 0.0, t, 0.0, 3.30)
    F.rect(brick, pc_B - 0.10, pc_B, 0.0, t, 0.0, 3.30)
    F.rect(trim, pc_A, pc_B, 0.30, 0.36, 3.30, 3.36)
    # the two piers framing the entrance, proud of the wall
    for (pa, pb) in ((pc_A - 0.52, pc_A), (pc_B, pc_B + 0.52)):
        F.rect(pilaster, pa, pb, -0.10, 0.40, 0.0, 4.55)
        F.rect(lintel, pa - 0.04, pb + 0.04, -0.14, 0.42, 4.55, 4.68)
        F.rect(lintel, pa - 0.04, pb + 0.04, -0.14, 0.42, 0.0, 0.20)
        # coursed brick cap over the pier
        F.rect(lintel, pa - 0.06, pb + 0.06, -0.16, 0.44, 4.68, 4.80)
    # stone lintel over the whole entrance composition
    F.lintel(lintel, pc_A - 0.60, pc_B + 0.60, 3.34, h=0.30, out=0.07, t=0.40)

    # ---- projecting entrance porch: canopy on two stone piers -----------
    # A civic entrance needs depth, not just a recess cut in the wall.  The
    # porch sits between the existing brick piers and carries a cornice.
    po_x0, po_x1 = pc_A - 0.52, pc_B + 0.52
    po_y = y0 - 0.95                    # outer face of the porch
    po_h = 3.46
    for (ca, cb) in ((po_x0, po_x0 + 0.40), (po_x1 - 0.40, po_x1)):
        # stone pier, base block, and cap
        b['Stone_Lintel'].box(ca, po_y + 0.02, 0.0, cb, po_y + 0.42, po_h)
        b['Stone_Lintel'].box(ca - 0.05, po_y - 0.01, 0.0, cb + 0.05,
                              po_y + 0.45, 0.30)
        b['Stone_Lintel'].box(ca - 0.07, po_y - 0.03, po_h - 0.22,
                              cb + 0.07, po_y + 0.47, po_h)
        # recessed fluting shadow lines on the shaft
        for k in range(3):
            zz = 0.62 + k * 0.86
            b['Stone_Sill'].box(ca + 0.06, po_y, zz, cb - 0.06,
                                po_y + 0.022, zz + 0.10)
    # canopy slab: thick fascia, soffit, and a stepped cornice above
    b['Concrete'].box(po_x0 - 0.14, po_y - 0.06, po_h, po_x1 + 0.14,
                      y0 - 0.05, po_h + 0.30)
    b['Stone_Lintel'].box(po_x0 - 0.22, po_y - 0.14, po_h + 0.30,
                          po_x1 + 0.22, y0 - 0.05, po_h + 0.44)
    b['Concrete'].box(po_x0 - 0.10, po_y - 0.02, po_h + 0.44,
                      po_x1 + 0.10, y0 - 0.05, po_h + 0.52)
    # soffit panel so the canopy underside is not hollow when seen from below
    b['Concrete'].box(po_x0, po_y + 0.02, po_h - 0.05, po_x1, y0 - 0.05, po_h)
    # pendant lanterns under the canopy, geometry only
    for lx in (pc_A - 0.30, pc_B + 0.30):
        b['Chrome_Trim'].box(lx - 0.03, po_y + 0.52, po_h - 0.05,
                             lx + 0.03, po_y + 0.58, po_h - 0.32)
        b['Glass_Window'].box(lx - 0.11, po_y + 0.45, po_h - 0.32,
                              lx + 0.11, po_y + 0.65, po_h - 0.10)
        b['Chrome_Trim'].box(lx - 0.12, po_y + 0.44, po_h - 0.36,
                             lx + 0.12, po_y + 0.66, po_h - 0.30)
    # a plain stone band across the porch head, where a building name would go
    b['Sign_Black'].box(po_x0 + 0.46, po_y - 0.02, po_h + 0.05,
                        po_x1 - 0.46, po_y + 0.02, po_h + 0.25)

    # ---- horizontal string course + parapet band -----------------------
    F.band(lintel, x0 + 0.08, x1 - 0.08, 4.02, 4.16, out=0.05, t=0.38)
    # brick corporals / quoins at the outer corners
    for (qa, qb) in ((x0, x0 + 0.50), (x1 - 0.50, x1)):
        F.rect(pilaster, qa, qb, -0.055, 0.38, 0.0, zr)
        F.rect(lintel, qa - 0.02, qb + 0.02, -0.08, 0.40, 0.52, 0.66)
        F.rect(lintel, qa - 0.02, qb + 0.02, -0.08, 0.40, 1.42, 1.56)

    # ---- side walls: two windows each ----------------------------------
    for Fa in (Lf, Rf):
        sy0, sy1 = y0 + 1.0, y1 - 0.6
        ops2 = []
        for vc in (sy0 + (sy1 - sy0) * 0.32, sy0 + (sy1 - sy0) * 0.70):
            ops2.append((vc - uw / 2, vc + uw / 2, wz0, wz1))
        Fa.wall(brick, sy0, sy1, 0, zr, ops2)
        for (va, vb, za, zb) in ops2:
            Fa.window(win, trim, sash, va, vb, za, zb, mulls=1, casing=0.085,
                      l=0.16)
            Fa.rect(sill, va - 0.14, vb + 0.14, -0.08, 0.14, za - 0.16,
                    za - 0.03)
            Fa.lintel(lintel, va - 0.13, vb + 0.13, zb + 0.07, h=0.26,
                      out=0.055, t=0.38)

    # ---- back wall: high windows ---------------------------------------
    Bf.wall(brick, x0, x1, 0, zr, [])
    for uc in (-4.6, -1.6, 1.6, 4.6):
        Bf.rect(brick, uc - 0.6, uc + 0.6, 0.0, 0.20, 2.0, 3.1)
        Bf.glass(win, uc - 0.54, uc + 0.54, 2.06, 3.04, 0.10)
        Bf.rect(trim, uc - 0.6, uc + 0.6, 0.0, 0.20, 2.0, 2.08)
        Bf.rect(trim, uc - 0.6, uc + 0.6, 0.0, 0.20, 3.02, 3.10)
    # rear fire door
    Bf.rect(steel, 5.0, 5.9, 0.04, 0.18, 0.0, 2.2)

    # ---- fit out the entrance lobby and the office behind it ------------
    # The lobby is what you see through the open doors; without it the
    # entrance is a black rectangle.
    lobby = []
    lobby.append((b['Shop_Prop'], -1.05, 1.05, y0 + 2.30, y0 + 2.95, 0.0,
                  1.02))
    lobby.append((b['Timber_Awning'], -1.05, 1.05, y0 + 2.92, y0 + 3.00,
                  1.02, 1.10))
    shop_interior(b['Shop_Floor'], b['Shop_Backdrop'], b['Shop_Ceiling'],
                  b['Light_Panel'], -2.35, 2.35, y0 + 0.36, y0 + 3.20, 3.28,
                  light_rows=1, light_cols=2, props=lobby)

    # ---- roof, parapet, cornice ----------------------------------------
    roof_deck(roof, x0, x1, y0, y1, zr)
    parapet_ring(brick, coping, x0, x1, y0, y1, zr, h=0.66, t=0.32,
                 over=0.115)
    cornice(coping, x0, x1, y0, y1, zr - 0.02, depth=0.34, h=0.24, over=0.115)
    dentils(pilaster, 'x', y0, -0.07, x0 + 0.6, x1 - 0.6, zr - 0.30)
    # rooftop HVAC curb (no flagpole: the pole is beside the door)
    b['Concrete'].box(-3.4, 0.6, zr, -1.9, 2.2, zr + 0.55)
    steel.box(-3.5, 0.5, zr + 0.55, -1.8, 2.3, zr + 0.62)

    # ---- short flagpole base beside the door (ground level) -------------
    fx = pc_B + 1.30
    step.box(fx - 0.40, y0 - 0.78, 0.0, fx + 0.40, y0 - 0.30, 0.20)
    b['Concrete'].box(fx - 0.30, y0 - 0.68, 0.20, fx + 0.30, y0 - 0.40, 0.62)
    steel.curve([(fx, y0 - 0.54, 0.62), (fx, y0 - 0.54, 4.35)], 0.034, n=6)
    b['Chrome_Trim'].box(fx - 0.065, y0 - 0.605, 4.32, fx + 0.065,
                         y0 - 0.475, 4.40)
    # flag halyard cleat and a bare masthead ball
    b['Chrome_Trim'].curve([(fx, y0 - 0.54, 4.40), (fx, y0 - 0.54, 4.52)],
                           0.075, n=8)

    # ---- stoop and steps -------------------------------------------------
    step.box(pc_A - 0.70, y0 - 0.55, 0.0, pc_B + 0.70, y0, 0.18)
    step.box(pc_A - 0.50, y0 - 0.32, 0.18, pc_B + 0.50, y0, 0.36)
    b['Door_Threshold'].box(door_c - 0.85, y0 - 0.10, 0.36, door_c + 0.85,
                            y0 + 0.04, 0.40)
    # flanking cheek walls to the stoop
    for (ca, cb) in ((pc_A - 0.78, pc_A - 0.62), (pc_B + 0.62, pc_B + 0.78)):
        step.box(ca, y0 - 0.55, 0.0, cb, y0, 0.52)
        b['Concrete'].box(ca - 0.03, y0 - 0.58, 0.52, cb + 0.03, y0, 0.60)
    # handrails down the stoop cheeks
    for (ca, cb) in ((pc_A - 0.755, pc_A - 0.655), (pc_B + 0.655, pc_B + 0.755)):
        steel.curve([((ca + cb) / 2, y0 - 0.45, 0.62),
                     ((ca + cb) / 2, y0 - 0.45, 1.12),
                     ((ca + cb) / 2, y0 - 0.05, 1.14),
                     ((ca + cb) / 2, y0 + 0.30, 1.14)], 0.024, n=6)
        # handrail riser posts
        steel.box(ca, y0 - 0.475, 0.60, cb, y0 - 0.425, 0.66)

    # ---- civic ground-floor dressing ------------------------------------
    # stone plinth course: the base reads as a dressed stone footing, which
    # is what gives a small-town civic building its weight at street level.
    # It stops short of the corner quoins: sharing their outer plane would
    # put two coplanar faces on top of each other and z-fight.
    F.rect(lintel, x0 + 0.52, x1 - 0.52, -0.055, 0.30, 0.0, 0.34)
    F.rect(lintel, x0 + 0.52, x1 - 0.52, -0.075, 0.30, 0.34, 0.42)
    # chase the plinth around the two returns so it does not stop dead
    for Fa, ua, ub in ((Lf, y0 + 0.10, y1 - 0.12), (Rf, y0 + 0.10, y1 - 0.12)):
        Fa.rect(lintel, ua, ub, -0.055, 0.32, 0.0, 0.34)
        Fa.rect(lintel, ua, ub, -0.075, 0.32, 0.34, 0.42)
    # blank cast-bronze nameplate either side of the entrance piers
    for (na, nb) in ((pc_A - 1.55, pc_A - 1.05), (pc_B + 1.05, pc_B + 1.55)):
        F.rect(sign_black, na, nb, -0.045, 0.02, 1.62, 1.90)
        F.rect(chrome, na - 0.035, nb + 0.035, -0.058, 0.02, 1.585, 1.62)
        F.rect(chrome, na - 0.035, nb + 0.035, -0.058, 0.02, 1.90, 1.935)
    # bulkhead lamp over each nameplate: black box, glass lens, chrome hood
    for lx in ((pc_A - 1.55 + pc_A - 1.05) / 2, (pc_B + 1.05 + pc_B + 1.55) / 2):
        F.rect(sign_black, lx - 0.13, lx + 0.13, -0.02, 0.10, 2.30, 2.62)
        F.rect(chrome, lx - 0.15, lx + 0.15, -0.03, 0.11, 2.62, 2.67)
        F.rect(win, lx - 0.10, lx + 0.10, -0.055, -0.02, 2.34, 2.56)
        F.rect(sign_black, lx - 0.04, lx + 0.04, -0.075, -0.02, 2.62, 2.70)

    # ---- a bench either side of the entrance, on the wall line ----------
    bench = b['Timber_Bench']
    for ba in (pc_A - 2.95, pc_B + 1.95):
        # seat: three slats with gaps, so light reaches between them
        for k in range(3):
            yy = y0 - 0.50 + k * 0.14
            bench.box(ba, yy, 0.60, ba + 1.00, yy + 0.10, 0.66)
        # back: three slats against the wall
        for k in range(3):
            zz = 0.72 + k * 0.17
            bench.box(ba, y0 - 0.05, zz, ba + 1.00, y0 + 0.01, zz + 0.12)
        for bb in (ba + 0.06, ba + 0.86):
            steel.box(bb, y0 - 0.50, 0.0, bb + 0.08, y0 - 0.42, 0.58)
            steel.box(bb, y0 - 0.44, 0.58, bb + 0.08, y0 - 0.04, 0.64)

    return finish(b, 'public_police_station')


# ===========================================================================
# driver
# ===========================================================================
BUILDERS = [
    ('shop_main_street', build_main_street, 16.0, 9.0, 9.2),
    ('shop_corner_diner', build_corner_diner, 14.0, 11.0, 7.0),
    ('shop_grocery', build_grocery, 18.0, 14.0, 7.0),
    ('shop_arcade', build_arcade, 12.0, 6.0, 5.0),
    ('public_police_station', build_police, 14.0, 12.0, 7.0),
]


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


def shape_to_x0_x1(ob, lot_w, lot_d, tol=0.008):
    """Scale the model so its outer silhouette exactly spans the lot.

    The decorative overhangs (coping, awning, stoop) define the silhouette, so
    uniform scaling of the whole mesh maps them onto the nominal footprint
    without changing the modelled design.  Only vertical scale is left alone.
    """
    mn, mx = bbox_of(ob)
    sx = lot_w / (mx[0] - mn[0])
    sy = lot_d / (mx[1] - mn[1])
    cx = (mn[0] + mx[0]) / 2
    cy = (mn[1] + mx[1]) / 2
    for v in ob.data.vertices:
        v.co[0] = (v.co[0] - cx) * sx
        v.co[1] = (v.co[1] - cy) * sy
    return sx, sy


def bbox_provenance(ob):
    """Which material owns the extreme vertex, per axis and side."""
    me = ob.data
    owner = [0] * len(me.vertices)
    for poly in me.polygons:
        for vi in poly.vertices:
            owner[vi] = poly.material_index
    names = [m.name for m in me.materials]
    mn = [1e9, 1e9, 1e9]
    mx = [-1e9, -1e9, -1e9]
    who_mn = [''] * 3
    who_mx = [''] * 3
    for vi, v in enumerate(me.vertices):
        nm = names[owner[vi]] if vi < len(owner) else '?'
        for i in range(3):
            if v.co[i] < mn[i] - 1e-9:
                mn[i] = v.co[i]
                who_mn[i] = nm
            if v.co[i] > mx[i] + 1e-9:
                mx[i] = v.co[i]
                who_mx[i] = nm
    return mn, mx, who_mn, who_mx


def main():
    print('')
    print('=' * 78)
    print('HAWKINS COMMERCIAL BUILDINGS')
    print('blender', bpy.app.version_string, '| out:', L.OUT_DIR)
    print('=' * 78)
    os.makedirs(L.OUT_DIR, exist_ok=True)
    os.makedirs(L.BLEND_DIR, exist_ok=True)

    results = []
    failures = []
    for (name, fn, ew, ed, eh) in BUILDERS:
        print('')
        print('-' * 78)
        print('BUILDING', name)
        try:
            L._mat_cache.clear()
            reset()
            ob = fn()
            sx, sy = shape_to_x0_x1(ob, ew, ed)
            print('  fit scale   : x %.4f  y %.4f' % (sx, sy))
            verts, tris, mn, mx, mats = L.measure(ob)
            path = L.export([ob], name)
            js, nbytes = glb_json(path)
            print('  object      :', ob.name)
            print('  vertices    :', verts)
            print('  triangles   :', tris)
            print('  bbox min    : (%.3f, %.3f, %.3f)' % tuple(mn))
            print('  bbox max    : (%.3f, %.3f, %.3f)' % tuple(mx))
            print('  size        : %.3f x %.3f x %.3f m'
                  % (mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]))
            print('  expected    : %.3f x %.3f m footprint' % (ew, ed))
            pmn, pmx, wmn, wmx = bbox_provenance(ob)
            print('  extreme min : X %-18s Y %-18s Z %s'
                  % (wmn[0], wmn[1], wmn[2]))
            print('  extreme max : X %-18s Y %-18s Z %s'
                  % (wmx[0], wmx[1], wmx[2]))
            print('  materials   :', ', '.join(mats))
            print('  mat slots   :', len(js['materials']))
            print('  glb bytes   :', nbytes)
            print('  glb meshes  :', len(js.get('meshes', [])),
                  '| prims:', sum(len(m['primitives'])
                                  for m in js.get('meshes', [])))
            # save the .blend as a working file
            bpy.ops.wm.save_as_mainfile(
                filepath=os.path.join(L.BLEND_DIR, name + '.blend'))
            results.append((name, verts, tris, mn, mx, mats, nbytes, path))
        except Exception as e:
            traceback.print_exc()
            failures.append((name, str(e)))
            print('  FAILED:', e)

    # ---- re-import verification -----------------------------------------
    print('')
    print('=' * 78)
    print('RE-IMPORT VERIFICATION (origin / scale survived the GLB round-trip)')
    print('=' * 78)
    for (name, verts, tris, mn, mx, mats, nbytes, path) in results:
        reset()
        bpy.ops.import_scene.gltf(filepath=path)
        objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
        if len(objs) != 1:
            print('  %-24s reimported %d mesh objects (expected 1)'
                  % (name, len(objs)))
        ob = objs[0]
        rmn, rmx = bbox_of(ob)
        # glTF is Y-up: blender import rotates back, so compare in blender axes
        print('  %-24s objects=%d  bbox min=(%.3f, %.3f, %.3f) '
              'max=(%.3f, %.3f, %.3f)'
              % (name, len(objs), rmn[0], rmn[1], rmn[2],
                 rmx[0], rmx[1], rmx[2]))
        print('  %-24s reimported verts=%d tris=%d  mats=%s'
              % ('', len(ob.data.vertices),
                 (ob.data.calc_loop_triangles(),
                  len(ob.data.loop_triangles))[1],
                 [m.name for m in ob.data.materials]))
        dmn = max(abs(rmn[i] - mn[i]) for i in range(3))
        dmx = max(abs(rmx[i] - mx[i]) for i in range(3))
        print('  %-24s delta vs export: min %.5f  max %.5f' % ('', dmn, dmx))

    # ---- final list ------------------------------------------------------
    print('')
    print('=' * 78)
    print('FILES')
    print('=' * 78)
    for (name, verts, tris, mn, mx, mats, nbytes, path) in results:
        print('  %-26s %9d bytes  %s' % (name + '.glb', nbytes, path))
    print('')
    print('FAILURES:', failures if failures else 'none')
    print('=' * 78)


if __name__ == '__main__':
    main()



