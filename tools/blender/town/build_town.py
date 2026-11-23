# build_town.py — 霍金斯地标建筑外观（1983 年 11 月，第一季）→ web/assets/town/<name>.glb (+ _lod1.glb)
#   blender -b --factory-startup --python tools/blender/town/build_town.py -- <name|all> [--no-render] [--shots <dir>]
# 参考：C:\Users\pc\hawkins-ref\buildings\（只作参考，不进仓库）——剧照 + 取景地（East Point / Fayetteville /
#       Douglasville / Emory Briarcliff / Stockbridge / Jackson / Lithia Springs，见 web/assets/town/LICENSE.txt）
import os, sys, math, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector
from townkit import *

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
WHICH = argv[0] if argv else 'all'
NO_RENDER = '--no-render' in argv
SHOTS = argv[argv.index('--shots') + 1] if '--shots' in argv else r'C:\Users\pc\nancy-shots'
os.makedirs(SHOTS, exist_ok=True)

S = 1024

def flat(B, key, color, rough=0.7, metal=0.0, emit=None, double=False):
    return B.mat(key, color=color, rough=rough, metal=metal, emit=emit, uv=('none',), double=double)

# =====================================================================  1. 惠勒家（East Point, 2530 Piney Wood Ln）
# 1963 年的殖民复兴式“两层中段 + 两侧单层翼”：一层红砖、二层白色搭接壁板、黑绿色百叶、白门（上半 6 格玻璃）、
# 门两侧铜壁灯、一层窗下白色装饰板、主屋左山墙右四坡、屋脊后侧红砖烟囱、右翼小烟囱、白色铝檐沟/落水管。
def wheeler_tex():
    sb = gen_brick(S, S, 2.1, 3.2004, (0.40, 0.20, 0.155), (0.60, 0.57, 0.52), 11, var=0.15, flashed=0.25)
    ss = gen_lap(S, S, 2.1, 3.2, (0.86, 0.87, 0.85), 12, exp=0.2)
    walls = strips_atlas('wheeler_walls', [sb, ss], [1.6, 1.2])
    rd, rh = gen_shingle(S, S, 2.0, 2.0, (0.20, 0.21, 0.22), 13)
    return dict(walls=walls, roof=tile_set('wheeler_roof', rd, rh, 1.5))

def wheeler(lod, T):
    B = Bld('wheeler_house', lod)
    B.mat('brick', tex=T['walls'], uv=('strip', 2.1, 3.2004, 0.0, 0.5), rough=0.88)
    B.mat('siding', tex=T['walls'], uv=('strip', 2.1, 3.2, 0.5, 1.0), rough=0.6)
    B.mat('roof', tex=T['roof'], uv=('tile', 2.0, 2.0), rough=0.92)
    flat(B, 'trim', (0.86, 0.86, 0.84), 0.5)
    flat(B, 'shutter', (0.014, 0.026, 0.021), 0.45)
    flat(B, 'glass', (0.07, 0.08, 0.09), 0.12)
    flat(B, 'door', (0.87, 0.87, 0.85), 0.42)
    flat(B, 'conc', (0.56, 0.55, 0.52), 0.92)
    flat(B, 'metal', (0.04, 0.04, 0.04), 0.4, 0.5)
    flat(B, 'lamp', (1.0, 0.86, 0.6), 0.3, emit=((1.0, 0.78, 0.45), 3.0))
    X0, X1, Y1, ZB, ZE = -1.8, 7.8, 8.2, 2.95, 5.6
    # 主屋
    B.box(X0, X1, 0, Y1, 0, ZB, 'brick', skip=('-z',))
    B.box(X0 - 0.04, X1 + 0.04, -0.045, Y1 + 0.045, ZB - 0.06, ZB + 0.12, 'trim')
    B.box(X0 - 0.03, X1 + 0.03, -0.03, Y1, ZB + 0.12, ZE, 'siding', skip=('-z', '+z'))
    B.box(X0 - 0.03, X1 + 0.03, Y1 - 0.01, Y1 + 0.04, ZB + 0.12, ZE, 'brick', skip=('-z', '+z'))
    B.col(X0, X1, 0, Y1, 0, ZE)
    ri = B.roof(X0 - 0.03, X1 + 0.03, -0.03, Y1 + 0.04, ZE, 23, 0.38, 'x', hipA=False, hipB=True, gable='siding')
    # 山墙通风百叶
    fl = left(X0 - 0.03)
    B.wbox(fl, fl.a(Y1 / 2) - 0.32, fl.a(Y1 / 2) + 0.32, ZE + 0.45, ZE + 1.05, 0, 0.04, 'trim', skip=('-d',))
    if lod == 0:
        for k in range(4):
            zz = ZE + 0.55 + k * 0.13
            B.wbox(fl, fl.a(Y1 / 2) - 0.26, fl.a(Y1 / 2) + 0.26, zz, zz + 0.04, 0.04, 0.07, 'shutter', skip=('-d',))
    B.window(fl, 2.4, 3.55, 0.75, 1.2, shutters=False)
    # 左翼（客厅/卧室）
    LX0 = -9.3
    B.box(LX0, X0, 0.3, 7.6, 0, 2.85, 'brick', skip=('-z',))
    B.col(LX0, X0, 0.3, 7.6, 0, 2.85)
    B.roof(LX0, X0 - 0.4, 0.3, 7.6, 2.85, 20, 0.4, 'x', hipA=True, hipB=False)
    ff = front(0.3)
    for x in (-4.6, -7.4): B.window(ff, x, 0.95, 0.92, 1.4, panel=None)
    B.window(left(LX0), 3.9, 0.95, 0.92, 1.4, shutters=False)
    fb = back(7.6)
    for x in (-4.2, -7.3): B.window(fb, x, 1.0, 0.92, 1.3, shutters=False)
    # 右翼（书房 + 侧门）
    RX1 = 13.3
    B.box(X1, RX1, 0.6, 7.4, 0, 2.85, 'brick', skip=('-z',))
    B.col(X1, RX1, 0.6, 7.4, 0, 2.85)
    B.roof(X1 + 0.4, RX1, 0.6, 7.4, 2.85, 20, 0.4, 'x', hipA=False, hipB=True)
    fr6 = front(0.6)
    B.window(fr6, 9.7, 0.95, 0.92, 1.4); B.window(fr6, 12.0, 0.95, 0.92, 1.4)
    frr = right(RX1)
    B.door(frr, 3.4, 0.86, 2.0, lites=(3, 3, 1.0))
    B.box(RX1, RX1 + 1.0, 2.8, 4.0, 0, 0.16, 'conc')
    B.window(frr, 5.8, 1.0, 0.8, 1.2, shutters=False)
    B.window(back(7.4), -10.5, 1.0, 1.4, 1.2, cols=4, shutters=False)
    # 右翼小烟囱 + 主烟囱
    B.box(11.0, 11.6, 5.0, 5.6, 2.5, 4.55, 'brick', skip=('-z',)); B.box(10.94, 11.66, 4.94, 5.66, 4.55, 4.65, 'conc')
    B.box(5.9, 6.75, 5.7, 6.55, ZE - 0.2, 8.15, 'brick', skip=('-z',)); B.box(5.84, 6.81, 5.64, 6.61, 8.15, 8.27, 'conc')
    if lod == 0:
        B.box(6.1, 6.55, 5.9, 6.35, 8.27, 8.4, 'metal')
    # 正门：白门 + 6 格玻璃 + 两侧固定百叶 + 壁灯 + 门廊台阶
    f0 = front(0.0)
    B.door(f0, 0.0, 0.92, 2.05, key='door', lites=(2, 3, 1.05))
    for (q0, q1) in ((-0.46 - 0.1 - 0.46, -0.46 - 0.1 - 0.02), (0.46 + 0.1 + 0.02, 0.46 + 0.1 + 0.46)):
        B.wbox(f0, q0, q1, 0.02, 2.16, 0.004, 0.04, 'shutter', skip=('-d',))
    for sx in (-1.22, 1.22):
        B.wbox(f0, sx - 0.02, sx + 0.02, 2.05, 2.12, 0, 0.12, 'metal')
        B.wbox(f0, sx - 0.09, sx + 0.09, 1.86, 2.18, 0.1, 0.28, 'metal' if lod else 'lamp')
        if lod == 0: B.wbox(f0, sx - 0.11, sx + 0.11, 2.18, 2.24, 0.08, 0.3, 'metal')
    B.box(-1.1, 1.1, -1.35, 0, 0, 0.17, 'conc')
    B.box(-0.7, 0.7, -3.5, -1.35, 0, 0.04, 'conc')
    for x in (3.6, 6.3): B.window(f0, x, 0.95, 0.92, 1.45, panel=(0.32, 0.86))
    fu = front(-0.03)
    for x in (0.0, 3.6, 6.3): B.window(fu, x, 3.55, 0.86, 1.35)
    # 背面：二层三扇窗，一层推拉门 + 厨房窗
    bu = back(Y1 + 0.04)
    for x in (0.4, 3.6, 6.3): B.window(bu, x, 3.55, 0.86, 1.3, shutters=False)
    bk = back(Y1)
    B.door(bk, 2.2, 1.8, 2.05, key='glass', panels=False)
    B.wbox(bk, bk.a(2.2) - 0.02, bk.a(2.2) + 0.02, 0, 2.05, 0.01, 0.05, 'trim')
    B.window(bk, 5.6, 1.1, 1.3, 1.1, cols=4, shutters=False)
    B.window(bk, -0.8, 1.3, 0.6, 0.8, cols=2, rows=1, sashes=1, shutters=False)
    # 落水管
    for (x, y, z1) in ((X0 + 0.12, -0.12, ri['zeo']), (X1 - 0.12, -0.12, ri['zeo']), (X0 + 0.12, Y1 + 0.17, ri['zeo']),
                       (LX0 + 0.1, 0.22, 2.75), (RX1 - 0.1, 0.52, 2.75)):
        B.box(x - 0.04, x + 0.04, y - 0.04, y + 0.04, 0.02 if z1 < 3 else 2.75, z1, 'trim')
    return B, dict(door=[0.0, 0.0],
                   cams=[((3.2, -21.0, 1.7), (3.2, 4.0, 3.4), 32),      # household 剧照：正面略偏左
                         ((-17.0, -19.0, 5.5), (2.5, 4.0, 3.0), 30)],    # 3/4
                   ref='wheeler_household.png')

# =====================================================================  2. 拜尔斯家（Fayetteville, 149 Coastline Rd）
# 单层农舍：灰米色搭接壁板、白色角板与檐口、灰绿色沥青瓦四坡+右山墙、整面通长门廊（白方柱，混凝土台），
# 右端卧室向前凸出与廊檐齐平，砖烟囱，砖砌基础/通风口；左侧独立工具棚。
def byers_tex():
    sb = gen_brick(S, S, 2.1, 3.2004, (0.42, 0.24, 0.18), (0.55, 0.53, 0.49), 21, var=0.16, dirt=0.18)
    ss = gen_lap(S, S, 2.1, 3.2, (0.64, 0.62, 0.56), 22, exp=0.178, joint_p=0.15, dirt=0.14)
    walls = strips_atlas('byers_walls', [sb, ss], [1.6, 1.2])
    rd, rh = gen_shingle(S, S, 2.0, 2.0, (0.29, 0.31, 0.28), 23, var=0.12)
    return dict(walls=walls, roof=tile_set('byers_roof', rd, rh, 2.5))

def byers(lod, T):
    B = Bld('byers_house', lod)
    B.mat('brick', tex=T['walls'], uv=('strip', 2.1, 3.2004, 0.0, 0.5), rough=0.9)
    B.mat('siding', tex=T['walls'], uv=('strip', 2.1, 3.2, 0.5, 1.0), rough=0.7)
    B.mat('roof', tex=T['roof'], uv=('tile', 2.0, 2.0), rough=0.93)
    flat(B, 'trim', (0.80, 0.79, 0.74), 0.6)
    flat(B, 'glass', (0.08, 0.085, 0.09), 0.15)
    flat(B, 'door', (0.33, 0.21, 0.13), 0.6)
    flat(B, 'conc', (0.50, 0.49, 0.46), 0.95)
    flat(B, 'shed', (0.40, 0.37, 0.32), 0.9)
    flat(B, 'metal', (0.30, 0.30, 0.30), 0.5, 0.4)
    X0, X1, Y1, ZF, ZE = -5.6, 7.6, 8.0, 0.45, 2.85
    BX = 3.6; PY = -2.4
    B.box(X0, X1, 0, Y1, 0, ZF, 'brick', skip=('-z',))
    B.box(BX, X1, PY, 0, 0, ZF, 'brick', skip=('-z', '+y'))
    B.box(X0, X1, 0, Y1, ZF, ZE, 'siding', skip=('-z', '+z'))
    B.box(BX, X1, PY, 0.0, ZF, ZE, 'siding', skip=('-z', '+z', '+y'))
    B.col(X0, X1, 0, Y1, 0, ZE); B.col(BX, X1, PY, 0, 0, ZE)
    if lod == 0:
        for (x, y) in ((X0, 0), (X0, Y1), (X1, Y1), (X1, PY), (BX, PY)):
            B.box(x - 0.06, x + 0.06, y - 0.06, y + 0.06, ZF, ZE, 'trim')
        for x in (-4.5, -0.5, 3.0, 6.5):          # 基础通风口
            B.wbox(back(Y1), back(Y1).a(x) - 0.2, back(Y1).a(x) + 0.2, 0.12, 0.32, 0, 0.01, 'metal')
            B.wbox(front(0), x - 0.2, x + 0.2, 0.05, 0.3, -0.002, 0.008, 'metal') if x < BX else None
    # 门廊
    B.box(X0, BX, PY, 0, 0, 0.4, 'conc')
    B.box(-0.9, 0.9, PY - 0.42, PY, 0, 0.2, 'conc')
    B.col(X0, BX, PY, 0, 0, 0.4)
    for x in (X0 + 0.15, -2.3, 0.75, BX - 0.15):
        B.box(x - 0.07, x + 0.07, PY + 0.05, PY + 0.19, 0.4, ZE - 0.22, 'trim')
    B.box(X0, BX, PY + 0.02, PY + 0.22, ZE - 0.24, ZE, 'trim')
    B.face([Vector((X0, PY + 0.22, ZE - 0.03)), Vector((BX, PY + 0.22, ZE - 0.03)), Vector((BX, 0, ZE - 0.03)), Vector((X0, 0, ZE - 0.03))], 'trim', want=(0, 0, -1))
    ri = B.roof(X0, X1, PY, Y1, ZE, 24, 0.35, 'x', hipA=True, hipB=False, gable='siding', gutters=False)
    # 右山墙通风口
    fr_ = right(X1)
    B.wbox(fr_, fr_.a(ri['vc']) - 0.35, fr_.a(ri['vc']) + 0.35, ZE + 0.9, ZE + 1.5, 0, 0.04, 'trim', skip=('-d',))
    if lod == 0:
        for k in range(4):
            zz = ZE + 1.0 + k * 0.12
            B.wbox(fr_, fr_.a(ri['vc']) - 0.28, fr_.a(ri['vc']) + 0.28, zz, zz + 0.035, 0.04, 0.065, 'metal', skip=('-d',))
    # 门窗
    f0 = front(0.0)
    B.door(f0, 0.0, 0.9, 2.0, key='door', lites=(3, 1, 1.45), z0=0.4)
    B.door(f0, 0.0, 0.92, 2.0, key='metal', panels=False, z0=0.4) if False else None
    B.window(f0, -3.4, ZF + 0.7, 1.7, 1.3, cols=1, rows=1, sashes=1, shutters=False)
    B.window(f0, -3.4 - 1.15, ZF + 0.7, 0.55, 1.3, cols=1, rows=2, shutters=False)
    B.window(f0, -3.4 + 1.15, ZF + 0.7, 0.55, 1.3, cols=1, rows=2, shutters=False)
    B.window(f0, 2.1, ZF + 0.75, 0.9, 1.25, cols=2, rows=2, shutters=False)
    B.window(front(PY), 5.6, ZF + 0.75, 1.0, 1.25, cols=2, rows=2, shutters=False)
    B.window(fr_, -0.8, ZF + 0.75, 0.9, 1.25, cols=2, rows=2, shutters=False)
    B.window(fr_, 5.0, ZF + 0.75, 0.9, 1.25, cols=2, rows=2, shutters=False)
    fl = left(X0)
    B.window(fl, 1.8, ZF + 0.75, 0.9, 1.25, cols=2, rows=2, shutters=False)
    B.window(fl, 5.5, ZF + 0.75, 0.9, 1.25, cols=2, rows=2, shutters=False)
    bk = back(Y1)
    for x in (-3.8, 0.8, 5.6): B.window(bk, x, ZF + 0.85, 0.9, 1.15, cols=2, rows=2, shutters=False)
    B.door(bk, 3.0, 0.86, 2.0, key='door', lites=(2, 2, 1.1), z0=ZF)
    B.box(2.3, 3.7, Y1, Y1 + 1.0, 0, ZF - 0.02, 'conc')
    B.box(-3.0, -2.3, 3.3, 4.0, ZE, 6.1, 'brick', skip=('-z',)); B.box(-3.06, -2.24, 3.24, 4.06, 6.1, 6.2, 'conc')
    return B, dict(door=[0.0, 0.0],
                   cams=[((3.0, -24.0, 1.5), (1.5, 2.0, 2.0), 30),
                         ((-16.0, -15.0, 4.0), (1.0, 2.0, 1.8), 30)],
                   ref='byers_front.jpg')

def byers_shed(lod, T):
    """Will 的工具棚（独立放置，原点 = 门地面中心）。"""
    B = Bld('byers_shed', lod)
    B.mat('siding', tex=T['walls'], uv=('strip', 2.1, 3.2, 0.5, 1.0), rough=0.75)
    B.mat('roof', tex=T['roof'], uv=('tile', 2.0, 2.0), rough=0.93)
    flat(B, 'trim', (0.74, 0.72, 0.66), 0.7)
    flat(B, 'shed', (0.38, 0.35, 0.30), 0.9)
    flat(B, 'glass', (0.08, 0.085, 0.09), 0.15)
    SX0, SX1, SY0, SY1 = -1.8, 1.8, 0.0, 3.6
    B.box(SX0, SX1, SY0, SY1, 0, 2.25, 'siding', skip=('-z',))
    B.roof(SX0, SX1, SY0, SY1, 2.25, 32, 0.25, 'y', gable='siding', gutters=False)
    B.door(front(SY0), 0.0, 1.3, 1.9, key='shed', panels=False)
    B.window(right(SX1), 1.8, 1.0, 0.6, 0.6, cols=2, rows=1, sashes=1, shutters=False)
    B.col(SX0, SX1, SY0, SY1, 0, 2.25)
    return B, dict(door=[0.0, 0.0], cams=[((3.5, -7.0, 1.6), (0.0, 1.8, 1.2), 30)], ref='byers_front.jpg')

# =====================================================================  3. 霍金斯警察局（Douglasville, 45 Pray St）
# 单层浅黄褐砖，正面通长孟莎式披檐（红褐色瓦），左段较低、带通长窗带和圆形市徽；右段较高，
# 披檐上白底黑字 POLICE 招牌，铝框玻璃双门，右侧五角星徽章和 “City of Hawkins Indiana” 铜字；右端高出的砖体。
def police_tex():
    sb = gen_brick(S, S, 2.1, 3.2004, (0.66, 0.55, 0.40), (0.72, 0.68, 0.60), 31, var=0.08, flashed=0.08, dirt=0.08)
    sc = gen_concrete(S, S, 2.1, 3.2, (0.62, 0.61, 0.58), 32)
    walls = strips_atlas('police_walls', [sb, sc], [2.6, 1.5])
    rd, rh = gen_shingle(S, S, 2.0, 2.0, (0.37, 0.18, 0.12), 33, var=0.07)
    return dict(walls=walls, roof=tile_set('police_roof', rd, rh, 2.2))

def police(lod, T):
    B = Bld('police_station', lod)
    B.mat('brick', tex=T['walls'], uv=('strip', 2.1, 3.2004, 0.0, 0.5), rough=0.9)
    B.mat('conc', tex=T['walls'], uv=('strip', 2.1, 3.2, 0.5, 1.0), rough=0.92)
    B.mat('roof', tex=T['roof'], uv=('tile', 2.0, 2.0), rough=0.9)
    flat(B, 'trim', (0.84, 0.83, 0.79), 0.6)
    flat(B, 'alu', (0.78, 0.78, 0.76), 0.35, 0.6)
    flat(B, 'glass', (0.06, 0.07, 0.08), 0.1)
    flat(B, 'flat', (0.22, 0.22, 0.22), 0.95)
    flat(B, 'sign', (0.93, 0.93, 0.91), 0.5)
    flat(B, 'ink', (0.03, 0.03, 0.03), 0.5)
    flat(B, 'bronze', (0.42, 0.34, 0.22), 0.4, 0.6)
    flat(B, 'medal', (0.70, 0.60, 0.45), 0.7)
    flat(B, 'hedge', (0.10, 0.17, 0.07), 0.95)
    flat(B, 'red', (0.62, 0.08, 0.09), 0.8, double=True)
    flat(B, 'white', (0.92, 0.92, 0.9), 0.8, double=True)
    flat(B, 'blue', (0.10, 0.13, 0.32), 0.8, double=True)
    # 右段（入口）
    RX0, RX1, RY1, RZ = -4.5, 8.5, 14.0, 3.6
    B.box(RX0, RX1, 0, RY1, 0, RZ, 'brick', skip=('-z', '+z'))
    B.mansard(RX0, RX1, 0, RY1, RZ, 1.75, 0.75, 0.35, 'roof', 'flat')
    B.col(RX0, RX1, 0, RY1, 0, RZ + 1.75)
    # 左段
    LX0, LY0, LZ = -19.0, 0.6, 3.0
    B.box(LX0, RX0, LY0, RY1, 0, LZ, 'brick', skip=('-z', '+z'))
    B.mansard(LX0, RX0 + 0.3, LY0, RY1, LZ, 1.4, 0.6, 0.3, 'roof', 'flat', skip=('+x',))
    B.col(LX0, RX0, LY0, RY1, 0, LZ + 1.4)
    # 右端高砖体 + 压顶
    B.box(6.2, 8.5, 2.8, 7.2, RZ, 6.7, 'brick', skip=('-z',)); B.box(6.12, 8.58, 2.72, 7.28, 6.7, 6.85, 'conc')
    B.col(6.2, 8.5, 2.8, 7.2, 0, 6.85)
    if lod == 0:
        B.box(-1.0, 1.5, 6.0, 8.0, RZ + 1.75, RZ + 2.6, 'alu')          # 屋顶空调机组
        B.box(-12, -10.5, 7.0, 8.5, LZ + 1.4, LZ + 2.1, 'alu')
    # 入口：铝框玻璃门 + 侧亮 + 上亮
    f0 = front(0.0)
    B.wquad(f0, -1.35, 1.35, 0.0, 2.85, 0.02, 'glass')
    B.wbox(f0, -1.45, -1.32, 0, 2.95, 0, 0.14, 'alu', skip=('-d',)); B.wbox(f0, 1.32, 1.45, 0, 2.95, 0, 0.14, 'alu', skip=('-d',))
    B.wbox(f0, -1.45, 1.45, 2.85, 2.98, 0, 0.14, 'alu', skip=('-d',))
    B.wbox(f0, -1.35, 1.35, 2.22, 2.3, 0.02, 0.1, 'alu', skip=('-d',))
    for a in (-0.92, 0.0, 0.92): B.wbox(f0, a - 0.04, a + 0.04, 0, 2.25, 0.02, 0.1, 'alu', skip=('-d',))
    if lod == 0:
        for a in (-0.5, 0.5): B.wbox(f0, a - 0.3, a + 0.3, 1.0, 1.05, 0.1, 0.14, 'alu')
    B.box(-2.2, 2.2, -2.4, 0, 0, 0.06, 'conc')
    # POLICE 招牌（立在披檐前）
    fs = front(-0.42)
    B.wbox(fs, -1.9, 2.3, 3.95, 4.85, 0, 0.06, 'sign')
    B.text(fs, 'POLICE', 0.2, 4.4, 0.66, 0.06, 'ink', extrude=0.008, fnt=font('arialbd.ttf'), spacing=1.25)
    # 星徽 + 铜字
    B.disc(f0, 3.0, 2.25, 0.0, 0.58, 'medal', seg=20, thick=0.025)
    if lod == 0:
        B.disc(f0, 3.0, 2.25, 0.025, 0.48, 'brick', seg=20, thick=0.012)
    B.star(f0, 3.0, 2.25, 0.037, 0.36, 'medal')
    B.text(f0, 'City of\nHawkins\nIndiana', 4.05, 2.3, 0.3, 0.0, 'bronze', extrude=0.01, align='LEFT', fnt=font('georgiab.ttf', 'arialbd.ttf'))
    # 左段：通长窗带 + 市徽
    fl = front(LY0)
    for i in range(4):
        x = -15.25 + i * 1.72 + 0.74
        B.window(fl, x, 0.85, 1.48, 1.95, cols=1, rows=1, sashes=1, shutters=False, casing=0.12, frame_key='trim')
    B.wbox(fl, -15.5, -8.3, 0.73, 0.85, 0, 0.09, 'conc', skip=('-d',))
    B.disc(fl, -17.4, 1.95, 0.0, 0.52, 'medal', seg=20, thick=0.03)
    if lod == 0: B.disc(fl, -17.4, 1.95, 0.03, 0.38, 'brick', seg=20, thick=0.01)
    # 侧面/背面
    frr = right(RX1)
    for y in (4.0, 9.5): B.window(frr, y, 1.0, 1.2, 1.4, cols=1, rows=1, sashes=1, shutters=False, frame_key='alu')
    bk = back(RY1)
    B.door(bk, 2.0, 0.95, 2.1, key='alu', panels=False)
    for x in (-15.0, -9.0, -2.0, 5.5): B.window(bk, x, 1.1, 1.2, 1.2, cols=1, rows=1, sashes=1, shutters=False, frame_key='alu')
    B.window(left(LX0), 7.0, 1.0, 1.2, 1.4, cols=1, rows=1, sashes=1, shutters=False, frame_key='alu')
    # 绿篱
    for (x0, x1, y0, y1) in ((-18.6, -15.6, -0.5, 0.6), (-14.9, -8.6, -0.35, 0.6), (-4.3, -1.8, -0.9, 0), (6.0, 8.4, -0.9, 0)):
        B.box(x0, x1, y0, y1, 0, 0.95, 'hedge', skip=('-z',))
    # 旗杆 + 星条旗 + 印第安纳州旗
    fx, fy = -20.3, -3.0
    B.cyl(fx, fy, 0, 9.6, 0.065, 'alu', seg=8); B.cyl(fx, fy, 9.6, 9.75, 0.11, 'alu', seg=6)
    fw, fh, fz = 1.9, 1.0, 9.45
    for k in range(7):
        z0 = fz - fh + fh * k / 7; z1 = fz - fh + fh * (k + 1) / 7
        B.face2([(fx, fy, z0), (fx + fw, fy, z0), (fx + fw, fy, z1), (fx, fy, z1)], 'red' if k % 2 == 0 else 'white')
    B.face2([(fx, fy - 0.004, fz - fh * 0.54), (fx + fw * 0.42, fy - 0.004, fz - fh * 0.54), (fx + fw * 0.42, fy - 0.004, fz), (fx, fy - 0.004, fz)], 'blue')
    B.face2([(fx, fy, 7.2), (fx + 1.4, fy, 7.2), (fx + 1.4, fy, 8.1), (fx, fy, 8.1)], 'blue')
    return B, dict(door=[0.0, 0.0],
                   cams=[((2.0, -21.0, 1.2), (-3.0, 3.0, 3.0), 26),
                         ((-28.0, -24.0, 5.0), (-5.0, 4.0, 2.5), 30)],
                   ref='police.png')

# =====================================================================  4. 霍金斯国家实验室（Emory Briarcliff / 原 GMHI，1965）
# 粗野主义十字形五层楼：架空的首层（退进的玻璃幕墙 + 方柱），上面四层预制混凝土遮阳格栅，
# 每 3.3 m 一道竖向肋、外凸转角墩、厚梁和压顶；屋顶机房、一圈卫星天线和一座格构天线塔；侧边两层附楼。
BAY, ZG, ZT = 3.3, 4.2, 4.2 + 4 * 3.6
def lab_tex():
    g = gen_grille(S, S, BAY, 3.6, (0.62, 0.60, 0.56), 41)
    gd = tile_set('lab_grille', g[0], g[1], 4.0)
    c = gen_concrete(S, S, 2.0, 2.0, (0.60, 0.58, 0.55), 42)
    return dict(grille=gd, conc=tile_set('lab_conc', c[0], c[1], 1.5))

def lab(lod, T):
    B = Bld('hawkins_lab', lod)
    B.mat('grille', tex=T['grille'], uv=('tile', BAY, 3.6), rough=0.9)
    B.mat('conc', tex=T['conc'], uv=('tile', 2.0, 2.0), rough=0.92)
    flat(B, 'tar', (0.10, 0.10, 0.10), 0.95)
    flat(B, 'glass', (0.05, 0.06, 0.07), 0.08)
    flat(B, 'mull', (0.10, 0.10, 0.10), 0.4, 0.6)
    flat(B, 'dish', (0.84, 0.84, 0.82), 0.5)
    flat(B, 'steel', (0.45, 0.45, 0.46), 0.5, 0.7)
    flat(B, 'lamp', (1.0, 0.9, 0.7), 0.3, emit=((1.0, 0.85, 0.6), 2.0))
    O = [(-13.2, -2), (13.2, -2), (13.2, 17.8), (33, 17.8), (33, 44.2), (13.2, 44.2), (13.2, 64), (-13.2, 64),
         (-13.2, 44.2), (-33, 44.2), (-33, 17.8), (-13.2, 17.8)]
    I = [(-11.2, 0), (11.2, 0), (11.2, 19.8), (31, 19.8), (31, 42.2), (11.2, 42.2), (11.2, 62), (-11.2, 62),
         (-11.2, 42.2), (-31, 42.2), (-31, 19.8), (-11.2, 19.8)]
    def edges(P):
        for i in range(len(P)):
            p = Vector((*P[i], 0)); q = Vector((*P[(i + 1) % len(P)], 0))
            d = (q - p); L = d.length; d.normalize()
            out = Vector((d.y, -d.x, 0))
            yield Fr(p, d, (0, 0, 1), out), L, i
    convex = {0, 2, 3, 5, 6, 8, 9, 11}     # 该边终点是外凸转角
    for fr, L, i in edges(O):
        B.wquad(fr, 0, L, ZG, ZT, 0, 'grille')
        B.wbox(fr, -0.3, L + 0.3, ZG - 1.0, ZG, -0.3, 0.35, 'conc', skip=('-d',))           # 厚梁
        B.wbox(fr, -0.3, L + 0.3, ZT, ZT + 0.85, -0.3, 0.3, 'conc', skip=('-d',))           # 压顶/女儿墙
        n = int(round(L / BAY))
        for k in range(1, n):
            a = k * L / n
            B.wbox(fr, a - 0.18, a + 0.18, ZG - 1.0, ZT + 0.85, 0, 0.75, 'conc', skip=('-d',))   # 竖肋
            B.wbox(fr, a - 0.25, a + 0.25, 0, ZG - 1.0, -0.6, -0.1, 'conc', skip=('-t',))        # 架空柱
        if i in convex:
            B.wbox(fr, L - 1.3, L + 0.35, ZG - 1.0, ZT + 1.05, -0.35, 0.8, 'conc', skip=('-d',))  # 转角墩
            B.wbox(fr, L - 0.9, L - 0.1, 0, ZG - 1.0, -0.9, -0.1, 'conc', skip=('-t',))
    # 屋面、底面
    B.face([Vector((x, y, ZT + 0.3)) for x, y in O], 'tar', want=(0, 0, 1))
    B.face([Vector((x, y, ZG - 1.0)) for x, y in O], 'conc', want=(0, 0, -1))
    # 首层退进的玻璃幕墙
    for fr, L, i in edges(I):
        B.wquad(fr, 0, L, 0, ZG - 1.0, 0, 'glass')
        if lod == 0:
            n = int(round(L / 1.65))
            for k in range(0, n + 1):
                a = k * L / n
                B.wbox(fr, a - 0.05, a + 0.05, 0, ZG - 1.0, 0, 0.1, 'mull', skip=('-d',))
            B.wbox(fr, 0, L, 2.6, 2.7, 0, 0.08, 'mull', skip=('-d',))
    B.col(-13.2, 13.2, -2, 64, 0, ZT + 0.85); B.col(-33, 33, 17.8, 44.2, 0, ZT + 0.85)
    # 入口：双开玻璃门 + 门廊灯 + 台阶/广场
    f0 = front(0.0)
    B.wbox(f0, -1.6, 1.6, 0, 2.6, 0, 0.12, 'mull', skip=('-d', '-t'))
    B.wquad(f0, -1.5, 1.5, 0, 2.5, 0.13, 'glass')
    B.wbox(f0, -0.03, 0.03, 0, 2.5, 0.13, 0.16, 'mull')
    for a in (-6.0, 6.0): B.wbox(f0, a - 0.3, a + 0.3, ZG - 1.08, ZG - 1.0, 1.0, 1.6, 'lamp')
    B.box(-14, 14, -12.0, -2.0, 0, 0.12, 'conc')
    B.box(-9, 9, -2.0, 0, 0, 0.12, 'conc')
    B.box(-14, -11.5, -12, -3, 0.12, 0.9, 'conc'); B.box(11.5, 14, -12, -3, 0.12, 0.9, 'conc')
    # 侧附楼（两层，平顶，窗带）
    AX0, AX1, AY0, AY1 = -60.0, -33.0, 22.0, 42.0
    B.box(AX0, AX1, AY0, AY1, 0, 8.2, 'conc', skip=('-z', '+z'))
    B.face([Vector((AX0, AY0, 8.2)), Vector((AX1, AY0, 8.2)), Vector((AX1, AY1, 8.2)), Vector((AX0, AY1, 8.2))], 'tar', want=(0, 0, 1))
    B.box(AX0 - 0.1, AX1, AY0 - 0.1, AY1 + 0.1, 8.2, 8.7, 'conc', skip=('-z',)) if False else None
    for fr, L in ((front(AY0), None), (back(AY1), None), (left(AX0), None)):
        if fr.O.x != 0:   # 左立面
            a0, a1 = fr.a(AY0) , fr.a(AY1)
        else:
            a0, a1 = fr.a(AX0), fr.a(AX1)
        lo, hi = min(a0, a1) + 1.0, max(a0, a1) - 1.0
        for z0 in (1.1, 5.0):
            B.wquad(fr, lo, hi, z0, z0 + 1.5, 0.01, 'glass')
            B.wbox(fr, lo, hi, z0 - 0.15, z0, 0, 0.12, 'conc', skip=('-d',))
            if lod == 0:
                n = int((hi - lo) / 1.5)
                for k in range(n + 1):
                    a = lo + (hi - lo) * k / n
                    B.wbox(fr, a - 0.04, a + 0.04, z0, z0 + 1.5, 0.01, 0.06, 'mull', skip=('-d',))
    B.col(AX0, AX1, AY0, AY1, 0, 8.2)
    if lod == 0:
        for k in range(4): B.box(-56 + k * 6, -53 + k * 6, 28, 36, 8.2, 8.9, 'glass')
    # 屋顶：机房、天线、格构塔
    R = ZT + 0.3
    for (x0, x1, y0, y1, h) in ((-6, 6, 24, 38, 4.2), (17, 27, 26, 36, 3.0), (-27, -18, 26, 36, 3.0), (-7, 7, 50, 58, 2.6), (-4, 4, 6, 12, 2.4)):
        B.box(x0, x1, y0, y1, R, R + h, 'conc', skip=('-z',))
    if lod == 0:
        B.box(-6.2, 6.2, 23.8, 38.2, R + 4.2, R + 4.35, 'conc')
        for (x, y) in ((-2, 30), (2, 30), (-2, 34), (2, 34)):
            B.cyl(x, y, R + 4.35, R + 5.1, 0.9, 'steel', seg=10)
    dishes = [((-9.5, 4.0, R + 3.2), 0.4, 0.5, 2.2), ((9.0, 10.0, R + 2.6), -0.6, 0.6, 1.6), ((24.0, 22.0, R + 2.8), 2.2, 0.45, 2.0),
              ((-24.0, 22.0, R + 2.5), -2.0, 0.4, 1.7), ((0.0, 40.0, R + 6.2), 0.0, 0.5, 2.6), ((-9.0, 54.0, R + 2.4), 3.1, 0.5, 1.5),
              ((27.0, 40.0, R + 2.4), 2.6, 0.7, 1.3), ((-28.0, 40.0, R + 2.2), -2.8, 0.55, 1.2)]
    for c, az, el, r in dishes:
        B.dish(c, az, el, r, 'dish', seg=16 if lod == 0 else 10, mount_key='steel', roofz=R if c[2] - R < 5 else R + 4.2)
    # 格构天线塔（截锥四边形）
    tx, ty, th = 20.0, 38.0, 26.0
    b0, b1 = 1.4, 0.45
    legs = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    nseg = 8 if lod == 0 else 3
    P = lambda k, j: Vector((tx + legs[j][0] * (b0 + (b1 - b0) * k / nseg), ty + legs[j][1] * (b0 + (b1 - b0) * k / nseg), R + th * k / nseg))
    for j in range(4):
        B.beam(P(0, j), P(nseg, j), 0.12, 'steel')
    if lod == 0:
        for k in range(nseg):
            for j in range(4):
                jj = (j + 1) % 4
                B.beam(P(k, j), P(k + 1, jj), 0.05, 'steel'); B.beam(P(k, jj), P(k + 1, j), 0.05, 'steel')
                B.beam(P(k + 1, j), P(k + 1, jj), 0.06, 'steel')
        for (h, r, az) in ((R + 20, 1.1, 0.8), (R + 15, 0.9, -1.9)):
            B.dish((tx + 1.6, ty - 1.0, h), az, 0.2, r, 'dish', seg=12, mount_key='steel')
        B.beam(P(nseg, 0) + Vector((0.45, 0.45, 0)), P(nseg, 0) + Vector((0.45, 0.45, 5.0)), 0.06, 'steel')
        B.box(tx - 0.12, tx + 0.12, ty - 0.12, ty + 0.12, R + th + 5.0, R + th + 5.3, 'lamp')
    return B, dict(door=[0.0, 0.0],
                   cams=[((0.0, -34.0, 1.4), (0.0, 5.0, 11.0), 24),
                         ((-80.0, -60.0, 45.0), (0.0, 25.0, 6.0), 30)],
                   ref='lab_main.png')

# =====================================================================  4b. 实验室大门 + 铁丝网围栏
def labgate_tex():
    ch = gen_chain(512, 512, 0.6, 0.6, 51)
    return dict(chain=(mk_image(ch, 'labgate_chain_d'), None))

def labgate(lod, T):
    B = Bld('hawkins_lab_gate', lod)
    B.mat('chain', tex=T['chain'], uv=('tile', 0.6, 0.6), rough=0.5, metal=0.6, alpha_clip=True, double=True)
    flat(B, 'booth', (0.80, 0.79, 0.75), 0.85)
    flat(B, 'trim', (0.70, 0.70, 0.68), 0.6)
    flat(B, 'glass', (0.06, 0.07, 0.08), 0.1)
    flat(B, 'post', (0.55, 0.57, 0.58), 0.4, 0.8)
    flat(B, 'red', (0.75, 0.08, 0.06), 0.6)
    flat(B, 'white', (0.92, 0.92, 0.9), 0.6)
    flat(B, 'sign', (0.94, 0.94, 0.93), 0.6)
    flat(B, 'ink', (0.03, 0.03, 0.03), 0.6)
    flat(B, 'conc', (0.55, 0.54, 0.51), 0.95)
    flat(B, 'lamp', (1.0, 0.9, 0.7), 0.3, emit=((1.0, 0.85, 0.6), 2.5))
    # 岗亭（路右侧）
    GX0, GX1, GY0, GY1 = 4.6, 7.6, -1.5, 1.5
    B.box(GX0 - 0.3, GX1 + 0.3, GY0 - 0.3, GY1 + 0.3, 0, 0.2, 'conc')
    B.box(GX0, GX1, GY0, GY1, 0.2, 1.1, 'booth', skip=('-z',))
    B.box(GX0, GX1, GY0, GY1, 2.25, 2.65, 'booth')
    for (x, y) in ((GX0, GY0), (GX1, GY0), (GX1, GY1), (GX0, GY1)):
        B.box(x - 0.06 if x == GX0 else x - 0.12, x + 0.12 if x == GX0 else x + 0.06, y - 0.06 if y == GY0 else y - 0.12, y + 0.12 if y == GY0 else y + 0.06, 1.1, 2.25, 'trim')
    B.box(GX0 + 0.05, GX1 - 0.05, GY0 + 0.05, GY1 - 0.05, 1.1, 2.25, 'glass')
    B.box(GX0 - 0.35, GX1 + 0.35, GY0 - 0.35, GY1 + 0.35, 2.65, 2.85, 'trim')
    B.box(GX0 + 1.0, GX0 + 1.6, GY0 + 1.0, GY0 + 1.6, 2.85, 3.3, 'trim')
    B.box(GX0 - 0.45, GX0 - 0.25, -0.15, 0.15, 2.4, 2.6, 'lamp')
    B.col(GX0, GX1, GY0, GY1, 0, 2.85)
    # 道闸（红白相间）
    B.box(3.7, 4.1, -2.4, -2.0, 0, 1.05, 'trim')
    n = 12
    for k in range(n):
        x0 = 3.9 - k * 0.62; x1 = x0 - 0.62
        B.box(x1, x0, -2.27, -2.13, 0.92, 1.04, 'red' if k % 2 == 0 else 'white')
    B.box(4.1, 4.6, -2.3, -2.1, 0.85, 1.1, 'post')
    B.box(-3.9, -3.7, -2.3, -2.1, 0, 0.95, 'post')
    # 标牌（路左侧，朝外）
    sx = -7.5
    fs = front(-3.2)
    for a in (sx - 1.4, sx + 1.4): B.wbox(fs, a - 0.05, a + 0.05, 0, 2.2, -0.05, 0.05, 'post')
    B.wbox(fs, sx - 1.65, sx + 1.65, 0.75, 2.15, 0.05, 0.12, 'sign')
    B.wbox(fs, sx - 1.6, sx + 1.6, 0.8, 0.82, 0.12, 0.125, 'ink'); B.wbox(fs, sx - 1.6, sx + 1.6, 2.08, 2.1, 0.12, 0.125, 'ink')
    B.text(fs, 'hnl', sx, 1.78, 0.62, 0.12, 'ink', extrude=0.005, fnt=font('ariblk.ttf', 'arialbd.ttf'))
    B.text(fs, 'HAWKINS NATIONAL LABORATORY', sx, 1.28, 0.2, 0.12, 'ink', extrude=0.0, fnt=font('arial.ttf'))
    B.text(fs, 'U.S. DEPARTMENT OF ENERGY', sx, 1.0, 0.2, 0.12, 'ink', extrude=0.0, fnt=font('arial.ttf'))
    # 围栏：左 -40..-4.2，右 8.2..40，每 3 m 一根柱，顶上三道刺铁丝（外倾支架）
    def fence(xa, xb):
        nseg = max(1, int(round((xb - xa) / 3.0)))
        for k in range(nseg + 1):
            x = xa + (xb - xa) * k / nseg
            B.cyl(x, 0.0, 0, 2.45, 0.045, 'post', seg=6)
            if lod == 0: B.beam((x, 0, 2.4), (x, -0.42, 2.85), 0.04, 'post')
        pts = [(xa, 0, 0.05), (xb, 0, 0.05), (xb, 0, 2.4), (xa, 0, 2.4)]
        B.face2(pts, 'chain')
        B.beam((xa, 0, 2.42), (xb, 0, 2.42), 0.045, 'post')
        if lod == 0:
            for k in range(3):
                yy = -0.14 * (k + 1); zz = 2.55 + 0.1 * (k + 1)
                B.beam((xa, yy, zz), (xb, yy, zz), 0.012, 'post')
        B.col(min(xa, xb), max(xa, xb), -0.1, 0.1, 0, 2.5)
    fence(-40.0, -4.2); fence(8.2, 40.0)
    fp = front(-0.06)
    for x in (-20.0, 22.0):
        B.wbox(fp, x - 0.45, x + 0.45, 1.3, 1.9, 0, 0.01, 'sign')
        B.text(fp, 'U.S. GOVERNMENT PROPERTY\nNO TRESPASSING', x, 1.6, 0.09, 0.01, 'red', extrude=0.0, fnt=font('arialbd.ttf'))
    B.box(-4.0, 4.0, -3.5, 3.0, 0, 0.03, 'conc') if False else None
    return B, dict(door=[0.0, 0.0], img_fmt='AUTO',
                   cams=[((-5.0, -16.0, 1.6), (-1.0, 0.0, 1.4), 28), ((14.0, -14.0, 4.5), (0.0, 0.0, 1.0), 30)],
                   ref='lab_sign.png')

# =====================================================================  5. 霍金斯中学（Stockbridge, 原 Patrick Henry HS）
# 深红褐砖体育馆式主楼，正面巨大的低坡山墙上是深蓝色 “HAWKINS MIDDLE SCHOOL” 立体字和熊掌印；
# 一层通长平顶雨棚（米褐色金属檐板，细钢柱），雨棚下窗带和蓝色钢质双门；左侧单层教室翼。
def school_tex():
    sb = gen_brick(S, S, 2.1, 3.2004, (0.40, 0.23, 0.17), (0.52, 0.50, 0.47), 61, var=0.12)
    ss = gen_stucco(S, S, 2.1, 3.2, (0.60, 0.57, 0.50), 62)
    walls = strips_atlas('school_walls', [sb, ss], [3.0, 1.2])
    rd, rh = gen_shingle(S, S, 2.0, 2.0, (0.22, 0.22, 0.23), 63)
    return dict(walls=walls, roof=tile_set('school_roof', rd, rh, 2.5))

def school(lod, T):
    B = Bld('hawkins_middle_school', lod)
    B.mat('brick', tex=T['walls'], uv=('strip', 2.1, 3.2004, 0.0, 0.5), rough=0.9)
    B.mat('panel', tex=T['walls'], uv=('strip', 2.1, 3.2, 0.5, 1.0), rough=0.8)
    B.mat('roof', tex=T['roof'], uv=('tile', 2.0, 2.0), rough=0.92)
    flat(B, 'metal', (0.55, 0.51, 0.44), 0.5, 0.4)
    flat(B, 'trim', (0.62, 0.60, 0.56), 0.6)
    flat(B, 'glass', (0.07, 0.08, 0.09), 0.12)
    flat(B, 'door', (0.12, 0.24, 0.42), 0.45, 0.2)
    flat(B, 'ink', (0.10, 0.14, 0.33), 0.5)
    flat(B, 'inkw', (0.85, 0.86, 0.88), 0.5)
    flat(B, 'tar', (0.14, 0.14, 0.14), 0.95)
    flat(B, 'conc', (0.55, 0.54, 0.51), 0.95)
    flat(B, 'lamp', (1.0, 0.92, 0.75), 0.3, emit=((1.0, 0.9, 0.7), 3.0))
    X0, X1, Y1, ZE = -18.0, 18.0, 28.0, 6.5
    B.box(X0, X1, 0, Y1, 0, ZE, 'brick', skip=('-z', '+z'))
    ri = B.roof(X0, X1, 0, Y1, ZE, 16, 0.45, 'y', hipA=False, hipB=False, gable='brick', fascia='metal', gkey='metal')
    B.col(X0, X1, 0, Y1, 0, ri['zr'])
    f0 = front(0.0)
    # 山墙大字 + 熊掌
    fnt = font('COOPBL.TTF', 'ariblk.ttf', 'arialbd.ttf')
    B.text(f0, 'HAWKINS MIDDLE SCHOOL', 0.4, 7.7, 1.25, 0.0, 'ink', extrude=0.07, fnt=fnt, spacing=1.05)
    pa, pt = -2.0, 9.9
    B.disc(f0, pa, pt, 0.0, 0.5, 'ink', seg=14, thick=0.07)
    for (da, dt, r) in ((-0.62, 0.55, 0.2), (-0.22, 0.85, 0.21), (0.22, 0.85, 0.21), (0.62, 0.55, 0.2)):
        B.disc(f0, pa + da, pt + dt, 0.0, r, 'ink', seg=10, thick=0.07)
    # 雨棚
    CX0, CX1, CY = -26.0, X1, -3.4
    B.box(CX0, CX1, CY, 0, 3.05, 3.2, 'metal')
    B.box(CX0, CX1, CY - 0.08, CY + 0.05, 2.75, 3.55, 'metal')
    B.box(CX0 - 0.05, CX0 + 0.08, CY, 0, 2.75, 3.55, 'metal')
    for k in range(8):
        x = CX0 + 0.5 + k * (CX1 - CX0 - 1.0) / 7
        B.box(x - 0.07, x + 0.07, CY + 0.15, CY + 0.29, 0, 3.05, 'metal')
    for x in (-9.0, 0.0, 9.0): B.box(x - 0.35, x + 0.35, -0.5, -0.1, 2.9, 3.05, 'lamp')
    # 雨棚下：窗带、蓝门
    for x0 in (-15.5, -11.0, 3.5, 8.0, 12.5):
        B.window(f0, x0 + 1.8, 1.55, 3.4, 1.3, cols=4, rows=1, sashes=1, shutters=False, frame_key='metal', casing=0.07)
    for x in (0.0, -6.5):
        B.door(f0, x - 0.47, 0.92, 2.2, key='door', trim='metal', panels=False)
        B.door(f0, x + 0.47, 0.92, 2.2, key='door', trim='metal', panels=False)
        f0g = front(-0.02)
        B.wquad(f0g, x - 0.75, x - 0.55, 1.4, 1.8, 0, 'glass'); B.wquad(f0g, x + 0.55, x + 0.75, 1.4, 1.8, 0, 'glass')
    B.box(-26, X1, CY, 0, 0, 0.1, 'conc')
    # 侧面、背面
    for fr, (a0, a1) in ((left(X0), (2.0, 26.0)), (right(X1), (2.0, 26.0))):
        for k in range(5):
            y = a0 + (a1 - a0) * (k + 0.5) / 5
            B.window(fr, y, 3.6, 2.4, 1.6, cols=3, rows=1, sashes=1, shutters=False, frame_key='metal')
    bk = back(Y1)
    B.door(bk, 6.0, 1.8, 2.2, key='door', trim='metal', panels=False)
    # 左侧教室翼（单层平顶）
    WX0, WY0, WY1, WZ = -50.0, 3.0, 21.0, 4.2
    B.box(WX0, X0, WY0, WY1, 0, WZ, 'brick', skip=('-z', '+z'))
    B.face([Vector((WX0, WY0, WZ)), Vector((X0, WY0, WZ)), Vector((X0, WY1, WZ)), Vector((WX0, WY1, WZ))], 'tar', want=(0, 0, 1))
    B.box(WX0 - 0.1, X0, WY0 - 0.12, WY0 + 0.05, WZ - 0.3, WZ + 0.35, 'metal')
    B.box(WX0 - 0.12, WX0 + 0.05, WY0, WY1, WZ - 0.3, WZ + 0.35, 'metal')
    B.box(WX0, X0, WY1 - 0.05, WY1 + 0.12, WZ - 0.3, WZ + 0.35, 'metal')
    B.col(WX0, X0, WY0, WY1, 0, WZ)
    fw = front(WY0)
    for k in range(9):
        x = WX0 + 2.0 + k * 3.4
        if x > -27.5 and x < -18: continue
        B.window(fw, x + 1.2, 0.95, 2.6, 1.7, cols=3, rows=2, sashes=1, shutters=False, frame_key='metal', casing=0.06)
        B.wbox(fw, x - 0.15, x + 2.55, 0.0, 0.85, 0, 0.02, 'panel', skip=('-d',))
    B.door(fw, -22.5, 1.8, 2.2, key='door', trim='metal', panels=False)
    for k in range(7):
        x = WX0 + 3.0 + k * 4.3
        B.window(back(WY1), -x, 1.0, 2.6, 1.6, cols=3, rows=1, sashes=1, shutters=False, frame_key='metal')
    return B, dict(door=[0.0, 0.0],
                   cams=[((-6.0, -22.0, 1.6), (2.0, 3.0, 5.0), 26),
                         ((-40.0, -34.0, 9.0), (-8.0, 8.0, 4.0), 30)],
                   ref='school.png')

# =====================================================================  6. 主街店面一排（Jackson, GA 的 3rd St/ Mulberry St）
# 左→右：RadioShack（单层米色）| Melvald's 杂货店（两层红砖，蓝灰色木招牌带 + 白字，红白蓝扇形彩旗，大橱窗）|
#        五金店（两层刷白砖，薄荷绿线脚，菱形格饰带，拱窗，金属雨棚）| 红砖楼（高拱窗，Western Union 黄牌）。
def mainst_tex():
    sb = gen_brick(S, S, 2.1, 3.2004, (0.47, 0.22, 0.16), (0.60, 0.57, 0.52), 71, var=0.13)
    sp = gen_brick(S, S, 2.1, 3.2004, (0.86, 0.85, 0.79), (0.80, 0.79, 0.74), 72, var=0.02, flashed=0.0, dirt=0.14)
    walls = strips_atlas('mainst_walls', [sb, sp], [3.0, 1.6])
    st = gen_stucco(S, S, 2.0, 2.0, (0.80, 0.73, 0.60), 73)
    return dict(walls=walls, stucco=tile_set('mainst_stucco', st[0], st[1], 1.0))

def mainst(lod, T):
    B = Bld('main_street_row', lod)
    B.mat('brick', tex=T['walls'], uv=('strip', 2.1, 3.2004, 0.0, 0.5), rough=0.9)
    B.mat('paint', tex=T['walls'], uv=('strip', 2.1, 3.2004, 0.5, 1.0), rough=0.8)
    B.mat('stucco', tex=T['stucco'], uv=('tile', 2.0, 2.0), rough=0.9)
    flat(B, 'trim', (0.86, 0.85, 0.80), 0.6)
    flat(B, 'mint', (0.52, 0.68, 0.60), 0.6)
    flat(B, 'glass', (0.06, 0.07, 0.08), 0.08)
    flat(B, 'frame', (0.08, 0.08, 0.08), 0.4, 0.5)
    flat(B, 'signblue', (0.40, 0.48, 0.54), 0.7)
    flat(B, 'letter', (0.92, 0.90, 0.84), 0.5)
    flat(B, 'tar', (0.16, 0.16, 0.16), 0.95)
    flat(B, 'stone', (0.76, 0.72, 0.62), 0.85)
    flat(B, 'red', (0.68, 0.10, 0.10), 0.7, double=True)
    flat(B, 'white', (0.92, 0.92, 0.9), 0.7, double=True)
    flat(B, 'blue', (0.10, 0.14, 0.36), 0.7, double=True)
    flat(B, 'awning', (0.58, 0.58, 0.56), 0.5, 0.5)
    flat(B, 'yellow', (0.86, 0.70, 0.12), 0.6)
    flat(B, 'ink', (0.04, 0.04, 0.04), 0.6)
    flat(B, 'door', (0.30, 0.20, 0.12), 0.6)
    D = 18.0
    f0 = front(0.0)
    def bldg(x0, x1, h, key):
        B.box(x0, x1, 0, D, 0, h, key, skip=('-z', '+z'))
        B.face([Vector((x0, 0.3, h - 0.6)), Vector((x1, 0.3, h - 0.6)), Vector((x1, D - 0.3, h - 0.6)), Vector((x0, D - 0.3, h - 0.6))], 'tar', want=(0, 0, 1))
        B.box(x0 + 0.01, x1 - 0.01, 0.3, D - 0.3, h - 0.6, h, key, skip=('-z', '+z')) if False else None
        B.col(x0, x1, 0, D, 0, h)
    def storefront(x0, x1, door_x, frame='frame', bulk='brick', top=3.1, recess=1.2, pier=0.55):
        B.wbox(f0, x0, x0 + pier, 0, top + 0.5, 0, 0.12, bulk, skip=('-d',))
        B.wbox(f0, x1 - pier, x1, 0, top + 0.5, 0, 0.12, bulk, skip=('-d',))
        g0, g1 = x0 + pier, x1 - pier
        for (a0, a1) in ((g0, door_x - 0.95), (door_x + 0.95, g1)):
            if a1 - a0 < 0.3: continue
            B.wbox(f0, a0, a1, 0, 0.55, 0, 0.06, bulk, skip=('-d',))
            B.wquad(f0, a0, a1, 0.55, top, 0.02, 'glass')
            B.wbox(f0, a0, a1, 0.55, 0.62, 0.02, 0.08, frame, skip=('-d',)); B.wbox(f0, a0, a1, top - 0.06, top, 0.02, 0.08, frame, skip=('-d',))
            n = max(1, int((a1 - a0) / 1.6))
            for k in range(n + 1):
                a = a0 + (a1 - a0) * k / n
                B.wbox(f0, a - 0.04, a + 0.04, 0.55, top, 0.02, 0.08, frame, skip=('-d',))
        # 内凹的入口
        B.face([f0.M(door_x - 0.95, 0.01, 0), f0.M(door_x + 0.95, 0.01, 0), f0.M(door_x + 0.95, 0.01, -recess), f0.M(door_x - 0.95, 0.01, -recess)], 'stone', want=(0, 0, 1))
        for sgn in (-1, 1):
            a = door_x + sgn * 0.95
            B.face([f0.M(a, 0, 0), f0.M(a, 0, -recess), f0.M(a, top, -recess), f0.M(a, top, 0)], 'glass', want=f0.R * (-sgn))
        B.face([f0.M(door_x - 0.95, top, 0), f0.M(door_x + 0.95, top, 0), f0.M(door_x + 0.95, top, -recess), f0.M(door_x - 0.95, top, -recess)], 'trim', want=(0, 0, -1))
        fr_in = front(recess)
        B.door(fr_in, door_x, 0.95, 2.2, key='frame', trim='frame', lites=(1, 1, 0.3), panels=False)
        B.wquad(front(0.0), door_x - 0.95, door_x + 0.95, 2.4, top, 0.02, 'glass')
        B.wbox(f0, x0, x1, top, top + 0.42, 0, 0.06, 'glass', skip=('-d',))      # 上亮（棱镜玻璃带）
    # A — RadioShack（单层抹灰）
    AX0, AX1 = -15.5, -6.5
    bldg(AX0, AX1, 5.2, 'stucco')
    storefront(AX0, AX1, -11.0, frame='frame', bulk='stucco', top=3.0)
    B.wbox(f0, AX0, AX1, 4.9, 5.25, 0, 0.18, 'trim', skip=('-d',))
    B.wbox(f0, -13.6, -8.4, 3.75, 4.6, 0, 0.12, 'white')
    B.text(f0, 'RADIO SHACK', -11.0, 4.17, 0.5, 0.12, 'red', extrude=0.01, fnt=font('arialbd.ttf'))
    # B — Melvald's
    MX0, MX1, MH = -6.5, 6.5, 8.8
    bldg(MX0, MX1, MH, 'brick')
    storefront(MX0, MX1, 0.0, top=3.1)
    sb0, sb1 = 3.55, 4.75
    fsb = front(-0.75)
    B.wbox(fsb, MX0 + 0.1, MX1 - 0.1, sb0, sb1, 0, 0.75, 'signblue', skip=('+d',))
    B.face([fsb.M(MX0 + 0.1, sb0, 0), fsb.M(MX1 - 0.1, sb0, 0), fsb.M(MX1 - 0.1, sb0, 0.75), fsb.M(MX0 + 0.1, sb0, 0.75)], 'trim', want=(0, 0, -1))
    if lod == 0:
        for k in range(30):
            a = MX0 + 0.3 + k * (MX1 - MX0 - 0.6) / 29
            B.wbox(fsb, a - 0.025, a + 0.025, sb0, sb1, 0, 0.02, 'signblue', skip=('-d',))
    B.wbox(fsb, MX0 + 0.05, MX1 - 0.05, sb1, sb1 + 0.1, -0.02, 0.06, 'trim')
    B.wbox(fsb, MX0 + 0.05, MX1 - 0.05, sb0 - 0.08, sb0, -0.02, 0.06, 'trim')
    B.text(fsb, "MELVALD'S  GENERAL  STORE", 0.0, (sb0 + sb1) / 2, 0.62, 0.02, 'letter', extrude=0.02, fnt=font('ROCKB.TTF', 'georgiab.ttf', 'arialbd.ttf'), spacing=1.1)
    for a in (-5.85, 5.85):
        pts = [fsb.M(a, (sb0 + sb1) / 2 + dy, 0.045) for dy in (0,)]
        c = (sb0 + sb1) / 2
        B.face([fsb.M(a, c - 0.16, 0.045), fsb.M(a + 0.16, c, 0.045), fsb.M(a, c + 0.16, 0.045), fsb.M(a - 0.16, c, 0.045)], 'letter', want=fsb.O)
    # 扇形彩旗（红白蓝 bunting）
    def bunting(a, top, r=0.55, seg=8):
        cols_ = ['red', 'white', 'blue']
        fb = front(-0.05)
        for band in range(3):
            r0 = r * (1 - band / 3); r1 = r * (1 - (band + 1) / 3)
            for k in range(seg):
                t0 = math.pi + math.pi * k / seg; t1 = math.pi + math.pi * (k + 1) / seg
                p = [fb.M(a + r0 * math.cos(t0), top + r0 * math.sin(t0), 0), fb.M(a + r0 * math.cos(t1), top + r0 * math.sin(t1), 0)]
                if r1 > 0.01: p += [fb.M(a + r1 * math.cos(t1), top + r1 * math.sin(t1), 0), fb.M(a + r1 * math.cos(t0), top + r1 * math.sin(t0), 0)]
                else: p += [fb.M(a, top, 0)]
                B.face2(p, cols_[band])
    for a in (-4.9, -3.75, -2.6, 2.6, 3.75, 4.9): bunting(a, 3.5)
    for k, x in enumerate((-4.6, -1.6, 1.6, 4.6)):
        B.window(f0, x, 5.4, 1.0, 1.9, cols=1, rows=2, shutters=False, frame_key='trim')
        B.wbox(f0, x - 0.65, x + 0.65, 7.36, 7.56, 0, 0.08, 'stone', skip=('-d',))
    if lod == 0:
        for k in range(26):
            a = MX0 + 0.25 + k * 0.5
            B.wbox(f0, a, a + 0.25, MH - 0.75, MH - 0.55, 0, 0.1, 'brick', skip=('-d',))
    B.wbox(f0, MX0, MX1, MH - 0.55, MH - 0.35, 0, 0.16, 'brick', skip=('-d',))
    B.wbox(f0, MX0, MX1, MH - 0.08, MH + 0.05, -0.02, 0.2, 'stone', skip=('-d',))
    # C — 五金店（刷白砖 + 薄荷绿）
    HX0, HX1, HH = 6.5, 20.5, 9.4
    bldg(HX0, HX1, HH, 'paint')
    storefront(HX0, HX1, 13.5, frame='frame', bulk='paint', top=3.1)
    fa = front(-1.6)
    B.face([fa.M(HX0 + 0.3, 3.65, -1.6), fa.M(HX1 - 0.3, 3.65, -1.6), fa.M(HX1 - 0.3, 3.15, 0), fa.M(HX0 + 0.3, 3.15, 0)], 'awning', want=(0, -0.5, 1))
    B.face([fa.M(HX0 + 0.3, 3.65, -1.6), fa.M(HX1 - 0.3, 3.65, -1.6), fa.M(HX1 - 0.3, 3.15, 0), fa.M(HX0 + 0.3, 3.15, 0)], 'awning', want=(0, 0.5, -1))
    B.wbox(fa, HX0 + 0.3, HX1 - 0.3, 3.0, 3.15, 0, 0.04, 'awning')
    B.wbox(f0, HX0, HX1, 3.95, 4.15, 0, 0.1, 'mint', skip=('-d',))
    B.wbox(f0, HX0 + 0.6, HX1 - 0.6, 4.15, 4.95, 0, 0.02, 'trim', skip=('-d',))
    B.text(f0, 'HAWKINS HARDWARE CO.', 13.5, 4.55, 0.48, 0.02, 'mint', extrude=0.015, fnt=font('arialbd.ttf'))
    B.wbox(f0, HX0, HX1, 4.95, 5.1, 0, 0.1, 'mint', skip=('-d',))
    for x in (8.6, 11.6, 15.4, 18.4):
        a0, a1, t0, t1 = x - 0.55, x + 0.55, 5.6, 7.5
        B.wquad(f0, a0, a1, t0, t1, 0.01, 'glass')
        seg = 6
        arc = [f0.M(x + 0.55 * math.cos(math.pi * k / seg), t1 + 0.55 * math.sin(math.pi * k / seg), 0.01) for k in range(seg + 1)]
        B.face(arc, 'glass', want=f0.O)
        for k in range(seg):
            c0, s0 = math.cos(math.pi * k / seg), math.sin(math.pi * k / seg); c1, s1 = math.cos(math.pi * (k + 1) / seg), math.sin(math.pi * (k + 1) / seg)
            B.face([f0.M(x + 0.55 * c0, t1 + 0.55 * s0, 0.05), f0.M(x + 0.75 * c0, t1 + 0.75 * s0, 0.05), f0.M(x + 0.75 * c1, t1 + 0.75 * s1, 0.05), f0.M(x + 0.55 * c1, t1 + 0.55 * s1, 0.05)], 'mint', want=f0.O)
        B.wbox(f0, a0 - 0.2, a0, t0, t1, 0, 0.05, 'mint', skip=('-d',)); B.wbox(f0, a1, a1 + 0.2, t0, t1, 0, 0.05, 'mint', skip=('-d',))
        B.wbox(f0, a0 - 0.25, a1 + 0.25, t0 - 0.12, t0, 0, 0.09, 'mint', skip=('-d',))
    # 菱形格饰带（两层之间 + 檐下）
    def lattice(a0, a1, t0, t1, n):
        B.wbox(f0, a0, a1, t0, t1, 0, 0.015, 'trim', skip=('-d',))
        if lod: return
        w = (a1 - a0) / n
        for k in range(n):
            x0 = a0 + k * w
            B.beam(f0.M(x0, t0 + 0.04, 0.03), f0.M(x0 + w, t1 - 0.04, 0.03), 0.04, 'mint', h=0.02)
            B.beam(f0.M(x0, t1 - 0.04, 0.03), f0.M(x0 + w, t0 + 0.04, 0.03), 0.04, 'mint', h=0.02)
    lattice(HX0 + 1.0, 12.8, HH - 1.35, HH - 0.7, 8); lattice(14.2, HX1 - 1.0, HH - 1.35, HH - 0.7, 8)
    B.wbox(f0, HX0, HX1, HH - 0.6, HH - 0.25, 0, 0.25, 'mint', skip=('-d',))
    if lod == 0:
        for k in range(46):
            a = HX0 + 0.15 + k * 0.3
            B.wbox(f0, a, a + 0.14, HH - 0.25, HH - 0.12, 0, 0.2, 'trim', skip=('-d',))
    B.wbox(f0, HX0, HX1, HH - 0.12, HH, -0.02, 0.3, 'trim', skip=('-d',))
    # D — 红砖楼（高拱窗 + Western Union）
    DX0, DX1, DH = 20.5, 28.5, 9.0
    bldg(DX0, DX1, DH, 'brick')
    storefront(DX0, DX1, 24.5, top=3.0)
    for x in (22.2, 24.5, 26.8):
        a0, a1, t0, t1 = x - 0.5, x + 0.5, 5.0, 7.3
        B.wquad(f0, a0, a1, t0, t1, 0.012, 'trim')
        arc = [f0.M(x + 0.5 * math.cos(math.pi * k / 6), t1 + 0.5 * math.sin(math.pi * k / 6), 0.012) for k in range(7)]
        B.face(arc, 'trim', want=f0.O)
        B.wbox(f0, a0 - 0.1, a1 + 0.1, t0 - 0.12, t0, 0, 0.08, 'stone', skip=('-d',))
    B.wbox(f0, DX0, DX1, DH - 0.5, DH, -0.02, 0.22, 'brick', skip=('-d',))
    fw = front(-0.05)
    B.wbox(fw, 27.0, 28.3, 2.1, 2.75, 0, 0.04, 'yellow')
    B.text(fw, 'WESTERN\nUNION', 27.65, 2.43, 0.2, 0.04, 'ink', extrude=0.0, fnt=font('arialbd.ttf'), line=0.85)
    # 两端外露山墙 + 后墙门
    for x in (-11.0, 0.0, 13.5, 24.5):
        B.door(back(D), x, 1.0, 2.1, key='door', panels=True)
    return B, dict(door=[0.0, -1.2],
                   cams=[((-9.0, -6.5, 1.6), (2.0, 0.0, 3.0), 24),
                         ((40.0, -26.0, 10.0), (6.0, 4.0, 3.0), 30)],
                   ref='melvalds.png')

def melvalds(lod, T):
    """Melvald's 单栋（从整排里切出来，给布局里单独占位的 melvalds 用）。"""
    B, meta = mainst(lod, T)
    B.name = 'melvalds'
    soft = ('stucco', 'paint', 'mint', 'awning', 'white', 'yellow')
    B.crop(lambda c, k: c.x < -6.52 or c.x > 6.52 or (abs(c.x) > 6.45 and k in soft))
    meta['cams'] = [((-9.0, -6.5, 1.6), (2.0, 0.0, 3.0), 24), ((-14.0, -16.0, 6.0), (0.0, 4.0, 3.5), 30)]
    return B, meta

# =====================================================================  7. Benny's Burgers（Lithia Springs, 7413 Lee Rd, Tiffany's Kitchen）
# 单层餐馆：蓝灰搭接壁板，宽大的斜披檐带（同色壁板），深色沥青瓦低坡四坡顶，白色窗套和窗边白百叶，
# 玻璃门，屋顶前沿立着白底红字的 Benny's BURGERS 灯箱，左前砌块花池和旗杆。
def bennys_tex():
    sb = gen_brick(S, S, 2.1, 3.2004, (0.46, 0.47, 0.47), (0.55, 0.55, 0.53), 81, var=0.06, blen=0.42)
    ss = gen_lap(S, S, 2.1, 3.2, (0.42, 0.47, 0.52), 82, exp=0.2, dirt=0.12)
    walls = strips_atlas('bennys_walls', [sb, ss], [2.5, 2.0])
    rd, rh = gen_shingle(S, S, 2.0, 2.0, (0.20, 0.20, 0.21), 83)
    return dict(walls=walls, roof=tile_set('bennys_roof', rd, rh, 2.5))

def bennys(lod, T):
    B = Bld('bennys_burgers', lod)
    B.mat('block', tex=T['walls'], uv=('strip', 2.1, 3.2004, 0.0, 0.5), rough=0.9)
    B.mat('siding', tex=T['walls'], uv=('strip', 2.1, 3.2, 0.5, 1.0), rough=0.7)
    B.mat('roof', tex=T['roof'], uv=('tile', 2.0, 2.0), rough=0.92)
    flat(B, 'trim', (0.88, 0.88, 0.86), 0.55)
    flat(B, 'glass', (0.07, 0.08, 0.09), 0.1)
    flat(B, 'sign', (0.94, 0.92, 0.86), 0.5, emit=((0.9, 0.88, 0.8), 0.35))
    flat(B, 'red', (0.70, 0.10, 0.10), 0.5)
    flat(B, 'frame', (0.75, 0.75, 0.73), 0.4, 0.5)
    flat(B, 'alu', (0.70, 0.70, 0.70), 0.4, 0.7)
    flat(B, 'fred', (0.62, 0.08, 0.09), 0.8, double=True)
    flat(B, 'fwhite', (0.92, 0.92, 0.9), 0.8, double=True)
    flat(B, 'fblue', (0.10, 0.13, 0.32), 0.8, double=True)
    X0, X1, Y1, ZE = -6.0, 8.0, 10.0, 2.75
    B.box(X0, X1, 0, Y1, 0, 0.4, 'block', skip=('-z',))
    B.box(X0, X1, 0, Y1, 0.4, ZE, 'siding', skip=('-z', '+z'))
    B.col(X0, X1, 0, Y1, 0, ZE + 1.0)
    B.mansard(X0, X1, 0, Y1, ZE, 0.85, 0.5, 0.6, 'siding', 'roof')
    # 披檐顶上的低坡四坡顶
    B.roof(X0 - 0.1, X1 + 0.1, -0.1, Y1 + 0.1, ZE + 0.85, 18, 0.1, 'x', hipA=True, hipB=True, gutters=False, fascia='trim')
    f0 = front(0.0)
    B.door(f0, 0.0, 0.95, 2.15, key='frame', trim='trim', lites=(1, 1, 0.25), panels=False)
    for (x, w) in ((-3.3, 2.6), (2.2, 1.2), (5.4, 2.2)):
        B.window(f0, x, 0.85, w, 1.5, cols=2 if w > 2 else 1, rows=1, sashes=1, shutters=(w > 2), sw=0.4, shut='trim', trim='trim')
    fr_ = right(X1)
    B.window(fr_, 3.0, 0.9, 1.2, 1.3, cols=1, rows=1, sashes=1, shutters=False)
    B.window(fr_, 7.0, 0.9, 1.2, 1.3, cols=1, rows=1, sashes=1, shutters=False)
    bk = back(Y1)
    B.door(bk, 4.5, 0.9, 2.05, key='alu', panels=False)
    B.window(bk, -2.0, 1.3, 1.0, 0.8, cols=1, rows=1, sashes=1, shutters=False)
    B.box(3.6, 5.4, Y1, Y1 + 1.0, 0, 0.15, 'block')
    B.window(left(X0), 4.0, 0.9, 1.4, 1.3, cols=1, rows=1, sashes=1, shutters=False)
    # 屋顶招牌
    sx, sy, z0, z1 = 3.2, 0.9, ZE + 1.05, ZE + 2.55
    for a in (sx - 1.2, sx + 1.2): B.box(a - 0.06, a + 0.06, sy + 0.05, sy + 0.17, ZE + 0.6, z0, 'alu')
    B.box(sx - 1.75, sx + 1.75, sy - 0.12, sy + 0.12, z0, z1, 'frame')
    fs = front(sy - 0.12)
    B.wbox(fs, sx - 1.68, sx + 1.68, z0 + 0.06, z1 - 0.06, 0, 0.01, 'sign')
    B.text(fs, "Benny's", sx, z0 + 1.05, 0.62, 0.01, 'red', extrude=0.008, fnt=font('segoescb.ttf', 'georgiab.ttf', 'arialbd.ttf'))
    B.wbox(fs, sx - 1.2, sx + 1.2, z0 + 0.69, z0 + 0.73, 0.01, 0.02, 'red')
    B.text(fs, 'BURGERS', sx, z0 + 0.45, 0.42, 0.01, 'red', extrude=0.008, fnt=font('ariblk.ttf', 'arialbd.ttf'))
    if lod == 0:
        B.text(fs, 'Family Owned & Operated Since 1956', sx, z0 + 0.17, 0.1, 0.01, 'red', extrude=0.0, fnt=font('arialbd.ttf'))
    # 屋顶排烟罩 + 花池 + 旗杆
    if lod == 0:
        B.box(4.5, 5.5, 6.5, 7.5, ZE + 1.2, ZE + 2.0, 'alu'); B.box(4.4, 5.6, 6.4, 7.6, ZE + 2.0, ZE + 2.1, 'alu')
    B.box(-6.6, -1.4, -2.3, -0.5, 0, 0.75, 'block', skip=('-z',))
    B.col(-6.6, -1.4, -2.3, -0.5, 0, 0.75)
    fx, fy = -5.4, -1.6
    B.cyl(fx, fy, 0.75, 6.2, 0.045, 'alu', seg=6)
    fw, fh, fz = 1.2, 0.65, 6.05
    for k in range(7):
        za = fz - fh + fh * k / 7; zb = fz - fh + fh * (k + 1) / 7
        B.face2([(fx, fy, za), (fx, fy - fw, za), (fx, fy - fw, zb), (fx, fy, zb)], 'fred' if k % 2 == 0 else 'fwhite')
    B.face2([(fx - 0.004, fy, fz - fh * 0.54), (fx - 0.004, fy - fw * 0.42, fz - fh * 0.54), (fx - 0.004, fy - fw * 0.42, fz), (fx - 0.004, fy, fz)], 'fblue')
    return B, dict(door=[0.0, 0.0],
                   cams=[((-1.5, -9.5, 1.7), (2.0, 2.0, 2.6), 26),
                         ((-14.0, -15.0, 4.0), (1.0, 3.0, 2.0), 30)],
                   ref='bennys_sign.jpg')

# =====================================================================
BUILDERS = [('wheeler_house', wheeler_tex, wheeler, 'Wheeler house (Maple St) — East Point GA'),
            ('byers_house', byers_tex, byers, 'Byers house — Fayetteville GA'),
            ('byers_shed', byers_tex, byers_shed, "Will's tool shed next to the Byers house"),
            ('police_station', police_tex, police, 'Hawkins Police Station — Douglasville GA'),
            ('hawkins_lab', lab_tex, lab, 'Hawkins National Laboratory main building — Emory Briarcliff (GMHI)'),
            ('hawkins_lab_gate', labgate_tex, labgate, 'Hawkins Lab gate, guard booth, sign, chain-link fence'),
            ('hawkins_middle_school', school_tex, school, 'Hawkins Middle School — Stockbridge GA (Patrick Henry HS)'),
            ('main_street_row', mainst_tex, mainst, "Main St storefront row: RadioShack, Melvald's, Hardware, Western Union — Jackson GA"),
            ('melvalds', mainst_tex, melvalds, "Melvald's General Store (single building cut from the row) — Jackson Drug, Jackson GA"),
            ('bennys_burgers', bennys_tex, bennys, "Benny's Burgers — Lithia Springs GA")]

def run(name, texf, buildf, desc):
    reset()
    log('==== build', name)
    T = texf()
    B, meta = buildf(0, T)
    ob = B.finish()
    path = os.path.join(OUTD, name + '.glb')
    fmt = meta.get('img_fmt', 'JPEG')
    size0 = export_glb(ob, path, fmt=fmt)
    tris0 = B.tris; bb = B.bbox; cols = B.cols
    log(name, 'LOD0 tris', tris0, 'bytes', size0)
    shots = []
    if not NO_RENDER:
        shots = render_preview([ob], meta['cams'], os.path.join(SHOTS, 'town_' + name + '_blender'))
    ob.hide_render = True; ob.hide_viewport = True
    scale_images(ob, 0.5)
    B1, _ = buildf(1, T)
    ob1 = B1.finish()
    path1 = os.path.join(OUTD, name + '_lod1.glb')
    size1 = export_glb(ob1, path1, fmt=fmt)
    log(name, 'LOD1 tris', B1.tris, 'bytes', size1)
    mn, mx = bb
    # Blender (x, y, z) → glTF/game (x, z, -y)
    gmin = [mn[0], mn[2], -mx[1]]; gmax = [mx[0], mx[2], -mn[1]]
    entry = dict(id=name, name=name, desc=desc, file='%s.glb' % name, lod1='%s_lod1.glb' % name,
                 footprint=[round(gmax[0] - gmin[0], 2), round(gmax[2] - gmin[2], 2)], height=round(gmax[1], 2),
                 bbox=dict(min=[round(v, 2) for v in gmin], max=[round(v, 2) for v in gmax]),
                 origin='front-door ground center, front faces +Z', door=meta['door'], colliders=cols,
                 tris=tris0, tris_lod1=B1.tris, bytes=size0, bytes_lod1=size1, ref=meta.get('ref'),
                 preview_cams=[[[round(l[0], 2), round(l[2], 2), round(-l[1], 2)], [round(t[0], 2), round(t[2], 2), round(-t[1], 2)], f]
                               for (l, t, f) in meta['cams']])
    update_manifest(entry)
    log('done', name, json.dumps({k: entry[k] for k in ('footprint', 'height', 'tris', 'tris_lod1', 'bytes')}))
    return entry

names = [b[0] for b in BUILDERS]
todo = names if WHICH == 'all' else WHICH.split(',')
for b in BUILDERS:
    if b[0] in todo:
        try:
            run(*b)
        except Exception as e:
            import traceback; traceback.print_exc()
            log('FAILED', b[0], e)
log('all done')
