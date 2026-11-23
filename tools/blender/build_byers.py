# build_byers.py — 拜尔斯家（m02）室内壳：客厅 / 厨房 / 威尔的房间 / 前门廊，Blender 建模 + 合成 PBR 贴图 → 一个 GLB
#   blender -b --factory-startup --python tools/blender/build_byers.py -- web/assets/act1/m02/byers.glb [--retex[=key,..]] [--preview <dir>]
# 参照第一季设定（拜尔斯家客厅 / 厨房的剧照）：客厅上半截米色碎玫瑰墙纸、下半截深色竖条木护墙板 + 腰线，深色木地板 + 旧地毯，
#   开放木格书架摆满杂物；厨房整面中棕色松木企口板、深色吊柜、米白地柜、砖砌烟囱墙、白纱窗帘、镀铬餐桌椅（黄色花布椅面）；
#   厨房和客厅之间的木柱上挂芥末黄转盘电话（长卷线）；威尔的房间：护墙板 + 墙纸、单人床格子毯、墙上贴满他自己的画。
# 坐标 = 游戏世界坐标（见 shellkit.py）。房子主体 x[0, 9] z[0, 6]，层高 2.45；威尔的房间 x[-3, 0] z[3, 6]；门廊 z > 6.2。
import os, sys, math, json, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import shellkit as K
from shellkit import V, face, box, bx, ybox, cyl, lathe, plain_wall, molding, wall_pt, wall_dir, casing, poster, decal_h, mat, tex_or_make, TEX
K.init(os.path.join(K.HERE, 'byers_src'), 'by_')
ART = K.ART
REG = json.load(open(os.path.join(ART, 'atlas.json')))
TEX['atlas'] = {'d': os.path.join(ART, 'atlas.jpg')}
rng = np.random.default_rng(1983)

# ===================================================================== 贴图
def make_wallpaper():     # 0.64 m 一张：米色底 + 细竖纹 + 半错位的小玫瑰花枝，泛黄、纸纹
    N = 1024; ppm = N / 0.64
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    base = np.array([0.84, 0.80, 0.69], np.float32)
    c = np.ones((N, N, 3), np.float32) * base
    c *= (1 + 0.025 * np.sin(xx / N * 2 * math.pi * 32))[:, :, None]            # 细竖纹
    hm = np.zeros((N, N), np.float32)
    r = np.random.default_rng(5)
    cell = N / 4
    def blob(cx, cy, rad, col, k=1.0, h=0.4):
        x0, x1 = int(cx - rad * 2), int(cx + rad * 2) + 1; y0, y1 = int(cy - rad * 2), int(cy + rad * 2) + 1
        xs = np.arange(x0, x1) % N; ys = np.arange(y0, y1) % N
        gx, gy = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
        a = np.clip(1.2 - np.hypot(gx - cx, gy - cy) / rad, 0, 1) ** 0.6 * k
        sub = c[np.ix_(ys, xs)]; sub[:] = sub * (1 - a[:, :, None]) + np.array(col)[None, None, :] * a[:, :, None]
        c[np.ix_(ys, xs)] = sub
        hs = hm[np.ix_(ys, xs)]; hm[np.ix_(ys, xs)] = np.maximum(hs, a * h)
    for j in range(4):
        for i in range(4):
            cx = (i + 0.5) * cell; cy = (j + 0.5) * cell + (cell / 2 if i % 2 else 0)
            for v in range(1):        # 每格一枝
                ox, oy = cx + r.uniform(-10, 10), cy + r.uniform(-10, 10)
                ang = r.uniform(0, 2 * math.pi)
                for k in range(3):    # 叶子
                    a = ang + k * 2.1; blob(ox + math.cos(a) * 24, oy + math.sin(a) * 24, 9, (0.50, 0.52, 0.40), 0.6)
                for k in range(5):    # 花瓣
                    a = ang + k * 1.26; blob(ox + math.cos(a) * 9, oy + math.sin(a) * 9, 10, (0.74, 0.47, 0.45), 0.8, 0.6)
                blob(ox, oy, 7, (0.60, 0.30, 0.30), 0.8, 0.7)
                for k in range(3):    # 小花苞
                    a = ang + 0.9 + k * 2.1; blob(ox + math.cos(a) * 40, oy + math.sin(a) * 40, 5, (0.72, 0.50, 0.46), 0.6)
    ag = K.noise((N, N), 60, 3); c *= (1 - 0.04 * ag)[:, :, None]
    c *= (1 - 0.04 * np.clip(K.noise((N, N), 140, 4), 0, 2))[:, :, None]
    fib = K.noise((N, N), 1.2, 6) * 0.03
    c *= (1 + fib)[:, :, None]
    n = K.normal_from_height(hm * 0.6 + fib * 2, 1.2)
    rr = np.clip(0.78 - hm * 0.2, 0.5, 0.9)
    return {'d': np.clip(c, 0, 1), 'n': K.enc_n(n), 'r': np.repeat(rr[:, :, None], 3, 2)}

def make_wainscot():     # 1.22 m × 2.44 m 一张：深色胡桃木竖条板（8–16 cm）
    r = np.random.default_rng(21); w = []
    while sum(w) < 1.22 - 0.16: w.append(r.uniform(0.08, 0.16))
    w.append(1.22 - sum(w))
    return K.boards('american_walnut_veneer', 512, 1024, 420, w, (0.24, 0.14, 0.075), 3, contrast=0.3)

def make_pine():         # 厨房整面中棕色松木企口板：等宽 15 cm
    return K.boards('sapele_veneer', 512, 1024, 420, [0.1525] * 8, (0.42, 0.26, 0.14), 9, groove_px=1.8, contrast=0.35)

def make_cab():          # 深色吊柜门的木纹
    return K.tint_src('walnut_veneer', (512, 512), (0.26, 0.15, 0.08), 1.2)()

def make_brick():        # 1 m 一张：深红棕砖（20 × 6.5 cm + 1 cm 灰缝），烟熏
    N = 1024; ppm = N / 1.0
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    bh, bw, mo = 0.075 * ppm, 0.21 * ppm, 0.011 * ppm
    row = np.floor(yy / bh); off = (row % 2) * bw / 2
    u = (xx + off) % bw; v = yy % bh
    m = np.minimum(np.minimum(u, bw - u), np.minimum(v, bh - v))
    mortar = np.clip(1 - (m - mo / 2) / 1.5, 0, 1)
    idx = (np.floor((xx + off) / bw) * 37 + row * 91) % 997
    r = np.random.default_rng(4); tone = r.uniform(0.7, 1.15, 1000)[idx.astype(int)]
    hue = r.uniform(-0.04, 0.04, 1000)[idx.astype(int)]
    det = K.lum(K.load_px(K.T('concrete_block_wall', 'Diffuse.jpg'), (N, N))); det = det / det.mean()
    brick = np.stack([0.36 + hue, 0.18 + hue * 0, 0.12 - hue * 0.5], -1) * tone[:, :, None] * (0.75 + 0.25 * det)[:, :, None]
    mc = np.array([0.42, 0.39, 0.34]) * (0.8 + 0.2 * det)[:, :, None]
    c = brick * (1 - mortar[:, :, None]) + mc * mortar[:, :, None]
    soot = np.clip(K.noise((N, N), 50, 8) * 0.5 + 0.3, 0, 1); c *= (1 - 0.35 * soot)[:, :, None]
    hm = (1 - mortar) * 0.8 + 0.1 * det
    return {'d': np.clip(c, 0, 1), 'n': K.enc_n(K.normal_from_height(hm, 3.0)), 'r': np.repeat(np.clip(0.85 + 0.1 * mortar, 0, 1)[:, :, None], 3, 2)}

def make_lino():         # 厨房的 70 年代仿砖纹卷材地板（1.2 m 一张）
    N = 1024; ppm = N / 1.2
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    bh, bw = 0.075 * ppm, 0.15 * ppm
    row = np.floor(yy / bh); off = (row % 2) * bw / 2
    u = (xx + off) % bw; v = yy % bh
    m = np.minimum(np.minimum(u, bw - u), np.minimum(v, bh - v))
    groutl = np.clip(1 - (m - 2) / 1.5, 0, 1)
    idx = (np.floor((xx + off) / bw) * 37 + row * 91) % 997
    r = np.random.default_rng(14); tone = r.uniform(0.9, 1.06, 1000)[idx.astype(int)]
    c = np.array([0.40, 0.29, 0.19])[None, None, :] * tone[:, :, None] * (1 + 0.08 * K.noise((N, N), 3, 2))[:, :, None]
    c = c * (1 - groutl[:, :, None] * 0.6) + np.array([0.48, 0.42, 0.32]) * groutl[:, :, None] * 0.6
    wear = np.clip(K.noise((N, N), 90, 3), 0, 2) * 0.08; c *= (1 + wear)[:, :, None]
    return {'d': np.clip(c, 0, 1), 'n': K.enc_n(K.normal_from_height(1 - groutl, 1.0)), 'r': np.repeat(np.clip(0.35 + 0.3 * groutl + wear, 0, 1)[:, :, None], 3, 2)}

def make_floral():       # 椅面的黄底花布（70 年代）
    N = 512
    c = np.ones((N, N, 3), np.float32) * np.array([0.72, 0.55, 0.16])
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    for (cx, cy) in [(128, 128), (384, 128), (256, 384), (0, 384), (512, 384), (128, 640 - 512), (384, 640 - 512)]:
        d = np.hypot(((xx - cx + 256) % 512) - 256, ((yy - cy + 256) % 512) - 256)
        ang = np.arctan2(yy - cy, xx - cx)
        pet = (d < 70 + 18 * np.cos(ang * 5)).astype(np.float32)
        c = c * (1 - pet[:, :, None]) + np.array([0.62, 0.30, 0.08]) * pet[:, :, None]
        ctr = (d < 22).astype(np.float32); c = c * (1 - ctr[:, :, None]) + np.array([0.30, 0.16, 0.06]) * ctr[:, :, None]
    c *= (1 + 0.06 * K.noise((N, N), 1, 2))[:, :, None]
    return {'d': np.clip(c, 0, 1)}

def make_plaid():        # 威尔的格子毯
    N = 512; yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    c = np.ones((N, N, 3), np.float32) * np.array([0.42, 0.10, 0.08])
    for (o, w, col, a) in [(0, 60, (0.10, 0.16, 0.30), 0.7), (150, 20, (0.80, 0.72, 0.52), 0.6), (260, 80, (0.12, 0.22, 0.14), 0.6), (420, 10, (0.85, 0.78, 0.6), 0.7)]:
        mx = (((xx - o) % N) < w).astype(np.float32) * a; my = (((yy - o) % N) < w).astype(np.float32) * a
        for mm in (mx, my): c = c * (1 - mm[:, :, None] * 0.5) + np.array(col) * mm[:, :, None] * 0.5
    c *= (1 + 0.08 * np.sin(xx * 1.6) * np.sin(yy * 1.6))[:, :, None]
    return {'d': np.clip(c, 0, 1)}

def make_rug():          # 客厅旧地毯：铁锈 / 橄榄色，有一圈边
    N = 1024
    d = K.load_px(K.T('dirty_carpet', 'Diffuse.jpg'), (N, N)); L = K.lum(d); L = L / L.mean()
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N
    e = np.minimum(np.minimum(xx, 1 - xx), np.minimum(yy, 1 - yy))
    band = ((e > 0.04) & (e < 0.08)).astype(np.float32) + ((e > 0.12) & (e < 0.13)).astype(np.float32)
    c = np.array([0.36, 0.20, 0.11]) * L[:, :, None]
    c = c * (1 - band[:, :, None]) + np.array([0.30, 0.28, 0.14]) * L[:, :, None] * band[:, :, None]
    ctr = np.exp(-((xx - 0.5) ** 2 + (yy - 0.5) ** 2) / 0.02); c *= (1 - 0.15 * ctr)[:, :, None]     # 中间踩旧了
    return {'d': np.clip(c, 0, 1), 'n': K.load_px(K.T('dirty_carpet', 'nor_gl.jpg'), (N, N))}

def make_clap():         # 外墙：米白漆的护墙板（20 cm 一条，1.2 m 一张）
    N = 512; ppm = N / 1.2
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    det = K.lum(K.load_px(K.T('synthetic_wood', 'Diffuse.jpg'), (N, N))); det = det / det.mean()
    t = (yy % (0.2 * ppm)) / (0.2 * ppm)
    shade = 0.72 + 0.28 * np.clip(t * 4, 0, 1)
    c = np.array([0.70, 0.68, 0.60]) * (shade * (0.9 + 0.1 * det))[:, :, None]
    c *= (1 - 0.15 * np.clip(K.noise((N, N), 30, 5), 0, 2))[:, :, None]
    return {'d': np.clip(c, 0, 1), 'n': K.enc_n(K.normal_from_height(t * 0.7, 2.0))}

tex_or_make('wallpaper', make_wallpaper)
tex_or_make('wainscot', make_wainscot)
tex_or_make('pine', make_pine)
tex_or_make('cab', make_cab)
tex_or_make('brick', make_brick)
tex_or_make('lino', make_lino)
tex_or_make('floral', make_floral)
tex_or_make('plaid', make_plaid)
tex_or_make('rug', make_rug)
tex_or_make('clap', make_clap)
tex_or_make('floor', K.tint_src('wood_floor_worn', (1024, 1024), (0.30, 0.19, 0.11), 1.15))
tex_or_make('ceil', K.tint_src('ceiling_interior', (1024, 1024), (0.80, 0.76, 0.66), 1.0, flat=0.4))
tex_or_make('deck', K.tint_src('wood_floor_worn', (1024, 1024), (0.34, 0.30, 0.25), 1.0))
tex_or_make('carpet', K.tint_src('dirty_carpet', (1024, 1024), (0.30, 0.25, 0.20), 1.0))

# ===================================================================== 材质
mat('wallpaper', tex='wallpaper', rough=0.8)
mat('wainscot', tex='wainscot')
mat('pine', tex='pine')
mat('trim', tex='cab', rough=0.5)
mat('cab', tex='cab', rough=0.45)
mat('brick', tex='brick')
mat('lino', tex='lino')
mat('floor', tex='floor')
mat('ceil', tex='ceil', rough=0.95)
mat('rug', tex='rug', rough=0.95)
mat('carpet', tex='carpet', rough=0.95)
mat('clap', tex='clap', rough=0.7)
mat('deck', tex='deck')
mat('floral', tex='floral', rough=0.6)
mat('plaid', tex='plaid', rough=0.95)
mat('atlas', tex='atlas', rough=0.8)
mat('paint_w', color=(0.74, 0.71, 0.62), rough=0.5)        # 米白漆的地柜 / 门框
mat('ext_w', color=(0.72, 0.70, 0.62), rough=0.6)          # 外面的白漆（门廊柱子、栏杆、窗套）：单独一个材质，不进室内烘焙
mat('ext_glass', color=(0.9, 0.86, 0.75), rough=0.3, emit=(1.0, 0.8, 0.55), emit_s=0.6)
mat('formica', color=(0.62, 0.52, 0.36), rough=0.35)
mat('chrome', color=(0.85, 0.86, 0.86), rough=0.15, metal=1.0)
mat('steel', color=(0.6, 0.6, 0.58), rough=0.35, metal=0.9)
mat('brass', color=(0.78, 0.60, 0.30), rough=0.3, metal=1.0)
mat('glass', color=(0.012, 0.016, 0.02), rough=0.05, metal=0.3)
mat('iglass', color=(0.5, 0.52, 0.5), rough=0.05, metal=0.0)       # 室内能透过去的玻璃（JS 里设成半透明）
mat('sheer', color=(0.80, 0.77, 0.66), rough=0.9)
mat('gold', color=(0.62, 0.48, 0.16), rough=0.3)           # 芥末黄冰箱
mat('vinyl_g', color=(0.13, 0.20, 0.12), rough=0.38)       # 绿色人造革躺椅
mat('vinyl_k', color=(0.05, 0.045, 0.04), rough=0.5)
mat('ceramic', color=(0.82, 0.80, 0.74), rough=0.2)
mat('linen', color=(0.72, 0.68, 0.58), rough=0.9)
mat('blue', color=(0.12, 0.18, 0.32), rough=0.8)
mat('red', color=(0.45, 0.10, 0.08), rough=0.6)
mat('green', color=(0.18, 0.30, 0.16), rough=0.7)
mat('amber', color=(0.55, 0.30, 0.08), rough=0.25)
mat('doorpaint', color=(0.30, 0.19, 0.11), rough=0.5)
mat('black', color=(0.03, 0.03, 0.03), rough=0.6)
mat('paper', color=(0.84, 0.80, 0.70), rough=0.9)

# ===================================================================== 尺寸
H = 2.45
WSC = 1.0                         # 护墙板高（腰线顶）
PX, PT = 5.2, 0.06                # 厨房 / 客厅分隔墙中线 x、半厚
OPEN = (1.15, 4.75)               # 分隔墙的大开口 z 范围（4.75 以南是挂电话的那截墙）
HDR = 2.08                        # 开口上的过梁底
DOOR = (4.0, 4.95, 2.04)          # 前门（南墙）x0, x1, 高
WILL = (-3.0, 3.0)                # 威尔房间 x0、z0（x 到 −0.12，z 到 6）
WT = 0.12                         # 内墙厚
WDOOR = (4.35, 5.2, 2.03)         # 客厅西墙通威尔房间的门 z0, z1, 高
BDOOR = (3.55, 4.4, 2.04)         # 厨房东墙后门 z0, z1, 高
WINS_S = [(1.55, 3.05), (6.45, 7.75)]       # 南墙窗 x 范围
WIN_N = (6.55, 7.65)              # 厨房水槽窗（北墙）
WIN_W = (2.2, 3.4)                # 客厅西墙窗 z 范围
WIN_WILL = (4.0, 5.0)             # 威尔房间西墙窗
WY0, WY1 = 0.95, 2.02
KWY0 = 1.12                       # 厨房窗台

oN, nN = V(0, 0, 0), V(0, 0, 1)                  # 北墙内面（u = x）
oS, nS = V(9, 0, 6), V(0, 0, -1)                 # 南墙内面（u = 9 − x）
oE, nE = V(9, 0, 0), V(-1, 0, 0)                 # 东墙内面（u = z）
oW, nW = V(0, 0, 6), V(1, 0, 0)                  # 客厅西墙内面（u = 6 − z）
uS = lambda x: 9 - x
uW = lambda z: 6 - z

# 墙板 UV：1.22 m 一张、2.44 m 高；墙纸：0.64 m 一张
def uv_ws(u, v): return (u / 1.22, v / 2.44)
def uv_wp(u, v): return (u / 0.64, v / 0.64)

def lr_wall(o, n, u0, u1, holes=(), v_top=H):
    """客厅式墙面：下护墙板 + 腰线 + 上墙纸 + 踢脚 + 顶角线。holes = [(u0, u1, v0, v1)]"""
    plain_wall('wainscot', o, n, u0, u1, 0, WSC, holes=holes, off=0.012, uvf=uv_ws)
    plain_wall('wallpaper', o, n, u0, u1, WSC, v_top, holes=holes, uvf=uv_wp)
    segs = [(u0, u1)]
    for h in holes:
        if h[2] < WSC + 0.05:
            segs = sum([[(a, min(b, h[0])), (max(a, h[1]), b)] for a, b in segs], [])
    for a, b in segs:
        if b - a < 0.01: continue
        molding('trim', o, n, a, b, WSC - 0.02, K.CHAIR_PROF, off=0.012)
    for a, b in [(a, b) for a, b in segs if b - a > 0.01]:
        floor_segs = [(a, b)]
        for h in holes:
            if h[2] < 0.05: floor_segs = sum([[(p, min(q, h[0])), (max(p, h[1]), q)] for p, q in floor_segs], [])
        for p, q in floor_segs:
            if q - p > 0.01: molding('trim', o, n, p, q, 0, K.BASE_PROF, off=0.012)
    molding('trim', o, n, u0, u1, v_top - 0.05, K.CROWN_PROF[::-1] if False else [(0.0, 0.0), (0.03, 0.02), (0.03, 0.05), (0.0, 0.05)], off=0.0)

def k_wall(o, n, u0, u1, holes=(), v_top=H):
    plain_wall('pine', o, n, u0, u1, 0, v_top, holes=holes, off=0.0, uvf=uv_ws)
    segs = [(u0, u1)]
    for h in holes:
        if h[2] < 0.05: segs = sum([[(a, min(b, h[0])), (max(a, h[1]), b)] for a, b in segs], [])
    for a, b in segs:
        if b - a > 0.01: molding('trim', o, n, a, b, 0, K.BASE_PROF, off=0.0)
    molding('trim', o, n, u0, u1, v_top - 0.05, [(0.0, 0.0), (0.03, 0.02), (0.03, 0.05), (0.0, 0.05)])

def reveal(o, n, u0, u1, v0, v1, depth, m='trim', sill=True):
    """洞口的侧板（墙厚里）：沿 −n 方向深 depth。"""
    dv = wall_dir(n)
    for u, sg in ((u0, 1), (u1, -1)):
        face(m, [wall_pt(o, n, u, v0), wall_pt(o, n, u, v1), wall_pt(o, n, u, v1, -depth), wall_pt(o, n, u, v0, -depth)], n=dv * sg, s=0.6)
    face(m, [wall_pt(o, n, u0, v1), wall_pt(o, n, u1, v1), wall_pt(o, n, u1, v1, -depth), wall_pt(o, n, u0, v1, -depth)], n=V(0, -1, 0), s=0.6)
    if sill and v0 > 0.05:
        c0 = wall_pt(o, n, u0 - 0.04, v0 - 0.025, -depth); c1 = wall_pt(o, n, u1 + 0.04, v0, 0.035)
        box(m, min(c0[0], c1[0]), max(c0[0], c1[0]), v0 - 0.025, v0, min(c0[2], c1[2]), max(c0[2], c1[2]), s=0.6)

def window(o, n, u0, u1, v0, v1, depth=0.16, curtains='sheer', kind='lr'):
    reveal(o, n, u0, u1, v0, v1, depth)
    casing(o=o, n=n, u0=u0, u1=u1, v1=v1, m='paint_w' if kind == 'k' else 'trim', w=0.065, d=0.016) if False else casing('paint_w' if kind == 'k' else 'trim', o, n, u0, u1, v1, w=0.065, d=0.016, off=0.012)
    dv = wall_dir(n)
    # 双悬窗：两扇木框 + 玻璃（外面是夜）
    g = -depth + 0.05
    face('glass', [wall_pt(o, n, u0, v0, g), wall_pt(o, n, u1, v0, g), wall_pt(o, n, u1, v1, g), wall_pt(o, n, u0, v1, g)], n=n)
    vm = (v0 + v1) / 2
    for (a, b, c, d) in [(u0, u1, v0, v0 + 0.05), (u0, u1, v1 - 0.04, v1), (u0, u0 + 0.045, v0, v1), (u1 - 0.045, u1, v0, v1), (u0, u1, vm - 0.02, vm + 0.02)]:
        p0 = wall_pt(o, n, a, c, g - 0.005); p1 = wall_pt(o, n, b, d, g + 0.035)
        box('paint_w', min(p0[0], p1[0]), max(p0[0], p1[0]), c, d, min(p0[2], p1[2]), max(p0[2], p1[2]), s=0.5)
    for k in (1,):                         # 上扇的竖棂
        um = (u0 + u1) / 2; p0 = wall_pt(o, n, um - 0.012, vm, g); p1 = wall_pt(o, n, um + 0.012, v1, g + 0.03)
        box('paint_w', min(p0[0], p1[0]), max(p0[0], p1[0]), vm, v1, min(p0[2], p1[2]), max(p0[2], p1[2]), s=0.5)
    if not curtains: return
    # 白纱帘：两片褶皱（正弦截面）挂在窗框外侧的杆上，往两边拢
    rod_v = v1 + 0.12
    p0 = wall_pt(o, n, u0 - 0.16, rod_v, 0.07); p1 = wall_pt(o, n, u1 + 0.16, rod_v, 0.07)
    cyl('brass', p0, p1, 0.009, seg=8)
    W = (u1 - u0) * 0.36
    for side in (0, 1):
        ua = u0 - 0.12 if side == 0 else u1 + 0.12 - W
        nf = 10; pts_top = []; 
        for i in range(nf * 2 + 1):
            t = i / (nf * 2); u = ua + W * t; off = 0.05 + 0.018 * math.sin(t * nf * 2 * math.pi)
            pts_top.append((u, off))
        vb = v0 - 0.08 if kind == 'lr' else v0 - 0.02
        for i in range(len(pts_top) - 1):
            (u_a, f_a), (u_b, f_b) = pts_top[i], pts_top[i + 1]
            q = [wall_pt(o, n, u_a, vb, f_a + 0.01), wall_pt(o, n, u_b, vb, f_b + 0.01), wall_pt(o, n, u_b, rod_v, f_b), wall_pt(o, n, u_a, rod_v, f_a)]
            face(curtains, q, n=n, s=0.4)
            face(curtains, q, n=-n, s=0.4)

# ===================================================================== 地面 / 天花
def floor_rect(m, x0, x1, z0, z1, y=0.0, s=1.0, ou=0.0):
    face(m, [V(x0, y, z0), V(x1, y, z0), V(x1, y, z1), V(x0, y, z1)], n=V(0, 1, 0), s=s, ou=ou)
def ceil_rect(x0, x1, z0, z1, m='ceil', y=H):
    face(m, [V(x0, y, z0), V(x1, y, z0), V(x1, y, z1), V(x0, y, z1)], n=V(0, -1, 0), s=1.2)
floor_rect('floor', 0, PX, 0, 6, s=1.6)
floor_rect('lino', PX, 9, 0, 6, s=1.2)
floor_rect('carpet', WILL[0], -WT, WILL[1], 6, s=1.4)
floor_rect('floor', -WT, 0, WDOOR[0], WDOOR[1], s=1.6)              # 威尔房门槛
box('trim', PX - 0.03, PX + 0.03, 0, 0.008, OPEN[0], OPEN[1], skip=('-y',))   # 地板换卷材处的压条
# 地毯（客厅中间，略翘的边）
rx0, rx1, rz0, rz1 = 1.0, 3.85, 1.3, 4.55
face('rug', [V(rx0, 0.007, rz0), V(rx1, 0.007, rz0), V(rx1, 0.007, rz1), V(rx0, 0.007, rz1)], uvs=[(0, 0), (1, 0), (1, 1), (0, 1)], n=V(0, 1, 0))
for (a, b, c, d) in [(rx0, rx1, rz0 - 0.004, rz0), (rx0, rx1, rz1, rz1 + 0.004)]: box('rug', a, b, 0, 0.007, c, d, skip=('-y', '+y'))
ceil_rect(0, 9, 0, 6); ceil_rect(WILL[0], -WT, WILL[1], 6); ceil_rect(-WT, 0, WDOOR[0], WDOOR[1])

# ===================================================================== 客厅墙
# 北墙 x ∈ [0, PX − PT]
lr_wall(oN, nN, 0, PX - PT)
# 西墙（u = 6 − z）：窗 + 通威尔房间的门
w_holes = [(uW(WIN_W[1]), uW(WIN_W[0]), WY0, WY1), (uW(WDOOR[1]), uW(WDOOR[0]), 0, WDOOR[2])]
lr_wall(oW, nW, 0, 6, holes=w_holes)
window(oW, nW, uW(WIN_W[1]), uW(WIN_W[0]), WY0, WY1, depth=0.18)
reveal(oW, nW, uW(WDOOR[1]), uW(WDOOR[0]), 0, WDOOR[2], WT)
casing('trim', oW, nW, uW(WDOOR[1]), uW(WDOOR[0]), WDOOR[2], off=0.012)
# 南墙（客厅段 u = 9 − x，x ∈ [0, PX − PT]）：前门 + 窗
s_holes = [(uS(DOOR[1]), uS(DOOR[0]), 0, DOOR[2]), (uS(WINS_S[0][1]), uS(WINS_S[0][0]), WY0, WY1)]
lr_wall(oS, nS, uS(PX - PT), 9, holes=s_holes)
window(oS, nS, uS(WINS_S[0][1]), uS(WINS_S[0][0]), WY0, WY1, depth=0.2)
reveal(oS, nS, uS(DOOR[1]), uS(DOOR[0]), 0, DOOR[2], 0.22, sill=False)
casing('trim', oS, nS, uS(DOOR[1]), uS(DOOR[0]), DOOR[2], off=0.012)
box('brass', DOOR[0], DOOR[1], 0, 0.015, 6.0, 6.2, skip=('-y',))                       # 门槛

# 分隔墙（x = PX ± PT）：北段 z ∈ [0, OPEN0]、南段 z ∈ [OPEN1, 6]；西面客厅式，东面松木板；开口上过梁
xa, xb = PX - PT, PX + PT
oPw, nPw = V(xa, 0, 6), V(-1, 0, 0)          # 西面（朝客厅）：u = z
oPw = V(xa, 0, 0); 
def pw_u(z): return z                         # wall_dir(−x) = (0,0,1)
oPe, nPe = V(xb, 0, 6), V(1, 0, 0)           # 东面（朝厨房）：wall_dir(+x) = (0,0,−1)，u = 6 − z
for (z0, z1) in ((0, OPEN[0]), (OPEN[1], 6)):
    lr_wall(oPw, nPw, z0, z1)
    k_wall(oPe, nPe, 6 - z1, 6 - z0)
# 过梁：两面墙纸 / 松木 + 底面
lr_holes = []
plain_wall('wallpaper', oPw, nPw, OPEN[0], OPEN[1], HDR, H, uvf=uv_wp)
plain_wall('pine', oPe, nPe, 6 - OPEN[1], 6 - OPEN[0], HDR, H, uvf=uv_ws)
face('trim', [V(xa, HDR, OPEN[0]), V(xb, HDR, OPEN[0]), V(xb, HDR, OPEN[1]), V(xa, HDR, OPEN[1])], n=V(0, -1, 0), s=0.6)
# 开口两侧的方木柱（贴面 9 cm，电话挂在南边这根上）
for z in (OPEN[0], OPEN[1]):
    sg = 1 if z == OPEN[0] else -1
    box('trim', xa - 0.02, xb + 0.02, 0, HDR, min(z, z + sg * 0.09), max(z, z + sg * 0.09), s=0.5)
box('trim', xa - 0.02, xb + 0.02, HDR - 0.09, HDR, OPEN[0], OPEN[1], skip=('+y',), s=0.5)
for z in (OPEN[0], OPEN[1]):
    box('trim', xa - 0.03, xb + 0.03, 0, 0.09, z - 0.05 if z == OPEN[0] else z, z if z == OPEN[0] else z + 0.05, s=0.5)

# ===================================================================== 厨房墙（松木板）
# 北墙 x ∈ [PX + PT, 9]：水槽窗
k_wall(oN, nN, xb, 9, holes=[(WIN_N[0], WIN_N[1], KWY0, WY1)])
window(oN, nN, WIN_N[0], WIN_N[1], KWY0, WY1, depth=0.18, kind='k')
# 东墙 u = z：后门 + 砖烟囱（z ∈ [4.75, 5.95]，凸出 0.5）
CH = (4.75, 5.95, 8.5)
k_wall(oE, nE, 0, CH[0], holes=[(BDOOR[0], BDOOR[1], 0, BDOOR[2])])
k_wall(oE, nE, CH[1], 6)
reveal(oE, nE, BDOOR[0], BDOOR[1], 0, BDOOR[2], 0.2, sill=False)
casing('paint_w', oE, nE, BDOOR[0], BDOOR[1], BDOOR[2])
# 后门（关着，上半九格玻璃，米白漆）
for (a, b, c, d) in [(BDOOR[0], BDOOR[1], 0.0, 0.12), (BDOOR[0], BDOOR[1], 0.95, 1.05), (BDOOR[0], BDOOR[1], BDOOR[2] - 0.1, BDOOR[2]), (BDOOR[0], BDOOR[0] + 0.1, 0, BDOOR[2]), (BDOOR[1] - 0.1, BDOOR[1], 0, BDOOR[2])]:
    box('paint_w', 9.05, 9.09, c, d, a, b, s=0.5)
box('paint_w', 9.06, 9.08, 0.12, 0.95, BDOOR[0] + 0.1, BDOOR[1] - 0.1, s=0.5)
box('glass', 9.065, 9.075, 1.05, BDOOR[2] - 0.1, BDOOR[0] + 0.1, BDOOR[1] - 0.1)
for k in (1, 2):
    zz = BDOOR[0] + 0.1 + (BDOOR[1] - BDOOR[0] - 0.2) * k / 3; yy = 1.05 + (BDOOR[2] - 1.15) * k / 3
    box('paint_w', 9.055, 9.085, 1.05, BDOOR[2] - 0.1, zz - 0.01, zz + 0.01); box('paint_w', 9.055, 9.085, yy - 0.01, yy + 0.01, BDOOR[0] + 0.1, BDOOR[1] - 0.1)
cyl('brass', V(9.05, 1.0, BDOOR[0] + 0.12), V(8.99, 1.0, BDOOR[0] + 0.12), 0.028, seg=14)
# 砖烟囱：三面砖 + 顶到天花，木搁板（壁炉台）
cx0 = CH[2]
face('brick', [V(cx0, 0, CH[0]), V(cx0, 0, CH[1]), V(cx0, H, CH[1]), V(cx0, H, CH[0])], n=V(-1, 0, 0), s=1.0)
for z, sg in ((CH[0], -1), (CH[1], 1)):
    face('brick', [V(cx0, 0, z), V(9, 0, z), V(9, H, z), V(cx0, H, z)], n=V(0, 0, sg), s=1.0)
box('cab', cx0 - 0.1, 9, 1.28, 1.33, CH[0] - 0.05, CH[1] + 0.05, s=0.6)
box('cab', cx0 - 0.1, cx0 + 0.05, 1.18, 1.28, CH[0] + 0.05, CH[1] - 0.05, s=0.6)
# 烟囱上的铸铁炉门（老的柴炉接口）+ 盖
box('black', cx0 - 0.01, cx0, 0.25, 0.7, 5.1, 5.6)
cyl('black', V(cx0, 1.65, 5.35), V(cx0 - 0.03, 1.65, 5.35), 0.09, seg=16)
# 南墙厨房段（u = 9 − x，x ∈ [PX + PT, 9]）：窗（门廊上能看见里面）
k_wall(oS, nS, 0, uS(xb), holes=[(uS(WINS_S[1][1]), uS(WINS_S[1][0]), KWY0 - 0.1, WY1)])
window(oS, nS, uS(WINS_S[1][1]), uS(WINS_S[1][0]), KWY0 - 0.1, WY1, depth=0.2, kind='k')

# ===================================================================== 厨房家具
# 地柜（北墙 x ∈ [5.3, 8.1] 深 0.6，米白漆门板）+ 台面 + 水槽；冰箱在 x ∈ [8.1, 8.9]
cz0, cz1 = 0.0, 0.6
box('paint_w', 5.3, 8.1, 0.1, 0.88, cz0, cz1 - 0.02, skip=('-z',), s=0.6)
box('black', 5.32, 8.08, 0.0, 0.1, cz0, cz1 - 0.07, skip=('-z',))                           # 踢脚
box('formica', 5.28, 8.12, 0.88, 0.92, cz0, cz1 + 0.03, s=0.8)
box('steel', 5.28, 8.12, 0.92, 1.02, 0.0, 0.015)                                              # 后挡
nd = 5
for k in range(nd):
    a = 5.32 + k * (2.76 / nd); b = a + 2.76 / nd - 0.02
    box('paint_w', a, b, 0.14, 0.62, cz1 - 0.02, cz1 + 0.0, s=0.5)                           # 门
    box('paint_w', a, b, 0.66, 0.84, cz1 - 0.02, cz1 + 0.0, s=0.5)                           # 抽屉
    cyl('chrome', V((a + b) / 2 - 0.05, 0.75, cz1 + 0.012), V((a + b) / 2 + 0.05, 0.75, cz1 + 0.012), 0.007, seg=6)
    cyl('chrome', V(b - 0.06, 0.5, cz1 + 0.012), V(b - 0.06, 0.6, cz1 + 0.012), 0.007, seg=6)
# 水槽（窗下）
box('steel', 6.75, 7.45, 0.75, 0.921, 0.12, 0.5, skip=('+y',))
box('steel', 6.77, 7.43, 0.749, 0.751, 0.14, 0.48)
cyl('chrome', V(7.1, 0.92, 0.07), V(7.1, 1.15, 0.07), 0.012, seg=10); cyl('chrome', V(7.1, 1.15, 0.07), V(7.1, 1.13, 0.24), 0.011, seg=10)
for dx in (-0.1, 0.1): cyl('chrome', V(7.1 + dx, 0.92, 0.07), V(7.1 + dx, 0.97, 0.07), 0.016, seg=10)
# 吊柜（窗两边，深色木）
for (a, b) in ((5.3, 6.45), (7.75, 8.1)):
    box('cab', a, b, 1.45, 2.2, 0.0, 0.33, s=0.6)
    w = (b - a); n2 = 2 if w > 0.6 else 1
    for k in range(n2):
        x0 = a + k * w / n2 + 0.01; x1 = a + (k + 1) * w / n2 - 0.01
        box('cab', x0, x1, 1.48, 2.17, 0.33, 0.35, s=0.6)
        box('cab', x0 + 0.04, x1 - 0.04, 1.54, 2.11, 0.35, 0.358, s=0.6)
        cyl('brass', V(x1 - 0.05 if k == 0 else x0 + 0.05, 1.56, 0.36), V(x1 - 0.05 if k == 0 else x0 + 0.05, 1.56, 0.38), 0.012, seg=8)
box('cab', 5.3, 8.1, 2.2, H, 0.0, 0.35, s=0.6)       # 吊柜上方的封板
# 冰箱（芥末黄、圆角、镀铬把手）x ∈ [8.1, 8.9] z ∈ [0.02, 0.72]（原来 JS 的冰箱在 z ≈ 1.4，现在靠墙角）
FX0, FX1, FZ0, FZ1 = 8.12, 8.9, 0.04, 0.74
box('gold', FX0, FX1, 0.04, 1.72, FZ0, FZ1, s=0.8)
box('black', FX0 + 0.02, FX1 - 0.02, 0.0, 0.04, FZ0 + 0.02, FZ1 - 0.08)
box('gold', FX0 + 0.01, FX1 - 0.01, 1.12, 1.70, FZ1, FZ1 + 0.03, s=0.8)
box('gold', FX0 + 0.01, FX1 - 0.01, 0.06, 1.10, FZ1, FZ1 + 0.03, s=0.8)
for (y0, y1) in ((1.2, 1.45), (0.75, 1.0)): cyl('chrome', V(FX0 + 0.06, y0, FZ1 + 0.05), V(FX0 + 0.06, y1, FZ1 + 0.05), 0.012, seg=8)
for y in (1.3, 0.85): box('chrome', FX0 + 0.05, FX0 + 0.07, y, y + 0.02, FZ1 + 0.03, FZ1 + 0.05)
# 冰箱门上的东西：几张纸 + 画
decal_h  # (占位：竖贴用 poster)
oF, nF = V(FX0, 0, FZ1 + 0.03), V(0, 0, 1)
poster('atlas', REG, oF, nF, 0.22, 1.42, 0.2, 0.25, 'draw_bike', tilt=0.05, off=0.001)
poster('atlas', REG, oF, nF, 0.55, 1.5, 0.14, 0.1, 'note1', tilt=-0.08, off=0.001)
poster('atlas', REG, oF, nF, 0.5, 0.95, 0.18, 0.23, 'draw_forest', tilt=-0.03, off=0.001)
# 餐桌（镀铬腿 + 米黄胡桃边的塑胶台面）中心 (7.0, 3.9)，1.3 × 0.85，台面顶 0.76
TX, TZ = 7.0, 3.9
box('formica', TX - 0.65, TX + 0.65, 0.73, 0.76, TZ - 0.425, TZ + 0.425, s=0.9)
box('chrome', TX - 0.655, TX + 0.655, 0.715, 0.735, TZ - 0.43, TZ + 0.43, skip=('+y',))
for sx in (-1, 1):
    cyl('chrome', V(TX + sx * 0.45, 0.0, TZ), V(TX + sx * 0.45, 0.715, TZ), 0.022, seg=12)
    cyl('chrome', V(TX + sx * 0.45, 0.012, TZ - 0.32), V(TX + sx * 0.45, 0.012, TZ + 0.32), 0.016, seg=10)
# 椅子：镀铬管 + 黄底花布椅面 / 靠背
def chair(cx, cz, yaw, pushed=0.0):
    ca, sa = math.cos(yaw), math.sin(yaw)
    def P(x, y, z): return V(cx + x * ca + z * sa, y, cz - x * sa + z * ca)
    ybox('floral', cx, cz, yaw, 0.42, 0.42, 0.44, 0.5, s=0.35)
    c = P(0, 0.78, -0.2); obox_ = K.obox
    obox_('floral', c, [V(ca, 0, -sa), V(0, 1, 0), V(sa, 0, ca)], [0.2, 0.13, 0.03], s=0.35)
    for sx in (-0.19, 0.19):
        cyl('chrome', P(sx, 0.0, 0.18), P(sx, 0.44, 0.18), 0.011, seg=8)
        cyl('chrome', P(sx, 0.0, -0.18), P(sx, 0.92, -0.21), 0.011, seg=8)
    cyl('chrome', P(-0.19, 0.0, 0.18), P(-0.19, 0.0, -0.18), 0.01, seg=6); cyl('chrome', P(0.19, 0.0, 0.18), P(0.19, 0.0, -0.18), 0.01, seg=6)
chair(6.22, 3.9, math.pi / 2); chair(7.78, 3.9, -math.pi / 2); chair(7.35, 4.68, math.pi + 0.25)
# 墙上：电话左边贴的号码表、日历（分隔墙东面）
poster('atlas', REG, oPe, nPe, 6 - 5.5, 1.55, 0.28, 0.43, 'calendar', tilt=0.01, off=0.002)
# 冰箱边的扫帚 / 炉子边的毛巾（几个圆柱）
cyl('cab', V(8.98, 0.02, 2.0), V(8.93, 1.35, 2.05), 0.012, seg=6)
box('amber', 8.88, 8.99, 0.02, 0.26, 1.94, 2.12)

# ===================================================================== 客厅家具
# 两个开放木格书架（北墙西段 + 北墙东段），塞满书、罐子、相框（参照剧照里的杂物架）
def shelf_unit(x0, x1, z0, depth, h, seed):
    r = random.Random(seed)
    box('cab', x0, x1, 0, 0.05, z0, z0 + depth, s=0.6)
    for x in (x0, x1 - 0.025): box('cab', x, x + 0.025, 0, h, z0, z0 + depth, s=0.6)
    box('cab', x0, x1, 0, h, z0, z0 + 0.012, s=0.6)
    levels = [0.05, 0.42, 0.80, 1.18, 1.56, h - 0.03]
    for y in levels[1:]: box('cab', x0 + 0.025, x1 - 0.025, y, y + 0.025, z0, z0 + depth, s=0.6)
    for i, y in enumerate(levels[:-1]):
        y = y + (0.025 if i else 0.05); x = x0 + 0.04; top = levels[i + 1] - y
        while x < x1 - 0.08:
            k = r.random()
            if k < 0.55:      # 一摞书（侧面贴书脊图）
                w = r.uniform(0.15, 0.35); hh = min(top - 0.02, r.uniform(0.17, 0.26))
                key = 'spines%d' % r.randint(0, 2); rr = REG[key]; uu = r.uniform(0, 0.6)
                face('atlas', [V(x, y, z0 + depth - 0.03), V(x + w, y, z0 + depth - 0.03), V(x + w, y + hh, z0 + depth - 0.03), V(x, y + hh, z0 + depth - 0.03)],
                     uvs=[(rr[0] + (rr[2] - rr[0]) * uu, 1 - rr[3]), (rr[0] + (rr[2] - rr[0]) * (uu + 0.35), 1 - rr[3]), (rr[0] + (rr[2] - rr[0]) * (uu + 0.35), 1 - rr[1]), (rr[0] + (rr[2] - rr[0]) * uu, 1 - rr[1])], n=V(0, 0, 1))
                box('paper', x, x + w, y, y + hh - 0.01, z0 + 0.06, z0 + depth - 0.031, skip=('+z',))
                x += w + 0.02
            elif k < 0.7:     # 罐子 / 花瓶
                rad = r.uniform(0.04, 0.07); hh = min(top - 0.03, r.uniform(0.12, 0.25))
                m = r.choice(['ceramic', 'amber', 'green', 'red', 'blue'])
                lathe(m, V(x + rad, y, z0 + depth * 0.55), [(0.0, 0.0), (rad * 0.8, 0.0), (rad, hh * 0.35), (rad * 0.6, hh * 0.85), (rad * 0.45, hh), (0.0, hh)], seg=12)
                x += rad * 2 + 0.04
            elif k < 0.82:    # 相框（立着、稍斜）
                w = r.uniform(0.12, 0.2); hh = w * 1.25; key = 'photo%d' % r.randint(1, 4); rr = REG[key]
                zf = z0 + depth * 0.5
                face('atlas', [V(x, y, zf + 0.03), V(x + w, y, zf + 0.03), V(x + w, y + hh, zf - 0.01), V(x, y + hh, zf - 0.01)],
                     uvs=[(rr[0], 1 - rr[3]), (rr[2], 1 - rr[3]), (rr[2], 1 - rr[1]), (rr[0], 1 - rr[1])], n=V(0, 0.2, 1))
                x += w + 0.04
            else:             # 一摞杂志 / 盒子
                w = r.uniform(0.2, 0.3); hh = r.uniform(0.04, 0.12)
                box(r.choice(['paper', 'red', 'blue', 'cab']), x, x + w, y, y + hh, z0 + 0.05, z0 + depth - 0.04)
                x += w + 0.03
shelf_unit(0.12, 1.12, 0.01, 0.32, 1.95, 3)
shelf_unit(3.78, 4.98, 0.01, 0.32, 1.95, 4)
# 茶几（沙发前）+ 烟灰缸、杂志、杯子
box('cab', 1.85, 2.95, 0.38, 0.42, 1.48, 2.02, s=0.6)
for (x, z) in ((1.9, 1.53), (2.9, 1.53), (1.9, 1.97), (2.9, 1.97)): box('cab', x - 0.025, x + 0.025, 0, 0.38, z - 0.025, z + 0.025)
box('cab', 1.9, 2.9, 0.1, 0.12, 1.53, 1.97)
lathe('amber', V(2.55, 0.42, 1.72), [(0, 0), (0.07, 0), (0.08, 0.025), (0.06, 0.028), (0.05, 0.01), (0, 0.01)], seg=14)
box('paper', 2.0, 2.28, 0.42, 0.43, 1.6, 1.82); box('red', 2.03, 2.3, 0.43, 0.437, 1.62, 1.84)
lathe('ceramic', V(2.75, 0.42, 1.88), [(0, 0), (0.035, 0), (0.04, 0.09), (0.036, 0.09), (0.03, 0.01), (0, 0.01)], seg=12)
# 绿色人造革躺椅（西墙窗前，斜对电视）
def recliner(cx, cz, yaw):
    ca, sa = math.cos(yaw), math.sin(yaw)
    ax = [V(ca, 0, -sa), V(0, 1, 0), V(sa, 0, ca)]
    def P(x, y, z): return V(cx + x * ca + z * sa, y, cz - x * sa + z * ca)
    ob = K.obox
    ob('vinyl_k', P(0, 0.06, 0), ax, [0.38, 0.06, 0.38])                    # 底座
    ob('vinyl_g', P(0, 0.3, 0.05), ax, [0.30, 0.17, 0.36])                 # 座
    ob('vinyl_g', P(0, 0.5, 0.06), ax, [0.27, 0.05, 0.32])                 # 坐垫
    for sx in (-1, 1): ob('vinyl_g', P(sx * 0.35, 0.36, 0.02), ax, [0.07, 0.26, 0.40])     # 扶手
    for sx in (-1, 1): cyl('vinyl_g', P(sx * 0.35, 0.62, -0.38), P(sx * 0.35, 0.62, 0.42), 0.075, seg=12)
    for k in range(3):                                                    # 靠背三条鼓包（缝线分格）
        ob('vinyl_g', P(0, 0.62 + k * 0.2, -0.34 - k * 0.025), ax, [0.27, 0.105, 0.09])
    ob('vinyl_g', P(0, 0.78, -0.42), ax, [0.30, 0.34, 0.05])
    ob('vinyl_g', P(0, 0.22, 0.47), ax, [0.27, 0.15, 0.05])               # 脚踏（收起）
recliner(0.85, 3.65, 0.82)
# 沙发后墙上的风景画、门边挂钩（威尔的书包挂在这里，书包是 JS 的）、开关
poster('atlas', REG, oN, nN, 2.4, 1.62, 1.05, 0.66, 'art', off=0.03)
box('cab', 2.4 - 0.55, 2.4 + 0.55, 1.62 - 0.36, 1.62 + 0.36, 0.0, 0.03, s=0.6)
box('cab', 3.15, 3.65, 1.68, 1.73, 5.95, 5.988)
for x in (3.25, 3.4, 3.55): cyl('brass', V(x, 1.7, 5.95), V(x, 1.72, 5.9), 0.008, seg=6)
for (o, n, u, y) in [(oS, nS, uS(3.9), 1.2), (oPw, nPw, 5.05, 1.2), (oE, nE, 3.3, 1.2)]:
    p = wall_pt(o, n, u, y, 0.012); dv = wall_dir(n)
    K.obox('ceramic', p + n * 0.004, [dv, V(0, 1, 0), n], [0.035, 0.058, 0.004])
    K.obox('ceramic', p + n * 0.01, [dv, V(0, 1, 0), n], [0.006, 0.012, 0.005])
# 墙上的照片（客厅西墙、窗两边）
for (u, y, key, w) in [(uW(1.6), 1.5, 'photo1', 0.28), (uW(1.6), 1.15, 'photo3', 0.24), (uW(3.85), 1.45, 'photo2', 0.2)]:
    rr = REG[key]; hh = w * (rr[3] - rr[1]) / (rr[2] - rr[0]) * 1536 / 2048
    poster('atlas', REG, oW, nW, u, y, w, hh, key, off=0.016)

# ===================================================================== 前门（单独物体，原点在合页 = 游戏 doorPivot (5.0, 0, 6.0)；门扇往 −x 伸 0.95）
DL = 'front_leaf'
def dbox(m, x0, x1, y0, y1, z0, z1): box(m, x0, x1, y0, y1, z0, z1, s=0.6, obj=DL)
LX0, LX1, LY1, LZ0, LZ1 = -0.94, -0.01, 2.02, -0.022, 0.022
dbox('doorpaint', LX0, LX1, 0.0, 0.14, LZ0, LZ1); dbox('doorpaint', LX0, LX1, 0.95, 1.08, LZ0, LZ1); dbox('doorpaint', LX0, LX1, LY1 - 0.12, LY1, LZ0, LZ1)
dbox('doorpaint', LX0, LX0 + 0.12, 0, LY1, LZ0, LZ1); dbox('doorpaint', LX1 - 0.12, LX1, 0, LY1, LZ0, LZ1)
dbox('doorpaint', -0.5, -0.44, 0.14, 0.95, LZ0, LZ1)
for (a, b) in ((LX0 + 0.12, -0.5), (-0.44, LX1 - 0.12)):
    dbox('doorpaint', a, b, 0.14, 0.95, -0.008, 0.008); dbox('doorpaint', a + 0.05, b - 0.05, 0.2, 0.89, -0.014, 0.014)
# 上半：三格竖向小玻璃（从门廊透过玻璃看到乔伊斯）
gx0, gx1, gy0, gy1 = LX0 + 0.12, LX1 - 0.12, 1.08, LY1 - 0.12
dbox('iglass', gx0, gx1, gy0, gy1, -0.004, 0.004)
for k in (1, 2):
    xx = gx0 + (gx1 - gx0) * k / 3; dbox('doorpaint', xx - 0.03, xx + 0.03, gy0, gy1, LZ0, LZ1)
for sz in (-1, 1):
    cyl('brass', V(LX0 + 0.07, 1.0, sz * LZ1), V(LX0 + 0.07, 1.0, sz * (LZ1 + 0.012)), 0.03, seg=16, obj=DL)
    cyl('brass', V(LX0 + 0.07, 1.0, sz * (LZ1 + 0.012)), V(LX0 + 0.07, 1.0, sz * (LZ1 + 0.06)), 0.024, r1=0.026, seg=14, obj=DL)
# 门内侧挂的格子窗帘（半截）
# ===================================================================== 威尔的房间 x ∈ [−3, −0.12] z ∈ [3, 6]
WX0, WX1, WZ0, WZ1 = WILL[0], -WT, WILL[1], 6.0
oWn, nWn = V(WX0, 0, WZ0), V(0, 0, 1)            # 北墙 u = x + 3
oWw, nWw = V(WX0, 0, WZ1), V(1, 0, 0)            # 西墙 u = 6 − z
oWs, nWs = V(WX1, 0, WZ1), V(0, 0, -1)           # 南墙 u = −0.12 − x
oWe, nWe = V(WX1, 0, WZ0), V(-1, 0, 0)           # 东墙（隔着客厅）u = z − 3
lr_wall(oWn, nWn, 0, WX1 - WX0)
lr_wall(oWw, nWw, 0, 3, holes=[(6 - WIN_WILL[1], 6 - WIN_WILL[0], WY0, WY1)])
window(oWw, nWw, 6 - WIN_WILL[1], 6 - WIN_WILL[0], WY0, WY1, depth=0.18, curtains='blue')
lr_wall(oWs, nWs, 0, WX1 - WX0)
lr_wall(oWe, nWe, 0, 3, holes=[(WDOOR[0] - 3, WDOOR[1] - 3, 0, WDOOR[2])])
casing('trim', oWe, nWe, WDOOR[0] - 3, WDOOR[1] - 3, WDOOR[2], off=0.012)
# 威尔房门：开着贴在房间里的墙上（合页在 z = 5.2 那边）
for (a, b, c, d) in [(0, 0.14, -0.01, 0.82), (0.95, 1.08, -0.01, 0.82), (1.9, 2.0, -0.01, 0.82)]:
    pass
dz = WDOOR[1]
box('doorpaint', -0.92, -0.14, 0.0, 2.0, dz - 0.04, dz, s=0.6)
box('doorpaint', -0.84, -0.22, 0.12, 0.9, dz - 0.048, dz - 0.04, s=0.6)
box('doorpaint', -0.84, -0.22, 1.05, 1.9, dz - 0.048, dz - 0.04, s=0.6)
cyl('brass', V(-0.85, 1.0, dz - 0.04), V(-0.85, 1.0, dz - 0.1), 0.026, seg=12)
# 单人床（西墙边、床头靠北墙）：木床架、床垫、格子毯、枕头
BX0, BX1, BZ0, BZ1 = -2.95, -1.95, 3.05, 5.05
box('cab', BX0, BX1, 0.12, 0.32, BZ0, BZ1, s=0.6)
for (x, z) in ((BX0, BZ0), (BX1 - 0.05, BZ0), (BX0, BZ1 - 0.05), (BX1 - 0.05, BZ1 - 0.05)): box('cab', x, x + 0.05, 0, 0.12, z, z + 0.05)
box('cab', BX0, BX1, 0, 0.95, BZ0, BZ0 + 0.05, s=0.6)                       # 床头板
for k in range(5): box('cab', BX0 + 0.08 + k * 0.2, BX0 + 0.14 + k * 0.2, 0.32, 0.88, BZ0 + 0.012, BZ0 + 0.038)
box('linen', BX0 + 0.02, BX1 - 0.02, 0.32, 0.5, BZ0 + 0.05, BZ1 - 0.02, s=0.6)
box('plaid', BX0 - 0.03, BX1 + 0.03, 0.5, 0.53, BZ0 + 0.55, BZ1 + 0.01, s=0.8)
for x in (BX0 - 0.03, BX1 + 0.03): box('plaid', min(x, x + (0.02 if x > BX1 else -0.02)), max(x, x + (0.02 if x > BX1 else -0.02)), 0.24, 0.53, BZ0 + 0.55, BZ1 + 0.01, s=0.8)
box('plaid', BX0 - 0.03, BX1 + 0.03, 0.24, 0.53, BZ1 + 0.01, BZ1 + 0.03, s=0.8)
box('linen', BX0 + 0.12, BX1 - 0.12, 0.5, 0.62, BZ0 + 0.1, BZ0 + 0.45, s=0.5)        # 枕头
# 书桌 + 椅子 + 台灯（东南角）：铺着画纸、彩笔
DX0, DX1, DZ0, DZ1 = -1.55, -0.25, 5.4, 5.95
box('cab', DX0, DX1, 0.72, 0.75, DZ0, DZ1, s=0.6)
box('cab', DX0, DX0 + 0.04, 0, 0.72, DZ0, DZ1); box('cab', DX1 - 0.4, DX1, 0, 0.72, DZ0, DZ1, s=0.6)
for k in range(3): box('cab', DX1 - 0.39, DX1 - 0.01, 0.06 + k * 0.22, 0.26 + k * 0.22, DZ0 - 0.012, DZ0, s=0.6)
decal_h('atlas', REG, 'draw_wizard', -0.95, 0.752, 5.62, 0.22, 0.28, 0.3)
decal_h('atlas', REG, 'draw_castle', -0.62, 0.753, 5.7, 0.22, 0.28, -0.2)
for k, m in enumerate(['red', 'blue', 'green', 'amber']): cyl(m, V(-1.25 + k * 0.03, 0.758, 5.5), V(-1.17 + k * 0.03, 0.758, 5.56), 0.004, seg=6)
ybox('cab', -0.9, 5.05, 0.1, 0.38, 0.38, 0.42, 0.46)
for (x, z) in ((-1.07, 4.88), (-0.73, 4.88), (-1.07, 5.22), (-0.73, 5.22)): box('cab', x - 0.015, x + 0.015, 0, 0.42, z - 0.015, z + 0.015)
box('cab', -1.08, -0.72, 0.46, 0.85, 5.22, 5.25)
# 五斗柜（北墙东段）+ 上面的小东西
box('cab', -1.5, -0.55, 0, 0.95, 3.02, 3.48, s=0.6)
for k in range(3): box('cab', -1.47, -0.58, 0.08 + k * 0.29, 0.34 + k * 0.29, 3.48, 3.495, s=0.6)
lathe('blue', V(-0.8, 0.95, 3.25), [(0, 0), (0.05, 0), (0.05, 0.12), (0, 0.12)], seg=10)
box('red', -1.35, -1.05, 0.95, 1.0, 3.12, 3.32)
# 墙上：威尔的画（钉在墙纸上）+ 两张电影海报
for (o, n, u, y, key, w, t) in [(oWn, nWn, 1.3, 1.55, 'draw_castle', 0.3, 0.04), (oWn, nWn, 1.75, 1.45, 'draw_wizard', 0.3, -0.05), (oWs, nWs, 0.6, 1.45, 'draw_forest', 0.3, 0.03),
                                 (oWs, nWs, 1.1, 1.62, 'draw_bike', 0.26, -0.06), (oWe, nWe, 0.55, 1.6, 'poster_will', 0.42, 0.0), (oWn, nWn, 2.5, 1.62, 'poster_will2', 0.42, 0.01)]:
    rr = REG[key]; hh = w * (rr[3] - rr[1]) / (rr[2] - rr[0]) * 1536 / 2048
    poster('atlas', REG, o, n, u, y, w, hh, key, tilt=t, off=0.016)

# ===================================================================== 外墙 / 门廊（南立面）
# 外墙厚 0.2（z ∈ [6.0, 6.2]），外面贴米白护墙板；房子西端到 −3.2，东端到 9.2；檐下 2.75
EY = 2.75
def clap_quad(x0, x1, y0, y1):
    face('clap', [V(x0, y0, 6.2), V(x1, y0, 6.2), V(x1, y1, 6.2), V(x0, y1, 6.2)], n=V(0, 0, 1), s=1.2)
holes_x = [(DOOR[0], DOOR[1], 0, DOOR[2]), (WINS_S[0][0], WINS_S[0][1], WY0, WY1), (WINS_S[1][0], WINS_S[1][1], KWY0 - 0.1, WY1)]
for (a, b, c, d) in K.rect_sub((-3.2, 9.2, 0, EY), holes_x): clap_quad(a, b, c, d)
for (a, b, c, d) in holes_x:
    for x in (a - 0.09, b): box('ext_w', x, x + 0.09, 0 if c == 0 else c - 0.06, d + 0.09, 6.2, 6.225)
    box('ext_w', a - 0.09, b + 0.09, d, d + 0.09, 6.2, 6.225)
    if c > 0: box('ext_w', a - 0.12, b + 0.12, c - 0.06, c, 6.2, 6.26)
for x in (-3.2, 9.2 - 0.12): box('ext_w', x, x + 0.12, 0, EY, 6.2, 6.23)
# 门廊：木地台（z ∈ [6.2, 8.65]，高 0.18）、三级台阶、立柱、栏杆、顶棚
PX0, PX1, PZ1 = 0.9, 8.2, 8.65
box('deck', PX0, PX1, -0.02, 0.0, 6.2, PZ1, s=1.4)
for k in range(int((PZ1 - 6.2) / 0.14)): box('deck', PX0, PX1, -0.002, 0.0, 6.2 + k * 0.14 + 0.135, 6.2 + k * 0.14 + 0.14)
for x in (1.4, 7.6):
    box('ext_w', x - 0.07, x + 0.07, 0, 2.6, 8.43, 8.57, s=0.6)
    box('ext_w', x - 0.1, x + 0.1, 0, 0.12, 8.4, 8.6)
for x in (PX0 + 0.05, 4.5):
    pass
# 栏杆（两侧，中间留出台阶口 x ∈ [3.6, 5.4]）
for (a, b) in ((1.4, 3.6), (5.4, 7.6)):
    box('ext_w', a, b, 0.86, 0.92, 8.47, 8.53)
    box('ext_w', a, b, 0.08, 0.12, 8.47, 8.53)
    n2 = int((b - a) / 0.12)
    for k in range(1, n2): x = a + k * (b - a) / n2; box('ext_w', x - 0.018, x + 0.018, 0.12, 0.86, 8.485, 8.515)
for x in (3.6, 5.4): box('ext_w', x - 0.06, x + 0.06, 0, 1.0, 8.44, 8.56)
for k in range(2): box('deck', 3.6, 5.4, -0.02, 0.0 - 0.06 * (k + 1) + 0.04, PZ1 + k * 0.28, PZ1 + (k + 1) * 0.28)
# 门廊顶：天花板（米白）+ 檐口梁
box('ext_w', PX0 - 0.1, PX1 + 0.1, 2.6, 2.75, 8.4, 8.65)
face('ext_w', [V(PX0 - 0.1, 2.6, 6.2), V(PX1 + 0.1, 2.6, 6.2), V(PX1 + 0.1, 2.6, 8.65), V(PX0 - 0.1, 2.6, 8.65)], n=V(0, -1, 0), s=1.0)
for x in np.arange(PX0, PX1, 0.6): box('ext_w', x, x + 0.05, 2.5, 2.6, 6.2, 8.4)
# 门廊上的东西：一把旧椅子、晾衣绳的柱子、一箱空瓶
ybox('deck', 6.6, 7.0, 0.3, 0.45, 0.45, 0.4, 0.44)
for (x, z) in ((6.42, 6.82), (6.78, 6.82), (6.42, 7.18), (6.78, 7.18)): box('deck', x - 0.02, x + 0.02, 0, 0.4, z - 0.02, z + 0.02)
box('deck', 6.4, 6.8, 0.44, 0.9, 6.78, 6.82)
box('deck', 2.0, 2.45, 0.0, 0.3, 6.35, 6.7)
# 门廊灯（门东侧）：黄铜底座 + 磨砂玻璃罩（灯泡是 JS 的发光球）
box('ext_w', 5.32, 5.48, 2.05, 2.25, 6.2, 6.24)
lathe('ext_glass', V(5.4, 2.0, 6.32), [(0, 0), (0.06, 0.01), (0.075, 0.1), (0.05, 0.2), (0, 0.2)], seg=14)

tris = K.export(K.OUT, pivots={DL: V(5.0, 0, 6.0)})

K.preview([('lampL', (0.6, 0.97, 1.9), 1.2, (1, 0.75, 0.47)), ('pend', (7.0, 1.8, 3.9), 2.6, (1, 0.85, 0.62)), ('sink', (7.1, 1.95, 0.45), 0.8, (1, 0.9, 0.75)),
           ('will', (-0.9, 1.05, 5.75), 0.4, (1, 0.8, 0.55)), ('porch', (5.4, 2.1, 6.35), 1.8, (1, 0.76, 0.48))],
          [('living', [4.6, 1.6, 4.8], [1.0, 1.0, 1.2], 22), ('kitchen', [5.8, 1.6, 5.4], [8.0, 1.0, 1.5], 22), ('phone', [6.6, 1.45, 3.6], [5.3, 1.45, 4.9], 35),
           ('table', [6.0, 1.7, 2.9], [7.0, 0.8, 3.9], 26), ('will', [-0.4, 1.5, 3.4], [-2.4, 0.8, 5.2], 22), ('porch', [5.8, 1.3, 9.6], [4.5, 1.2, 6.0], 26),
           ('shelves', [2.4, 1.4, 4.4], [2.4, 1.0, 0.0], 24)])
