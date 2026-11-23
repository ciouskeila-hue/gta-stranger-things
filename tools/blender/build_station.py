# build_station.py — 霍金斯警局（m03）室内壳：值班大厅 + 霍普办公室 + 车库 + 南立面，Blender 建模 + 合成 PBR 贴图 → 一个 GLB
#   blender -b --factory-startup --python tools/blender/build_station.py -- web/assets/act1/m03/station.glb [--retex[=key,..]] [--preview <dir>]
# 参照第一季（霍金斯警局值班大厅 / 霍普办公室剧照）：奶油色刷漆墙、一整排木框大窗 + 百叶帘 + 宝蓝色窗帘、矿棉板吊顶上的双管日光灯、
#   木办公桌 + 米色文件柜 + 打字机、咖啡壶；霍普的办公室是深色木墙板隔出来的一间，上半截玻璃 + 百叶、窗前白纱帘；
#   车库是刷漆煤渣砖墙（下灰绿上米白）、水泥地、钢梁楼板、卷帘门。外立面红砖。
# 坐标 = 游戏世界坐标。大厅 x[0, 12] z[0, 8] 层高 2.9；车库 x[12.2, 22] z[0, 8] 高 3.4；霍普办公室 x[0, 4.8] z[0, 3.65]。
import os, sys, math, json, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import shellkit as K
from shellkit import V, face, box, bx, ybox, cyl, lathe, plain_wall, molding, wall_pt, wall_dir, casing, poster, decal_h, mat, tex_or_make, TEX
K.init(os.path.join(K.HERE, 'station_src'), 'st_')
ART = K.ART
REG = json.load(open(os.path.join(ART, 'atlas.json')))
TEX['atlas'] = {'d': os.path.join(ART, 'atlas.jpg')}
AH = 1536 / 2048

# ===================================================================== 贴图
def make_plaster():      # 1.0 m 一张：奶油色乳胶漆的石膏墙（橘皮纹 + 一点脏）
    N = 1024
    op = K.noise((N, N), 1.6, 1) * 0.6 + K.noise((N, N), 5, 2) * 0.4
    c = np.ones((N, N, 3), np.float32) * np.array([0.85, 0.80, 0.67])
    c *= (1 + 0.02 * op)[:, :, None]
    c *= (1 - 0.02 * np.clip(K.noise((N, N), 80, 3), 0, 2))[:, :, None]
    return {'d': np.clip(c, 0, 1), 'n': K.enc_n(K.normal_from_height(op * 0.06, 6.0)), 'r': np.full((N, N, 3), 0.62, np.float32)}

def make_vct():          # 1.22 m 一张：12 英寸（30.5 cm）米色塑胶地砖，4 × 4，带杂色斑点、接缝、打蜡的光
    N = 1024; t = N / 4
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    ix, iy = np.floor(xx / t), np.floor(yy / t)
    r = np.random.default_rng(3); tone = r.uniform(0.92, 1.06, (4, 4))[iy.astype(int), ix.astype(int)]
    alt = ((ix + iy) % 2) * 0.05
    base = np.array([0.66, 0.62, 0.52])
    sp = (r.uniform(0, 1, (N, N)) > 0.985).astype(np.float32); sp = np.clip(K.blur(sp, 1.0) * 5, 0, 1)
    sp2 = np.clip(K.noise((N, N), 2.5, 7) - 1.2, 0, 1)
    c = base[None, None, :] * (tone - alt)[:, :, None] * (1 - 0.35 * sp - 0.2 * sp2)[:, :, None]
    u = xx % t; v = yy % t; m = np.minimum(np.minimum(u, t - u), np.minimum(v, t - v))
    seam = np.clip(1 - m / 1.5, 0, 1); c *= (1 - 0.35 * seam)[:, :, None]
    scuff = np.clip(K.noise((N, N), 40, 9), 0, 2) * 0.06; c *= (1 - scuff)[:, :, None]
    R = np.clip(0.32 + 0.2 * np.clip(K.noise((N, N), 30, 11), 0, 2) + 0.3 * seam, 0.2, 0.9)
    return {'d': np.clip(c, 0, 1), 'n': K.enc_n(K.normal_from_height(1 - seam, 1.2)), 'r': np.repeat(R[:, :, None], 3, 2)}

def make_tile():         # 吊顶矿棉板（Poly Haven ceiling_interior 的蠕虫纹，板边一圈倒角）
    N = 1024
    d = K.load_px(K.T('ceiling_interior', 'Diffuse.jpg'), (N, N)); L = K.lum(d); L = L / L.mean()
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    e = np.minimum(np.minimum(xx, N - 1 - xx), np.minimum(yy, N - 1 - yy)); bev = np.clip(e / 10.0, 0, 1)
    c = np.array([0.86, 0.85, 0.80]) * (0.9 + 0.1 * np.clip(L, 0.3, 1.6))[:, :, None] * (0.78 + 0.22 * bev)[:, :, None]
    n = K.combine_n(K.normal_from_height(bev, 1.5), K.dec_n(K.load_px(K.T('ceiling_interior', 'nor_gl.jpg'), (N, N))), 0.6)
    return {'d': np.clip(c, 0, 1), 'n': K.enc_n(n)}

def make_block2():       # 车库：刷漆的煤渣砖，下 1.2 m 灰绿、上米白（1 张 = 2 m 宽 × 2 m 高的贴图，竖向单独按墙高拉）
    d = K.load_px(K.T('concrete_block_wall', 'Diffuse.jpg'), (1024, 1024))
    L = K.lum(d); L = L / (L.mean() + 1e-5)
    c = np.array([0.74, 0.72, 0.64])[None, None, :] * np.clip(0.5 + 0.55 * L, 0, 1.15)[:, :, None]
    c *= (1 - 0.06 * np.clip(K.noise((1024, 1024), 40, 5), 0, 2))[:, :, None]
    return {'d': np.clip(c, 0, 1), 'n': K.load_px(K.T('concrete_block_wall', 'nor_gl.jpg'), (1024, 1024)), 'r': K.load_px(K.T('concrete_block_wall', 'Rough.jpg'), (1024, 1024))}

def make_gfloor():       # 车库水泥地：油渍 + 轮胎印
    N = 1024
    d = K.load_px(K.T('garage_floor', 'Diffuse.jpg'), (N, N)) * np.array([0.82, 0.81, 0.78])
    oil = np.clip(K.noise((N, N), 26, 4) - 1.0, 0, 1.5); d *= (1 - 0.45 * oil)[:, :, None]
    r = K.load_px(K.T('garage_floor', 'Rough.jpg'), (N, N)); r = np.clip(r - 0.35 * oil[:, :, None], 0.1, 1)
    return {'d': np.clip(d, 0, 1), 'n': K.load_px(K.T('garage_floor', 'nor_gl.jpg'), (N, N)), 'r': r}

def make_brick():        # 外立面：红砖（20 × 6.5 cm + 1 cm 灰缝），1 m 一张
    N = 1024; ppm = N
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    bh, bw, mo = 0.0756 * ppm, 0.2125 * ppm, 0.011 * ppm
    row = np.floor(yy / bh); off = (row % 2) * bw / 2
    u = (xx + off) % bw; v = yy % bh
    m = np.minimum(np.minimum(u, bw - u), np.minimum(v, bh - v))
    mortar = np.clip(1 - (m - mo / 2) / 1.5, 0, 1)
    idx = (np.floor((xx + off) / bw) * 37 + row * 91) % 997
    r = np.random.default_rng(8); tone = r.uniform(0.75, 1.15, 1000)[idx.astype(int)]; hue = r.uniform(-0.05, 0.05, 1000)[idx.astype(int)]
    det = K.lum(K.load_px(K.T('concrete_block_wall', 'Diffuse.jpg'), (N, N))); det = det / det.mean()
    brick = np.stack([0.46 + hue, 0.22 + hue * 0.3, 0.15 + hue * 0], -1) * tone[:, :, None] * (0.8 + 0.2 * det)[:, :, None]
    c = brick * (1 - mortar[:, :, None]) + (np.array([0.58, 0.55, 0.50]) * (0.8 + 0.2 * det)[:, :, None]) * mortar[:, :, None]
    return {'d': np.clip(c, 0, 1), 'n': K.enc_n(K.normal_from_height((1 - mortar) * 0.8 + 0.1 * det, 3.0)), 'r': np.full((N, N, 3), 0.85, np.float32)}

def make_paneling():     # 霍普办公室：中深色胡桃木企口墙板
    r = np.random.default_rng(31); w = []
    while sum(w) < 1.22 - 0.2: w.append(r.choice([0.1, 0.2, 0.15]))
    w.append(1.22 - sum(w))
    return K.boards('american_walnut_veneer', 512, 1024, 420, w, (0.30, 0.19, 0.105), 5, contrast=0.3)

def make_curtain():      # 宝蓝色厚窗帘（织纹）
    N = 512; n = K.load_px(K.T('fabric_pattern_05', 'nor_gl.jpg'), (N, N))
    c = np.ones((N, N, 3), np.float32) * np.array([0.05, 0.11, 0.36]) * (1 + 0.1 * K.noise((N, N), 2, 3))[:, :, None]
    return {'d': np.clip(c, 0, 1), 'n': n}

tex_or_make('plaster', make_plaster)
tex_or_make('vct', make_vct)
tex_or_make('tile2', make_tile)
tex_or_make('block', make_block2)
tex_or_make('gfloor', make_gfloor)
tex_or_make('brick', make_brick)
tex_or_make('panel', make_paneling)
tex_or_make('curtain', make_curtain)
tex_or_make('desk', K.tint_src('sapele_veneer', (1024, 1024), (0.34, 0.20, 0.10), 1.15))
tex_or_make('deskd', K.tint_src('walnut_veneer', (1024, 1024), (0.22, 0.12, 0.06), 1.2))
tex_or_make('deck', K.tint_src('garage_floor', (512, 512), (0.22, 0.22, 0.22), 1.0, flat=0.5))

mat('plaster', tex='plaster', rough=0.62)
mat('vct', tex='vct')
mat('tile', tex='tile2', rough=0.95)
mat('block', tex='block')
mat('block_lo', color=(0.52, 0.62, 0.52), tex='block')   # 下半截灰绿（乘色）
mat('gfloor', tex='gfloor')
mat('brick', tex='brick')
mat('panel', tex='panel')
mat('curtain', tex='curtain', rough=0.95)
mat('desk', tex='desk', rough=0.4)
mat('deskd', tex='deskd', rough=0.4)
mat('deck', tex='deck', rough=0.7)
mat('atlas', tex='atlas', rough=0.75)
mat('tbar', color=(0.86, 0.85, 0.80), rough=0.45)
mat('wframe', color=(0.70, 0.66, 0.55), rough=0.5)        # 木窗框（米白漆）
mat('slat', color=(0.80, 0.78, 0.70), rough=0.4, metal=0.2)
mat('glass', color=(0.012, 0.016, 0.02), rough=0.05, metal=0.3)
mat('iglass', color=(0.5, 0.52, 0.5), rough=0.05, metal=0.0)
mat('alu', color=(0.72, 0.72, 0.70), rough=0.35, metal=0.9)
mat('steel', color=(0.45, 0.46, 0.45), rough=0.45, metal=0.8)
mat('steel_dk', color=(0.16, 0.17, 0.17), rough=0.5, metal=0.7)
mat('beige', color=(0.62, 0.58, 0.48), rough=0.45, metal=0.3)  # 米色铁皮文件柜
mat('cove', color=(0.20, 0.15, 0.10), rough=0.55)
mat('black', color=(0.025, 0.025, 0.025), rough=0.5)
mat('chrome', color=(0.85, 0.86, 0.86), rough=0.15, metal=1.0)
mat('brass', color=(0.78, 0.60, 0.30), rough=0.3, metal=1.0)
mat('orange', color=(0.50, 0.20, 0.06), rough=0.4)        # 橘红人造革椅
mat('olive', color=(0.24, 0.26, 0.16), rough=0.5)
mat('sheer', color=(0.82, 0.80, 0.72), rough=0.9)
mat('paper', color=(0.84, 0.82, 0.74), rough=0.9)
mat('manila', color=(0.74, 0.62, 0.38), rough=0.85)
mat('typer', color=(0.42, 0.44, 0.40), rough=0.35, metal=0.3)
mat('plastic', color=(0.80, 0.76, 0.66), rough=0.45)
mat('red', color=(0.50, 0.08, 0.06), rough=0.5)
mat('yellow', color=(0.80, 0.62, 0.08), rough=0.55)
mat('green', color=(0.12, 0.30, 0.14), rough=0.6)
mat('concrete', color=(0.45, 0.44, 0.42), rough=0.9)

# ===================================================================== 尺寸
H, GH = 2.9, 3.4
EWX = (12.0, 12.2)                       # 大厅 / 车库之间的墙
GDOOR = (3.0, 4.2, 2.1)                  # 那道墙上的门 z0, z1, 高
OFX, OFZ, PT = 4.8, 3.65, 0.06           # 霍普办公室隔墙中线 x、z，半厚
ODOOR = (3.75, 4.6, 2.05)                # 办公室门（南隔墙）x0, x1, 高
ROLL = (14.5, 20.5, 2.9)                 # 卷帘门洞
FDOOR = (5.8, 7.4, 2.15)                 # 正门（南墙，双扇玻璃门）
WY0, WY1 = 0.95, 2.25
WIN_W = [(1.0, 2.8), (4.3, 5.8), (6.1, 7.6)]          # 西墙窗（z），第一扇在霍普办公室里
WIN_N = [(5.3, 6.8)]                                   # 北墙窗（x）
WIN_S = [(2.9, 4.4), (9.0, 10.5)]                      # 南墙窗（x）

oN, nN = V(0, 0, 0), V(0, 0, 1)
oW, nW = V(0, 0, 8), V(1, 0, 0)          # u = 8 − z
oS, nS = V(12, 0, 8), V(0, 0, -1)        # u = 12 − x
oE, nE = V(EWX[0], 0, 0), V(-1, 0, 0)    # u = z
def uv_pl(u, v): return (u / 1.0, v / 1.0)
def uv_pn(u, v): return (u / 1.22, v / 2.44)

def office_wall(o, n, u0, u1, holes=(), top=H, m='plaster', uvf=uv_pl):
    plain_wall(m, o, n, u0, u1, 0, top, holes=holes, uvf=uvf)
    segs = [(u0, u1)]
    for h in holes:
        if h[2] < 0.05: segs = sum([[(a, min(b, h[0])), (max(a, h[1]), b)] for a, b in segs], [])
    for a, b in segs:
        if b - a > 0.01: molding('cove' if m == 'plaster' else 'deskd', o, n, a, b, 0, [(0.0, 0.0), (0.006, 0.0), (0.004, 0.006), (0.003, 0.1), (0.0, 0.101)] if m == 'plaster' else K.BASE_PROF)

def reveal(o, n, u0, u1, v0, v1, depth, m='plaster', sill=True):
    dv = wall_dir(n)
    for u, sg in ((u0, 1), (u1, -1)):
        face(m, [wall_pt(o, n, u, v0), wall_pt(o, n, u, v1), wall_pt(o, n, u, v1, -depth), wall_pt(o, n, u, v0, -depth)], n=dv * sg, s=0.6)
    face(m, [wall_pt(o, n, u0, v1), wall_pt(o, n, u1, v1), wall_pt(o, n, u1, v1, -depth), wall_pt(o, n, u0, v1, -depth)], n=V(0, -1, 0), s=0.6)
    if sill and v0 > 0.05:
        c0 = wall_pt(o, n, u0 - 0.03, v0 - 0.03, -depth); c1 = wall_pt(o, n, u1 + 0.03, v0, 0.05)
        box('wframe', min(c0[0], c1[0]), max(c0[0], c1[0]), v0 - 0.03, v0, min(c0[2], c1[2]), max(c0[2], c1[2]), s=0.6)

def blinds(o, n, u0, u1, v0, v1, off, tilt=1.3, raised=0.0):
    """百叶帘：铝片每 2.5 cm 一片，tilt = 叶片转角（0 = 平，1.57 = 合上）；raised = 收起的比例。"""
    dv = wall_dir(n); up = V(0, 1, 0)
    top = v1 - 0.04
    bot = v0 + (top - v0) * raised
    box_ = K.obox
    head = (wall_pt(o, n, u0 - 0.02, top, off) + wall_pt(o, n, u1 + 0.02, v1, off + 0.04)) / 2
    box_('slat', head, [dv, up, n], [(u1 - u0) / 2 + 0.02, 0.02, 0.02])
    if raised > 0:   # 收起来的一叠
        st = (wall_pt(o, n, u0, top - 0.09, off) + wall_pt(o, n, u1, top, off)) / 2 + n * 0.02
        box_('slat', st, [dv, up, n], [(u1 - u0) / 2, 0.045, 0.014])
    y = top - 0.03
    ca, sa = math.cos(tilt), math.sin(tilt)
    ax_w = nrm_(n * ca + up * sa); ax_t = nrm_(np.cross(dv, ax_w))
    while raised == 0 and y > bot:
        c = (wall_pt(o, n, u0, y, off) + wall_pt(o, n, u1, y, off)) / 2 + n * 0.02
        box_('slat', c, [dv, ax_w, ax_t], [(u1 - u0) / 2, 0.021, 0.0008])
        y -= 0.04
    if raised == 0:
        box_('slat', (wall_pt(o, n, u0, bot, off) + wall_pt(o, n, u1, bot, off)) / 2 + n * 0.02, [dv, up, n], [(u1 - u0) / 2, 0.006, 0.014])
    for u in (u0 + 0.12, (u0 + u1) / 2, u1 - 0.12):     # 梯绳
        p0 = wall_pt(o, n, u, top, off) + n * 0.02; p1 = wall_pt(o, n, u, bot if raised == 0 else top - 0.09, off) + n * 0.02
        cyl('sheer', p0, p1, 0.0015, seg=4, caps=(False, False))
def nrm_(a): return a / (np.linalg.norm(a) + 1e-12)

def curtain(o, n, ua, W, vb, vt, off, m='curtain', folds=7, amp=0.035):
    pts = []
    for i in range(folds * 2 + 1):
        t = i / (folds * 2); pts.append((ua + W * t, off + amp * (1 + math.sin(t * folds * 2 * math.pi))))
    for i in range(len(pts) - 1):
        (u_a, f_a), (u_b, f_b) = pts[i], pts[i + 1]
        q = [wall_pt(o, n, u_a, vb, f_a), wall_pt(o, n, u_b, vb, f_b), wall_pt(o, n, u_b, vt, f_b), wall_pt(o, n, u_a, vt, f_a)]
        face(m, q, n=n, s=0.5); face(m, q, n=-n, s=0.5)

def window(o, n, u0, u1, v0, v1, depth=0.2, blue=True, sheer=False, tilt=1.3):
    reveal(o, n, u0, u1, v0, v1, depth)
    dv = wall_dir(n)
    g = -depth + 0.06
    face('glass', [wall_pt(o, n, u0, v0, g), wall_pt(o, n, u1, v0, g), wall_pt(o, n, u1, v1, g), wall_pt(o, n, u0, v1, g)], n=n)
    # 木窗框：上下两排、每排三格（参照剧照里的多格大窗）
    vm = v0 + (v1 - v0) * 0.62
    bars = [(u0, u1, v0, v0 + 0.06), (u0, u1, v1 - 0.05, v1), (u0, u0 + 0.05, v0, v1), (u1 - 0.05, u1, v0, v1), (u0, u1, vm - 0.025, vm + 0.025)]
    for k in (1, 2): uu = u0 + (u1 - u0) * k / 3; bars.append((uu - 0.02, uu + 0.02, v0, v1))
    for (a, b, c, d) in bars:
        p0 = wall_pt(o, n, a, c, g - 0.005); p1 = wall_pt(o, n, b, d, g + 0.04)
        box('wframe', min(p0[0], p1[0]), max(p0[0], p1[0]), c, d, min(p0[2], p1[2]), max(p0[2], p1[2]), s=0.5)
    blinds(o, n, u0 + 0.02, u1 - 0.02, v0 + 0.02, v1, -0.06, tilt=tilt)
    if blue:
        rod = v1 + 0.15
        cyl('brass', wall_pt(o, n, u0 - 0.35, rod, 0.08), wall_pt(o, n, u1 + 0.35, rod, 0.08), 0.01, seg=8)
        for ua in (u0 - 0.33, u1 + 0.33 - 0.36):
            curtain(o, n, ua, 0.36, v0 - 0.15, rod, 0.04)
    if sheer:
        rod = v1 + 0.08
        cyl('brass', wall_pt(o, n, u0 - 0.1, rod, 0.05), wall_pt(o, n, u1 + 0.1, rod, 0.05), 0.008, seg=8)
        curtain(o, n, u0 - 0.08, (u1 - u0) * 0.35, v0 - 0.05, rod, 0.03, m='sheer', folds=9, amp=0.015)
        curtain(o, n, u1 + 0.08 - (u1 - u0) * 0.35, (u1 - u0) * 0.35, v0 - 0.05, rod, 0.03, m='sheer', folds=9, amp=0.015)

# ===================================================================== 大厅：地面、吊顶、墙
face('vct', [V(0, 0, 0), V(EWX[0], 0, 0), V(EWX[0], 0, 8), V(0, 0, 8)], n=V(0, 1, 0), s=1.22)
face('vct', [V(EWX[0], 0, GDOOR[0]), V(EWX[1], 0, GDOOR[0]), V(EWX[1], 0, GDOOR[1]), V(EWX[0], 0, GDOOR[1])], n=V(0, 1, 0), s=1.22)
# 吊顶：2 × 4 英尺矿棉板 + T 形龙骨（UV 一张图 = 0.61 m × 0.61 m → 板面两张）
YT = H + 0.006
TW, TL = 0.61, 1.22
for i in range(int(EWX[0] / TW) + 1):
    for j in range(int(8 / TL) + 1):
        a, b, c, d = i * TW, min((i + 1) * TW, EWX[0]), j * TL, min((j + 1) * TL, 8)
        if b - a < 1e-3 or d - c < 1e-3: continue
        face('tile', [V(a, YT, c), V(b, YT, c), V(b, YT, d), V(a, YT, d)], uvs=[((x - i * TW) / TW, (z - j * TL) / TW) for x, z in ((a, c), (b, c), (b, d), (a, d))], n=V(0, -1, 0))
for i in range(1, int(EWX[0] / TW) + 1): box('tbar', i * TW - 0.012, i * TW + 0.012, H - 0.004, YT, 0, 8, skip=('+y',))
for j in range(1, int(8 / TL) + 1): box('tbar', 0, EWX[0], H - 0.004, YT, j * TL - 0.012, j * TL + 0.012, skip=('+y',))
# 西墙：三扇窗（第一扇在霍普办公室：白纱帘，没有蓝帘）
wh = [(8 - b, 8 - a, WY0, WY1) for a, b in WIN_W]
office_wall(oW, nW, 8 - OFZ + PT, 8, holes=[h for h in wh if h[0] > 8 - OFZ], m='panel', uvf=uv_pn)
office_wall(oW, nW, 0, 8 - OFZ - PT, holes=[h for h in wh if h[0] < 8 - OFZ])
for k, (a, b) in enumerate(WIN_W):
    if k == 0: window(oW, nW, 8 - b, 8 - a, WY0, WY1, blue=False, sheer=True, tilt=1.1)
    else: window(oW, nW, 8 - b, 8 - a, WY0, WY1)
# 北墙：办公室段（木板）+ 大厅段（窗、值班表黑板、软木板）
office_wall(oN, nN, 0, OFX - PT, m='panel', uvf=uv_pn)
office_wall(oN, nN, OFX + PT, EWX[0], holes=[(a, b, WY0, WY1) for a, b in WIN_N])
for a, b in WIN_N: window(oN, nN, a, b, WY0, WY1)
# 南墙（u = 12 − x）：正门双玻璃门 + 两扇窗
sh_ = [(12 - FDOOR[1], 12 - FDOOR[0], 0, FDOOR[2])] + [(12 - b, 12 - a, WY0, WY1) for a, b in WIN_S]
office_wall(oS, nS, 0, 12, holes=sh_)
for a, b in WIN_S: window(oS, nS, 12 - b, 12 - a, WY0, WY1)
reveal(oS, nS, 12 - FDOOR[1], 12 - FDOOR[0], 0, FDOOR[2], 0.22, sill=False)
# 正门：铝框双扇玻璃门（关着）+ 门上的金字
fz = 8.12
for (a, b) in ((FDOOR[0], (FDOOR[0] + FDOOR[1]) / 2), ((FDOOR[0] + FDOOR[1]) / 2, FDOOR[1])):
    for (x0, x1, y0, y1) in [(a, b, 0, 0.18), (a, b, FDOOR[2] - 0.08, FDOOR[2]), (a, a + 0.06, 0, FDOOR[2]), (b - 0.06, b, 0, FDOOR[2]), (a, b, 0.95, 1.0)]:
        box('alu', x0, x1, y0, y1, fz - 0.025, fz + 0.025)
    face('glass', [V(a + 0.06, 0.18, fz), V(b - 0.06, 0.18, fz), V(b - 0.06, FDOOR[2] - 0.08, fz), V(a + 0.06, FDOOR[2] - 0.08, fz)], n=V(0, 0, -1))
    cyl('chrome', V(b - 0.12 if a == FDOOR[0] else a + 0.12, 0.85, fz - 0.03), V(b - 0.12 if a == FDOOR[0] else a + 0.12, 1.25, fz - 0.03), 0.012, seg=8)
rr = REG['door_sign']
face('atlas', [V(FDOOR[1] - 0.1, 1.55, fz - 0.03), V(FDOOR[0] + 0.1, 1.55, fz - 0.03), V(FDOOR[0] + 0.1, 1.75, fz - 0.03), V(FDOOR[1] - 0.1, 1.75, fz - 0.03)],
     uvs=[(rr[2], 1 - rr[3]), (rr[0], 1 - rr[3]), (rr[0], 1 - rr[1]), (rr[2], 1 - rr[1])], n=V(0, 0, -1))
# 东墙（到车库）：门洞 + 开着的钢门（贴在车库那边墙上）
office_wall(oE, nE, 0, 8, holes=[(GDOOR[0], GDOOR[1], 0, GDOOR[2])])
reveal(oE, nE, GDOOR[0], GDOOR[1], 0, GDOOR[2], EWX[1] - EWX[0], m='steel', sill=False)
casing('steel', oE, nE, GDOOR[0], GDOOR[1], GDOOR[2], w=0.05, d=0.012)
box('steel', EWX[1], EWX[1] + 0.045, 0.0, 2.08, GDOOR[0] - 1.05, GDOOR[0] - 0.02, s=0.8)   # 门扇开着贴墙
cyl('chrome', V(EWX[1] + 0.05, 1.0, GDOOR[0] - 0.95), V(EWX[1] + 0.1, 1.0, GDOOR[0] - 0.95), 0.025, seg=10)

# ===================================================================== 霍普办公室隔墙：下半木板、中间玻璃（百叶收起）、上半木板；里外都贴木板
def partition(axis, c, a, b, doors=(), wins=()):
    """axis = 'x'：墙沿 x 方向（z = c）；'z'：沿 z 方向（x = c）。a..b 是沿墙范围；doors/wins = [(u0, u1)]。"""
    if axis == 'x':
        sides = [(V(0, 0, c - PT), V(0, 0, -1)), (V(0, 0, c + PT), V(0, 0, 1))]
    else:
        sides = [(V(c - PT, 0, 0), V(-1, 0, 0)), (V(c + PT, 0, 0), V(1, 0, 0))]
    for (o, n) in sides:
        # 这面墙的 u 坐标：wall_dir(n)
        dv = wall_dir(n)
        def U(s): return float(np.dot((V(s, 0, c) if axis == 'x' else V(c, 0, s)) - o, dv))
        ua, ub = sorted((U(a), U(b)))
        holes = [tuple(sorted((U(p), U(q)))) + (0, ODOOR[2]) for p, q in doors] + [tuple(sorted((U(p), U(q)))) + (1.0, 2.1) for p, q in wins]
        inside = (axis == 'x' and n[2] < 0) or (axis == 'z' and n[0] < 0)
        office_wall(o, n, ua, ub, holes=holes, m='panel' if inside else 'plaster', uvf=uv_pn if inside else uv_pl)
        for (h0, h1, v0, v1) in holes:
            casing('deskd', o, n, h0, h1, v1, w=0.06, d=0.014)
            if v0 > 0: box_sill(o, n, h0, h1, v0)
    # 洞口的侧板 / 玻璃 / 窗框
    for p, q in list(doors) + list(wins):
        v1 = ODOOR[2] if (p, q) in doors else 2.1; v0 = 0 if (p, q) in doors else 1.0
        if axis == 'x':
            for s in (p, q): face('deskd', [V(s, v0, c - PT), V(s, v1, c - PT), V(s, v1, c + PT), V(s, v0, c + PT)], n=V(1 if s == p else -1, 0, 0), s=0.6)
            face('deskd', [V(p, v1, c - PT), V(q, v1, c - PT), V(q, v1, c + PT), V(p, v1, c + PT)], n=V(0, -1, 0), s=0.6)
            if v0 > 0:
                face('iglass', [V(p, v0, c), V(q, v0, c), V(q, v1, c), V(p, v1, c)], n=V(0, 0, 1)); face('iglass', [V(p, v0, c), V(q, v0, c), V(q, v1, c), V(p, v1, c)], n=V(0, 0, -1))
        else:
            for s in (p, q): face('deskd', [V(c - PT, v0, s), V(c - PT, v1, s), V(c + PT, v1, s), V(c + PT, v0, s)], n=V(0, 0, 1 if s == p else -1), s=0.6)
            face('deskd', [V(c - PT, v1, p), V(c - PT, v1, q), V(c + PT, v1, q), V(c + PT, v1, p)], n=V(0, -1, 0), s=0.6)
            if v0 > 0:
                face('iglass', [V(c, v0, p), V(c, v0, q), V(c, v1, q), V(c, v1, p)], n=V(1, 0, 0)); face('iglass', [V(c, v0, p), V(c, v0, q), V(c, v1, q), V(c, v1, p)], n=V(-1, 0, 0))
def box_sill(o, n, h0, h1, v0):
    c0 = wall_pt(o, n, h0 - 0.02, v0 - 0.025, 0.0); c1 = wall_pt(o, n, h1 + 0.02, v0, 0.04)
    box('deskd', min(c0[0], c1[0]), max(c0[0], c1[0]), v0 - 0.025, v0, min(c0[2], c1[2]), max(c0[2], c1[2]), s=0.6)
PW_S = [(0.35, 3.45)]          # 南隔墙玻璃段 x
PW_E = [(0.5, 3.2)]            # 东隔墙玻璃段 z
partition('x', OFZ, 0, OFX + PT, doors=[(ODOOR[0], ODOOR[1])], wins=PW_S)
partition('z', OFX, 0, OFZ - PT, wins=PW_E)
# 玻璃里侧的百叶（收起）
oPs, nPs = V(0, 0, OFZ - PT), V(0, 0, -1)       # 南隔墙北面（办公室里）：wall_dir = (−1, 0, 0) → u = −x
blinds(oPs, nPs, -PW_S[0][1], -PW_S[0][0], 1.0, 2.1, 0.0, raised=0.85)
oPe, nPe = V(OFX - PT, 0, 0), V(-1, 0, 0)       # 东隔墙西面：wall_dir = (0, 0, 1) → u = z
blinds(oPe, nPe, PW_E[0][0], PW_E[0][1], 1.0, 2.1, 0.0, tilt=0.5)
# 办公室门（开着，贴在隔墙里面）+ 门牌
dx1 = ODOOR[0]
box('deskd', dx1 - 0.84, dx1, 0.0, 2.02, OFZ - PT - 0.045, OFZ - PT, s=0.6)
box('iglass', dx1 - 0.74, dx1 - 0.1, 1.15, 1.9, OFZ - PT - 0.047, OFZ - PT - 0.043)
cyl('brass', V(dx1 - 0.76, 1.0, OFZ - PT - 0.045), V(dx1 - 0.76, 1.0, OFZ - PT - 0.1), 0.025, seg=12)
rr = REG['chief']
face('atlas', [V(ODOOR[0] - 0.75, 1.42, OFZ + PT + 0.004), V(ODOOR[0] - 0.05, 1.42, OFZ + PT + 0.004), V(ODOOR[0] - 0.05, 1.55, OFZ + PT + 0.004), V(ODOOR[0] - 0.75, 1.55, OFZ + PT + 0.004)],
     uvs=[(rr[0], 1 - rr[3]), (rr[2], 1 - rr[3]), (rr[2], 1 - rr[1]), (rr[0], 1 - rr[1])], n=V(0, 0, 1))

# ===================================================================== 霍普办公室家具
# 深色木办公桌 (3.0, 2.2)：1.6 × 0.8，台面顶 0.785，两个抽屉柜朝南（霍普那边）
DX, DZ = 3.0, 2.2
def desk(cx, cz, yaw, w=1.6, d=0.8, top=0.785, m='deskd', modesty=True):
    ybox(m, cx, cz, yaw, w, d, top - 0.035, top)
    ca, sa = math.cos(yaw), math.sin(yaw)
    def P(x, z): return (cx + x * ca + z * sa, cz - x * sa + z * ca)
    for sx in (-1, 1):
        px, pz = P(sx * (w / 2 - 0.22), 0)
        ybox(m, px, pz, yaw, 0.42, d - 0.06, 0.04, top - 0.035)
        for k in range(3):
            qx, qz = P(sx * (w / 2 - 0.22), (d - 0.06) / 2 + 0.008)
            ybox(m, qx, qz, yaw, 0.38, 0.016, 0.08 + k * 0.22, 0.28 + k * 0.22)
            hx, hz = P(sx * (w / 2 - 0.22), (d - 0.06) / 2 + 0.02)
            ybox('brass', hx, hz, yaw, 0.1, 0.012, 0.17 + k * 0.22, 0.19 + k * 0.22)
        bx_, bz_ = P(sx * (w / 2 - 0.22), 0); ybox('black', bx_, bz_, yaw, 0.40, d - 0.08, 0.0, 0.04)
    if modesty:
        mx, mz = P(0, -(d / 2 - 0.05)); ybox(m, mx, mz, yaw, w - 0.84, 0.02, 0.25, top - 0.035)
desk(DX, DZ, 0.0)
# 桌面上：文件架、一摞档案夹、电话（转盘，米色）、烟灰缸（JS 的台灯、口供册、咖啡杯、打字机挪到 GLB 里的打字机）
def typewriter(cx, y, cz, yaw):
    ybox('typer', cx, cz, yaw, 0.44, 0.34, y, y + 0.07)
    ca, sa = math.cos(yaw), math.sin(yaw)
    def P(x, z): return (cx + x * ca + z * sa, cz - x * sa + z * ca)
    bx2, bz2 = P(0, -0.08); ybox('typer', bx2, bz2, yaw, 0.44, 0.2, y + 0.07, y + 0.13)
    rx, rz = P(0, -0.14); cyl('black', V(*(lambda a: (a[0], y + 0.16, a[1]))(P(-0.25, -0.14))), V(*(lambda a: (a[0], y + 0.16, a[1]))(P(0.25, -0.14))), 0.025, seg=12)
    kx, kz = P(0, 0.08); ybox('black', kx, kz, yaw, 0.36, 0.14, y + 0.07, y + 0.085)
    px_, pz_ = P(0, -0.2); ybox('paper', px_, pz_, yaw, 0.21, 0.004, y + 0.14, y + 0.33)
def phone(cx, y, cz, yaw, m='plastic'):
    ybox(m, cx, cz, yaw, 0.2, 0.22, y, y + 0.08)
    cyl('black', V(cx - 0.06, y + 0.081, cz + 0.02), V(cx - 0.06, y + 0.083, cz + 0.02), 0.06, seg=14)
    ca, sa = math.cos(yaw), math.sin(yaw)
    cyl(m, V(cx - 0.11 * ca, y + 0.11, cz + 0.11 * sa - 0.05), V(cx + 0.11 * ca, y + 0.11, cz - 0.11 * sa - 0.05), 0.022, seg=8)
typewriter(2.55, 0.785, 2.3, 0.25)
phone(2.35, 0.785, 1.95, 0.0)
for k in range(6): ybox(random.choice(['manila', 'manila', 'paper', 'red']), 3.45, 2.42, 0.1 + k * 0.03, 0.24, 0.31, 0.785 + k * 0.012, 0.785 + (k + 1) * 0.012)
for k in range(4): ybox('manila', 2.0 + k * 0.025, 2.45, 0, 0.01, 0.26, 0.79, 0.99)      # 立式文件架
ybox('steel_dk', 2.04, 2.45, 0, 0.12, 0.27, 0.785, 0.8)
lathe('glass', V(3.75, 0.785, 1.95), [(0, 0), (0.06, 0), (0.065, 0.03), (0.05, 0.03), (0.045, 0.01), (0, 0.01)], seg=12)
# 访客椅（麦克坐在 (3.0, 1.35)、面朝南）+ 霍普的转椅（桌南边）
def chair(cx, cz, yaw, m='desk', seat=0.45, arms=False):
    ca, sa = math.cos(yaw), math.sin(yaw)
    def P(x, y, z): return V(cx + x * ca + z * sa, y, cz - x * sa + z * ca)
    ybox(m, cx, cz, yaw, 0.44, 0.42, seat - 0.04, seat)
    for sx in (-0.19, 0.19):
        for sz in (-0.18, 0.18): cyl(m, P(sx, 0, sz), P(sx, seat - 0.04, sz), 0.016, seg=6)
        cyl(m, P(sx, seat, -0.19), P(sx * 1.02, seat + 0.42, -0.23), 0.015, seg=6)
    K.obox(m, P(0, seat + 0.34, -0.22), [V(ca, 0, -sa), V(0, 1, 0), V(sa, 0, ca)], [0.2, 0.08, 0.012])
    if arms:
        for sx in (-0.22, 0.22): K.obox(m, P(sx, seat + 0.2, 0), [V(ca, 0, -sa), V(0, 1, 0), V(sa, 0, ca)], [0.02, 0.015, 0.2])
chair(3.0, 1.35, 0.0)
chair(3.75, 1.2, -0.35)
def swivel(cx, cz, yaw, m='olive'):
    ca, sa = math.cos(yaw), math.sin(yaw)
    for k in range(5):
        a = k / 5 * 2 * math.pi; cyl('chrome', V(cx, 0.06, cz), V(cx + math.cos(a) * 0.3, 0.03, cz + math.sin(a) * 0.3), 0.015, seg=6)
    cyl('chrome', V(cx, 0.06, cz), V(cx, 0.42, cz), 0.025, seg=10)
    ybox(m, cx, cz, yaw, 0.5, 0.48, 0.42, 0.52)
    K.obox(m, V(cx - sa * 0.25, 0.8, cz - ca * 0.25), [V(ca, 0, -sa), V(0, 1, 0), V(sa, 0, ca)], [0.24, 0.27, 0.05])
swivel(2.05, 2.95, math.pi - 0.4)
# 文件柜（东隔墙边、北墙角）、衣帽架、墙上的证书和州地图
def cabinet(x0, z0, w, d, h, yaw_s='+x', m='beige', n=4):
    box(m, x0, x0 + w, 0.0, h, z0, z0 + d, s=0.8)
    for k in range(n):
        y0 = 0.04 + k * (h - 0.06) / n; y1 = y0 + (h - 0.06) / n - 0.015
        if yaw_s == '+x': box(m, x0 + w, x0 + w + 0.012, y0, y1, z0 + 0.02, z0 + d - 0.02); box('chrome', x0 + w + 0.012, x0 + w + 0.03, (y0 + y1) / 2 + 0.05, (y0 + y1) / 2 + 0.07, z0 + d / 2 - 0.07, z0 + d / 2 + 0.07)
        elif yaw_s == '-x': box(m, x0 - 0.012, x0, y0, y1, z0 + 0.02, z0 + d - 0.02); box('chrome', x0 - 0.03, x0 - 0.012, (y0 + y1) / 2 + 0.05, (y0 + y1) / 2 + 0.07, z0 + d / 2 - 0.07, z0 + d / 2 + 0.07)
        elif yaw_s == '+z': box(m, x0 + 0.02, x0 + w - 0.02, y0, y1, z0 + d, z0 + d + 0.012); box('chrome', x0 + w / 2 - 0.07, x0 + w / 2 + 0.07, (y0 + y1) / 2 + 0.05, (y0 + y1) / 2 + 0.07, z0 + d + 0.012, z0 + d + 0.03)
        else: box(m, x0 + 0.02, x0 + w - 0.02, y0, y1, z0 - 0.012, z0); box('chrome', x0 + w / 2 - 0.07, x0 + w / 2 + 0.07, (y0 + y1) / 2 + 0.05, (y0 + y1) / 2 + 0.07, z0 - 0.03, z0 - 0.012)
cabinet(4.1, 0.1, 0.58, 0.47, 1.32, '-x', m='deskd')
cabinet(4.1, 0.6, 0.58, 0.47, 1.32, '-x', m='deskd')
for k in range(8): box(random.choice(['manila', 'paper', 'manila']), 4.15, 4.62, 1.32 + k * 0.01, 1.33 + k * 0.01, 0.15 + random.uniform(-0.02, 0.02), 0.45)
cabinet(0.08, 0.05, 0.47, 0.62, 1.32, '+z', m='beige')
cyl('deskd', V(0.35, 0, 3.3), V(0.35, 1.8, 3.3), 0.02, seg=8)                         # 衣帽架
for k in range(4): a = k * math.pi / 2; cyl('deskd', V(0.35, 1.7, 3.3), V(0.35 + math.cos(a) * 0.15, 1.78, 3.3 + math.sin(a) * 0.15), 0.01, seg=6)
for k in range(4): a = k * math.pi / 2 + 0.3; cyl('deskd', V(0.35, 0.02, 3.3), V(0.35 + math.cos(a) * 0.25, 0.01, 3.3 + math.sin(a) * 0.25), 0.012, seg=6)
oWp, nWp = oW, nW
for (o, n, u, y, key, w) in [(oN, nN, 1.6, 1.6, 'cert', 0.32), (oN, nN, 2.1, 1.65, 'cert2', 0.3), (oN, nN, 3.0, 1.55, 'map', 1.0), (oE, nE, 0.0, 0.0, 'memo0', 0.0)]:
    if w == 0: continue
    rr = REG[key]; hh = w * (rr[3] - rr[1]) / (rr[2] - rr[0]) * AH
    poster('atlas', REG, o, n, u, y, w, hh, key, off=0.015)
# ===================================================================== 大厅家具
# 两张副手的木桌（打字机、电话、台灯座、文件）+ 弗洛的接待桌（正门边）
desk(10.0, 1.55, math.pi, m='desk'); typewriter(9.7, 0.785, 1.6, -0.15); phone(10.5, 0.785, 1.4, 0.2)
for k in range(5): ybox('paper', 10.35, 1.75, 0.2 * k, 0.21, 0.29, 0.785 + k * 0.004, 0.789 + k * 0.004)
swivel(10.0, 0.75, 0.0, m='orange')
desk(9.6, 6.35, 0.0, m='desk'); typewriter(9.8, 0.785, 6.45, math.pi + 0.2); phone(9.05, 0.785, 6.2, math.pi)
for k in range(7): ybox('manila', 9.2, 6.15, 0.1 * k, 0.24, 0.31, 0.785 + k * 0.014, 0.795 + k * 0.014)
swivel(9.6, 7.1, math.pi, m='orange')
# 弗洛的接待台（L 形木柜台，面朝正门）
box('desk', 3.4, 5.4, 0.0, 1.05, 5.75, 6.25, s=0.8); box('desk', 3.35, 5.45, 1.05, 1.09, 5.7, 6.32, s=0.8)
box('desk', 3.4, 3.9, 0.0, 0.76, 4.55, 5.75, s=0.8); box('desk', 3.35, 3.95, 0.76, 0.79, 4.5, 5.75, s=0.8)
box('desk', 3.9, 5.4, 0.74, 0.77, 5.3, 5.75, s=0.8)
typewriter(4.6, 0.77, 5.5, math.pi); phone(4.0, 0.79, 4.85, math.pi / 2, m='red')
box('steel_dk', 3.5, 3.85, 0.79, 0.97, 5.0, 5.35); cyl('black', V(3.68, 0.97, 5.2), V(3.68, 1.25, 5.25), 0.004, seg=4)    # 无线电台 + 天线
for k in range(4): ybox('paper', 5.0, 6.05, 0.1, 0.22, 0.29, 1.09 + k * 0.003, 1.093 + k * 0.003)
swivel(4.6, 4.95, math.pi * 0.0, m='olive')
# 咖啡台（东墙北段）：矮柜 + 咖啡壶 + 杯子
box('desk', 11.45, 11.98, 0.0, 0.9, 0.3, 1.5, s=0.8)
lathe('chrome', V(11.7, 0.9, 0.6), [(0, 0), (0.1, 0), (0.1, 0.04), (0.085, 0.06), (0.085, 0.38), (0.06, 0.42), (0.02, 0.45), (0, 0.45)], seg=16)
cyl('black', V(11.6, 1.0, 0.6), V(11.58, 1.0, 0.6), 0.02, seg=8)
for k in range(4): lathe('plastic', V(11.62 + (k % 2) * 0.12, 0.9, 0.95 + (k // 2) * 0.13), [(0, 0), (0.035, 0), (0.04, 0.09), (0, 0.09)], seg=10)
box('red', 11.55, 11.9, 0.9, 1.05, 1.15, 1.35)
# 大地图桌（JS 里的地图平面放在 0.911）：粗木台面 + 四条方腿
box('desk', 6.6, 8.6, 0.86, 0.905, 3.15, 4.45, s=0.9)
for (x, z) in ((6.7, 3.25), (8.5, 3.25), (6.7, 4.35), (8.5, 4.35)): box('desk', x - 0.04, x + 0.04, 0.0, 0.86, z - 0.04, z + 0.04)
box('desk', 6.7, 8.5, 0.7, 0.74, 3.22, 3.28); box('desk', 6.7, 8.5, 0.7, 0.74, 4.32, 4.38)
# 几把橘红人造革等候椅（正门东侧，靠南墙）
for k in range(3):
    x = 10.3 + k * 0.55
    ybox('orange', x, 7.6, 0.0, 0.48, 0.45, 0.42, 0.5); K.obox('orange', V(x, 0.78, 7.82), [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)], [0.23, 0.18, 0.03])
    for sx in (-0.2, 0.2): cyl('chrome', V(x + sx, 0, 7.4), V(x + sx, 0.42, 7.4), 0.012, seg=6); cyl('chrome', V(x + sx, 0, 7.8), V(x + sx, 0.95, 7.85), 0.012, seg=6)
# 旗杆（西南角）
cyl('brass', V(0.5, 0.0, 7.5), V(0.5, 0.06, 7.5), 0.15, seg=14)
cyl('deskd', V(0.5, 0.06, 7.5), V(0.5, 2.4, 7.5), 0.018, seg=8)
lathe('brass', V(0.5, 2.4, 7.5), [(0, 0), (0.03, 0.02), (0, 0.09)], seg=10)
rr = REG['flag']
for k in range(8):
    t0, t1 = k / 8, (k + 1) / 8
    za = 7.5 - 0.02 - t0 * 0.75; zb = 7.5 - 0.02 - t1 * 0.75
    xa = 0.5 + 0.04 * math.sin(t0 * 7); xb = 0.5 + 0.04 * math.sin(t1 * 7)
    yd = lambda t: 0.6 * t * 0.9
    q = [V(xa, 2.35 - 0.5 - t0 * 0.6, za), V(xb, 2.35 - 0.5 - t1 * 0.6, zb), V(xb, 2.35 - t1 * 0.15, zb), V(xa, 2.35 - t0 * 0.15, za)]
    uv = [(rr[0] + (rr[2] - rr[0]) * t0, 1 - rr[3]), (rr[0] + (rr[2] - rr[0]) * t1, 1 - rr[3]), (rr[0] + (rr[2] - rr[0]) * t1, 1 - rr[1]), (rr[0] + (rr[2] - rr[0]) * t0, 1 - rr[1])]
    face('atlas', q, uvs=uv, n=V(1, 0, 0)); face('atlas', q[::-1], uvs=uv[::-1], n=V(-1, 0, 0))
# 墙上：值班表黑板（北墙 x = 7.9）、软木告示板（x = 10.4）+ 告示、日历、挂钟的位置（挂钟是 JS 道具）
box('desk', 7.05, 8.75, 1.05, 2.05, 0.0, 0.03, s=0.6)
poster('atlas', REG, oN, nN, 7.9, 1.55, 1.6, 0.9, 'chalk', off=0.031)
box('desk', 7.05, 8.75, 1.03, 1.06, 0.0, 0.07)
box('desk', 9.68, 11.12, 1.08, 2.0, 0.0, 0.03, s=0.6)
box('manila', 9.72, 11.08, 1.12, 1.96, 0.0, 0.032)
for i, key in enumerate(['memo0', 'memo1', 'memo2', 'memo3', 'memo4', 'memo5']):
    u = 9.95 + (i % 3) * 0.44 + random.uniform(-0.03, 0.03); y = 1.75 - (i // 3) * 0.4 + random.uniform(-0.02, 0.02)
    poster('atlas', REG, oN, nN, u, y, 0.24, 0.31, key, tilt=random.uniform(-0.06, 0.06), off=0.034)
poster('atlas', REG, oN, nN, 11.5, 1.55, 0.3, 0.46, 'calendar', off=0.012)
# 一排米色文件柜（西墙窗下之间、南墙西段）
cabinet(0.08, 5.82, 0.47, 0.62, 1.32, '+x')
cabinet(0.08, 6.45, 0.47, 0.62, 1.32, '+x')
# 废纸篓、垃圾桶
for (x, z) in ((10.9, 1.2), (4.95, 6.6), (2.0, 1.0)): lathe('steel', V(x, 0, z), [(0, 0), (0.12, 0), (0.15, 0.36), (0.14, 0.36), (0.11, 0.01), (0, 0.01)], seg=14)

# ===================================================================== 车库
G0, G1 = EWX[1], 22.0
face('gfloor', [V(G0, 0, 0), V(G1, 0, 0), V(G1, 0, 8), V(G0, 0, 8)], n=V(0, 1, 0), s=2.5)
for zz in (1.5, 6.1):    # 黄色停车线
    face('yellow', [V(16.0, 0.002, zz - 0.05), V(19.0, 0.002, zz - 0.05), V(19.0, 0.002, zz + 0.05), V(16.0, 0.002, zz + 0.05)], n=V(0, 1, 0))
oGn, nGn = V(G0, 0, 0), V(0, 0, 1)     # u = x − 12.2
oGe, nGe = V(G1, 0, 0), V(-1, 0, 0)    # u = z
oGs, nGs = V(G1, 0, 8), V(0, 0, -1)    # u = 22 − x
oGw, nGw = V(G0, 0, 8), V(1, 0, 0)     # u = 8 − z
def gwall(o, n, u0, u1, holes=()):
    plain_wall('block_lo', o, n, u0, u1, 0, 1.2, holes=holes, s=2.0)
    plain_wall('block', o, n, u0, u1, 1.2, GH, holes=holes, s=2.0)
    for (a, b, c, d) in K.rect_sub((u0, u1, 1.19, 1.23), holes):
        p0 = wall_pt(o, n, a, c, 0); p1 = wall_pt(o, n, b, d, 0.006)
        box('green', min(p0[0], p1[0]), max(p0[0], p1[0]), c, d, min(p0[2], p1[2]), max(p0[2], p1[2]))
gwall(oGn, nGn, 0, G1 - G0)
gwall(oGe, nGe, 0, 8)
gwall(oGs, nGs, 0, G1 - G0, holes=[(G1 - ROLL[1], G1 - ROLL[0], 0, ROLL[2])])
gwall(oGw, nGw, 0, 8, holes=[(8 - GDOOR[1], 8 - GDOOR[0], 0, GDOOR[2])])
# 卷帘门洞的钢槽 + 卷筒箱
for x in (ROLL[0] - 0.08, ROLL[1]): box('steel_dk', x, x + 0.08, 0, ROLL[2] + 0.1, 7.88, 8.0)
box('steel_dk', ROLL[0] - 0.15, ROLL[1] + 0.15, ROLL[2], ROLL[2] + 0.42, 7.55, 8.0)
reveal(oGs, nGs, G1 - ROLL[1], G1 - ROLL[0], 0, ROLL[2], 0.22, m='concrete', sill=False)
# 天花：钢桁架 + 压型钢板底
face('steel_dk', [V(G0, GH, 0), V(G1, GH, 0), V(G1, GH, 8), V(G0, GH, 8)], n=V(0, -1, 0), s=0.3)
for x in np.arange(G0 + 1.1, G1, 1.6):
    box('steel', x - 0.05, x + 0.05, GH - 0.3, GH - 0.28, 0, 8); box('steel', x - 0.05, x + 0.05, GH - 0.02, GH, 0, 8)
    for z in np.arange(0.0, 8, 0.6): cyl('steel', V(x, GH - 0.28, z), V(x, GH - 0.02, z + 0.3), 0.01, seg=5, caps=(False, False)); cyl('steel', V(x, GH - 0.02, z + 0.3), V(x, GH - 0.28, z + 0.6), 0.01, seg=5, caps=(False, False))
for z in np.arange(0.4, 8, 0.25): box('steel_dk', G0, G1, GH - 0.035, GH - 0.03, z, z + 0.08)
# 工作台（北墙西段 x ∈ [12.4, 14.2]）+ 洞洞板 + 工具剪影
box('desk', 12.4, 14.2, 0.86, 0.92, 0.0, 0.66, s=0.8)
box('steel_dk', 12.45, 14.15, 0.0, 0.86, 0.05, 0.62, s=0.8)
for k in range(3): box('steel', 12.5 + k * 0.56, 13.02 + k * 0.56, 0.5, 0.82, 0.62, 0.635)
box('desk', 12.4, 14.2, 1.1, 2.1, 0.0, 0.02, s=0.6)
for (x, y, w, h_, m) in [(12.6, 1.6, 0.04, 0.3, 'red'), (12.8, 1.7, 0.25, 0.05, 'steel'), (13.2, 1.45, 0.03, 0.35, 'yellow'), (13.5, 1.6, 0.18, 0.18, 'steel'), (13.9, 1.3, 0.05, 0.5, 'black'), (12.7, 1.25, 0.3, 0.08, 'green')]:
    box(m, x, x + w, y, y + h_, 0.02, 0.05)
# 储物柜（东墙北段，三个）+ 一张长凳
for k in range(3):
    z0 = 0.15 + k * 0.42
    box('olive', 21.55, 22.0, 0.0, 1.85, z0, z0 + 0.4, s=0.8)
    for j in range(4): box('black', 21.54, 21.55, 1.45 + j * 0.06, 1.47 + j * 0.06, z0 + 0.1, z0 + 0.3)
    box('chrome', 21.52, 21.55, 1.0, 1.12, z0 + 0.33, z0 + 0.36)
box('desk', 20.9, 21.25, 0.4, 0.45, 0.2, 1.4); 
for z in (0.3, 1.3): box('steel_dk', 20.95, 21.2, 0, 0.4, z - 0.03, z + 0.03)
# 雨衣 / 手电挂架后面的木挂板（JS 的挂架在 (21.7, 2.2)）
box('desk', 21.92, 22.0, 1.4, 1.85, 1.5, 2.9, s=0.6)
for z in (1.7, 1.95, 2.45, 2.7): cyl('brass', V(21.92, 1.7, z), V(21.82, 1.72, z), 0.008, seg=6)
# 油桶两个 + 一卷水管
for (x, z, m) in ((12.75, 7.35, 'red'), (13.4, 7.45, 'green')):
    cyl(m, V(x, 0, z), V(x, 0.88, z), 0.29, seg=20)
    for y in (0.29, 0.59): cyl(m, V(x, y - 0.015, z), V(x, y + 0.015, z), 0.3, seg=20, caps=(False, False))
cyl('black', V(21.97, 1.2, 6.9), V(21.85, 1.2, 6.9), 0.25, r1=0.25, seg=16)
# 告示：禁止停车、安全第一
poster('atlas', REG, oGn, nGn, 16.7 - G0, 2.2, 0.6, 0.2, 'nopark', off=0.01)
poster('atlas', REG, oGe, nGe, 4.0, 2.3, 0.64, 0.24, 'safety', off=0.01)

# ===================================================================== 南立面（外墙，红砖）z = 8.0..8.2，外表面 z = 8.2（车库那段到 8.25）
def brick_q(x0, x1, y0, y1, z):
    face('brick', [V(x0, y0, z), V(x1, y0, z), V(x1, y1, z), V(x0, y1, z)], n=V(0, 0, 1), s=1.0)
ext_holes = [(FDOOR[0], FDOOR[1], 0, FDOOR[2])] + [(a, b, WY0, WY1) for a, b in WIN_S] + [(ROLL[0], ROLL[1], 0, ROLL[2])]
for (a, b, c, d) in K.rect_sub((-0.2, 22.2, 0, 3.6), ext_holes): brick_q(a, b, c, d, 8.22)
for (a, b, c, d) in ext_holes:
    for s, x in ((1, a), (-1, b)): face('brick', [V(x, c, 8.0 if a != ROLL[0] else 8.0), V(x, d, 8.0), V(x, d, 8.22), V(x, c, 8.22)], n=V(s, 0, 0), s=1.0)
    box('concrete', a - 0.05, b + 0.05, d, d + 0.12, 8.0, 8.26)
    if c > 0: box('concrete', a - 0.05, b + 0.05, c - 0.06, c, 8.0, 8.3)
box('concrete', -0.3, 22.3, 3.6, 3.85, 7.9, 8.32)          # 女儿墙压顶
box('concrete', 4.8, 8.4, 2.35, 2.5, 8.22, 9.6)           # 正门雨棚
for x in (4.9, 8.3): cyl('steel', V(x, 0, 9.5), V(x, 2.35, 9.5), 0.04, seg=8)
box('concrete', 4.8, 8.4, -0.02, 0.0, 8.22, 9.6)

tris = K.export(K.OUT)
K.preview([('t1', (3.0, 2.6, 2.2), 2.5, (0.92, 0.97, 0.92)), ('t2', (7.6, 2.6, 3.8), 3.5, (0.92, 0.97, 0.92)), ('t3', (10.4, 2.6, 5.6), 3.0, (0.92, 0.97, 0.92)),
           ('t4', (8.0, 2.6, 1.6), 2.5, (0.92, 0.97, 0.92)), ('lamp', (3.6, 1.2, 2.45), 0.7, (1, 0.85, 0.63)), ('g1', (17.2, 2.55, 4.0), 3.0, (1, 0.94, 0.85)), ('g2', (14.2, 3.0, 2.0), 1.5, (0.92, 0.97, 0.92))],
          [('bull', [11.0, 1.7, 7.2], [3.5, 1.0, 2.0], 20), ('office', [4.3, 1.6, 3.2], [0.5, 1.2, 1.2], 22), ('open', [0.6, 1.6, 5.0], [0.1, 1.5, 3.9], 30),
           ('open2', [1.2, 1.55, 4.2], [3.0, 1.6, 3.2], 35), ('map', [9.0, 1.8, 5.2], [7.6, 0.9, 3.8], 26), ('garage', [13.6, 1.6, 6.6], [19.0, 1.2, 2.0], 22), ('front', [9.5, 1.5, 3.0], [5.0, 1.2, 7.5], 22)])
