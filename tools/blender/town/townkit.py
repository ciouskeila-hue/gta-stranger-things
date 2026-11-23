# townkit.py — 霍金斯城镇地标建筑的通用建模工具（Blender 4.5，headless）
# 坐标：Blender 原生 Z 朝上；建筑正面朝 -Y（glTF 导出 +Y up 后正面朝 +Z），原点 = 正门地面中心。
# 单位：米。几何全部写进一个 bmesh（按材质分面），最后一次性生成一个网格对象 → 一个 GLB。
# 贴图：numpy 程序化合成（砖、搭接壁板、三片式沥青瓦、混凝土格栅、铁丝网），
#       细节/污渍取自 toolchain/tex_src 里的 CC0 扫描（Poly Haven / ambientCG），见 web/assets/town/LICENSE.txt。
import bpy, bmesh, math, os, sys, json, time
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
SRC = os.path.join(ROOT, 'toolchain', 'tex_src')
TEXO = os.path.join(HERE, 'tex')
OUTD = os.path.join(ROOT, 'web', 'assets', 'town')
os.makedirs(TEXO, exist_ok=True)
os.makedirs(OUTD, exist_ok=True)
T0 = time.time()

def log(*a):
    print('[town %6.1fs]' % (time.time() - T0), *a, flush=True)

def reset():
    _FONTS.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)

# ===================================================================== numpy 贴图
def blur2(a, sy, sx=None):
    if sx is None: sx = sy
    h, w = a.shape[:2]
    fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.fftfreq(w)[None, :]
    k = np.exp(-2 * (math.pi ** 2) * ((sy * fy) ** 2 + (sx * fx) ** 2))
    if a.ndim == 2: return np.real(np.fft.ifft2(np.fft.fft2(a) * k))
    return np.stack([np.real(np.fft.ifft2(np.fft.fft2(a[:, :, c]) * k)) for c in range(a.shape[2])], -1)

def noise(shape, sy, seed, sx=None):
    r = np.random.default_rng(seed)
    a = blur2(r.normal(0, 1, shape), sy, sx)
    return (a - a.mean()) / (a.std() + 1e-6)

def lum(a): return a[:, :, 0] * 0.2126 + a[:, :, 1] * 0.7152 + a[:, :, 2] * 0.0722

def normal_from_height(hm, strength):
    dx = (np.roll(hm, -1, 1) - np.roll(hm, 1, 1)) * strength
    dy = (np.roll(hm, -1, 0) - np.roll(hm, 1, 0)) * strength
    n = np.stack([-dx, -dy, np.ones_like(hm)], -1)
    return n / np.linalg.norm(n, axis=2, keepdims=True)

def load_px(path, size):
    im = bpy.data.images.load(path, check_existing=False)
    if im.size[0] != size[0] or im.size[1] != size[1]: im.scale(size[0], size[1])
    w, h = im.size
    a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[:, :, :3].copy()
    bpy.data.images.remove(im)
    return a

_DET = {}
def cc0_detail(w, h, which='concrete_block_wall'):
    """CC0 扫描的亮度细节（零均值单位方差），用来给程序化贴图加真实的颗粒/污渍。"""
    key = (w, h, which)
    if key in _DET: return _DET[key]
    p = os.path.join(SRC, which, 'Diffuse.jpg')
    if os.path.exists(p):
        L = lum(load_px(p, (w, h)))
        L = (L - L.mean()) / (L.std() + 1e-6)
    else:
        L = noise((h, w), 2, 77)
    _DET[key] = L
    return L

def mk_image(arr, name, noncolor=False):
    h, w = arr.shape[:2]
    path = os.path.join(TEXO, name + '.png')
    im = bpy.data.images.new(name, w, h, alpha=(arr.shape[2] == 4))
    if arr.shape[2] == 3:
        rgba = np.concatenate([np.clip(arr, 0, 1), np.ones((h, w, 1))], axis=2)
    else:
        rgba = np.clip(arr, 0, 1)
    im.pixels.foreach_set(rgba.astype(np.float32).ravel())
    im.filepath_raw = path; im.file_format = 'PNG'; im.save()
    im.filepath = path
    if noncolor: im.colorspace_settings.name = 'Non-Color'
    return im

# ---- 砖墙（美国模数砖，顺砌；um 必须是砖长的整数倍才能水平平铺）
def gen_brick(W, H, um, vm, brick, mortar, seed, var=0.13, blen=0.21, mw=0.011, flashed=0.18, dirt=0.10):
    r = np.random.default_rng(seed)
    nC = max(1, round(vm / 0.0762)); course = vm / nC
    nB = max(1, round(um / blen)); blen = um / nB
    y = (np.arange(H) + 0.5) / H * vm; x = (np.arange(W) + 0.5) / W * um
    ci = np.floor(y / course).astype(int); fy = y - ci * course
    X = x[None, :] + (ci[:, None] % 2) * blen / 2
    bi = np.floor(X / blen).astype(int) % nB; fx = X - np.floor(X / blen) * blen
    CI = np.repeat(ci[:, None], W, 1) % nC
    tbl = r.normal(0, 1, (nC, nB)); tbl2 = r.uniform(0, 1, (nC, nB)); tblh = r.normal(0, 1, (nC, nB))
    t = tbl[CI, bi]; t2 = tbl2[CI, bi]; th = tblh[CI, bi]
    dx = np.minimum(fx, blen - fx); dy = np.minimum(fy, course - fy)[:, None].repeat(W, 1)
    edge = np.minimum(dx, dy)
    m = np.clip((edge - mw / 2) / 0.003, 0, 1)
    det = cc0_detail(W, H)
    fine = noise((H, W), 0.7, seed + 1)
    br = np.array(brick, np.float32)[None, None, :] * (1 + var * t[:, :, None])
    br = br * np.where(t2 < flashed, 0.72, 1.0)[:, :, None]
    hue = np.stack([1 + 0.04 * th, 1 - 0.02 * th, 1 - 0.05 * th], -1)
    br = br * hue * (1 + 0.07 * fine[:, :, None] + 0.05 * det[:, :, None])
    mo = np.array(mortar, np.float32)[None, None, :] * (1 + 0.06 * fine[:, :, None] + 0.08 * det[:, :, None])
    D = mo * (1 - m[:, :, None]) + br * m[:, :, None]
    grime = noise((H, W), 60, seed + 2, 6)
    D = D * (1 - dirt * np.clip(grime, -1, 2)[:, :, None] * 0.5)
    bev = np.clip(edge / 0.008, 0, 1)
    Hh = 0.25 + 0.75 * m * (0.6 + 0.4 * bev) + 0.04 * fine
    return np.clip(D, 0, 1), Hh

# ---- 搭接木壁板（lap siding），exp = 每块外露高度
def gen_lap(W, H, um, vm, color, seed, exp=0.2, joint_p=0.08, dirt=0.06):
    r = np.random.default_rng(seed)
    nb = max(1, round(vm / exp)); exp = vm / nb
    y = (np.arange(H) + 0.5) / H * vm; x = (np.arange(W) + 0.5) / W * um
    bi = np.floor(y / exp).astype(int); f = (y - bi * exp) / exp           # 0 = 板下沿 … 1 = 板上沿
    F = f[:, None].repeat(W, 1)
    shade = 1 - 0.42 * np.clip((F - 0.86) / 0.14, 0, 1) ** 1.6               # 上一块板的板头投下的阴影
    shade *= 1 - 0.18 * np.clip((0.05 - F) / 0.05, 0, 1)                    # 板头朝下的那一条
    grain = noise((H, W), 0.8, seed + 3, 22)
    det = cc0_detail(W, H, 'garage_floor')
    c = np.array(color, np.float32)[None, None, :] * (shade * (1 + 0.025 * grain + 0.03 * det))[:, :, None]
    Hh = 0.35 + 0.65 * (1 - F)
    for b in range(nb):                                                      # 偶尔的竖向对接缝
        if r.uniform() < joint_p:
            jx = int(r.uniform(0, W)); rows = (bi == b)
            for dxp in (-1, 0, 1):
                c[rows, (jx + dxp) % W] *= 0.86 if dxp == 0 else 0.96
                Hh[rows, (jx + dxp) % W] -= 0.04 if dxp == 0 else 0.01
    grime = noise((H, W), 70, seed + 4, 8)
    c *= (1 - dirt * np.clip(grime, -1, 2) * 0.5)[:, :, None]
    return np.clip(c, 0, 1), Hh

# ---- 三片式沥青瓦（3-tab asphalt shingles）
def gen_shingle(W, H, um, vm, color, seed, exp=0.143, tab=0.333, var=0.09):
    r = np.random.default_rng(seed)
    nc = max(1, round(vm / exp)); exp = vm / nc
    nt = max(1, round(um / tab)); tab = um / nt
    y = (np.arange(H) + 0.5) / H * vm; x = (np.arange(W) + 0.5) / W * um
    ci = np.floor(y / exp).astype(int); f = (y - ci * exp) / exp
    X = x[None, :] + (ci[:, None] % 2) * tab / 2
    ti = np.floor(X / tab).astype(int) % nt; fx = X - np.floor(X / tab) * tab
    CI = np.repeat(ci[:, None], W, 1) % nc
    tone = r.normal(0, 1, (nc, nt))[CI, ti]
    F = f[:, None].repeat(W, 1)
    gran = noise((H, W), 0.55, seed + 5); gran2 = noise((H, W), 2.5, seed + 6)
    c = np.array(color, np.float32)[None, None, :] * (1 + var * tone[:, :, None] + 0.10 * gran[:, :, None] + 0.04 * gran2[:, :, None])
    slot = (np.minimum(fx, tab - fx) < 0.004)
    c[slot] *= 0.35
    c *= (1 - 0.45 * np.clip((F - 0.90) / 0.10, 0, 1) ** 1.5)[:, :, None]   # 上一排瓦边的阴影
    c *= (1 + 0.12 * np.clip((0.04 - F) / 0.04, 0, 1))[:, :, None]          # 瓦边的亮边
    weather = noise((H, W), 90, seed + 7, 30)
    c *= (1 + 0.06 * weather)[:, :, None]
    Hh = 0.6 + 0.4 * (1 - F) + 0.05 * gran
    Hh[slot] -= 0.4
    return np.clip(c, 0, 1), Hh

# ---- 预制混凝土遮阳格栅（Hawkins Lab / GMHI 的立面）：一格 = 一跨 × 一层
def gen_grille(W, H, um, vm, base, seed, cols=11, rows=15):
    y = (np.arange(H) + 0.5) / H * vm; x = (np.arange(W) + 0.5) / W * um
    px = um / cols; py = vm / rows
    ri = np.floor(y / py).astype(int); fy = (y - ri * py) / py
    X = x[None, :] + (ri[:, None] % 2) * px / 2
    fx = (X - np.floor(X / px) * px) / px
    Fy = fy[:, None].repeat(W, 1)
    hole = (np.abs(fx - 0.5) < 0.33) & (np.abs(Fy - 0.5) < 0.30)
    soft = np.clip(np.minimum(0.33 - np.abs(fx - 0.5), 0.30 - np.abs(Fy - 0.5)) / 0.04, 0, 1) * hole
    det = cc0_detail(W, H)
    fine = noise((H, W), 0.9, seed)
    streak = noise((H, W), 40, seed + 1, 1.5)
    c = np.array(base, np.float32)[None, None, :] * (1 + 0.05 * fine + 0.07 * det - 0.06 * np.clip(streak, 0, 3))[:, :, None]
    dark = np.array([0.045, 0.05, 0.055], np.float32)[None, None, :] * (1 + 0.6 * (1 - Fy))[:, :, None]
    c = c * (1 - soft[:, :, None]) + dark * soft[:, :, None]
    Hh = 1 - 0.9 * soft + 0.03 * fine
    return np.clip(c, 0, 1), Hh

# ---- 现浇混凝土（模板纹）
def gen_concrete(W, H, um, vm, base, seed, board=0.3):
    y = (np.arange(H) + 0.5) / H * vm
    det = cc0_detail(W, H)
    fine = noise((H, W), 0.8, seed); mid = noise((H, W), 12, seed + 1)
    streak = noise((H, W), 50, seed + 2, 2)
    f = (y / board) % 1.0
    line = np.exp(-((np.minimum(f, 1 - f)) / 0.012) ** 2)[:, None].repeat(W, 1)
    c = np.array(base, np.float32)[None, None, :] * (1 + 0.05 * fine + 0.09 * det + 0.05 * mid - 0.05 * np.clip(streak, 0, 3) - 0.08 * line)[:, :, None]
    Hh = 0.5 + 0.03 * fine + 0.05 * det - 0.2 * line
    return np.clip(c, 0, 1), Hh

# ---- 涂料/抹灰（平墙）
def gen_stucco(W, H, um, vm, base, seed, dirt=0.08):
    det = cc0_detail(W, H)
    fine = noise((H, W), 0.6, seed); mid = noise((H, W), 8, seed + 1)
    grime = noise((H, W), 60, seed + 2, 5)
    c = np.array(base, np.float32)[None, None, :] * (1 + 0.03 * fine + 0.04 * det + 0.03 * mid - dirt * np.clip(grime, 0, 3) * 0.5)[:, :, None]
    Hh = 0.5 + 0.04 * fine + 0.03 * det
    return np.clip(c, 0, 1), Hh

# ---- 镀锌铁丝网（chain-link），RGBA，alpha = 铁丝
def gen_chain(W, H, um, vm, seed, pitch=0.06, wire=0.0045):
    y = (np.arange(H) + 0.5) / H * vm; x = (np.arange(W) + 0.5) / W * um
    Y, X = np.meshgrid(y, x, indexing='ij')
    a = ((X + Y) / pitch) % 1.0; b = ((X - Y) / pitch) % 1.0
    da = np.minimum(a, 1 - a) * pitch; db = np.minimum(b, 1 - b) * pitch
    d = np.minimum(da, db)
    al = np.clip((wire - d) / 0.0015 + 0.5, 0, 1)
    fine = noise((H, W), 1.2, seed)
    c = np.array([0.55, 0.57, 0.58], np.float32)[None, None, :] * (1 + 0.12 * fine + 0.25 * (1 - d / wire).clip(0, 1))[:, :, None]
    return np.concatenate([np.clip(c, 0, 1), al[:, :, None]], 2)

def strips_atlas(name, strips, strengths):
    """把若干张 1024×1024 的条带竖向拼成一张图集：strips = [(D,H), ...]，自下而上。"""
    Ds = []; Ns = []
    for (D, Hh), s in zip(strips, strengths):
        Ds.append(D); Ns.append(normal_from_height(Hh, s) * 0.5 + 0.5)
    D = np.concatenate(Ds, 0); N = np.concatenate(Ns, 0)
    return mk_image(D, name + '_d'), mk_image(N, name + '_n', True)

def tile_set(name, D, Hh, strength):
    return mk_image(D, name + '_d'), mk_image(normal_from_height(Hh, strength) * 0.5 + 0.5, name + '_n', True)

# ===================================================================== 几何
def newell(pts):
    n = Vector((0, 0, 0))
    for i in range(len(pts)):
        a = pts[i]; b = pts[(i + 1) % len(pts)]
        n.x += (a.y - b.y) * (a.z + b.z); n.y += (a.z - b.z) * (a.x + b.x); n.z += (a.x - b.x) * (a.y + b.y)
    return n

class Fr:
    """墙面坐标系：a 沿墙向右，t 向上，d 向墙外（右手系 R×U = O）。"""
    def __init__(s, P, R, U, O):
        s.P = Vector(P); s.R = Vector(R); s.U = Vector(U); s.O = Vector(O)
    def M(s, a, t, d): return s.P + s.R * a + s.U * t + s.O * d
    def a(s, h):          # 世界水平坐标（x 或 y）→ a
        return h * (s.R.x + s.R.y)

def front(y): return Fr((0, y, 0), (1, 0, 0), (0, 0, 1), (0, -1, 0))
def back(y):  return Fr((0, y, 0), (-1, 0, 0), (0, 0, 1), (0, 1, 0))
def left(x):  return Fr((x, 0, 0), (0, -1, 0), (0, 0, 1), (-1, 0, 0))
def right(x): return Fr((x, 0, 0), (0, 1, 0), (0, 0, 1), (1, 0, 0))

_FONTS = {}
def font(*names):
    for n in names:
        p = os.path.join(r'C:\Windows\Fonts', n)
        if os.path.exists(p):
            if p not in _FONTS: _FONTS[p] = bpy.data.fonts.load(p)
            return _FONTS[p]
    return None

class Bld:
    def __init__(s, name, lod=0):
        s.name = name; s.lod = lod
        s.bm = bmesh.new(); s.mats = {}; s.keys = []; s.order = []; s.uvs = {}; s.cols = []

    # ------------------------------------------------ 材质
    def mat(s, key, color=(0.8, 0.8, 0.8), rough=0.8, metal=0.0, tex=None, uv=None, emit=None, alpha_clip=False, double=False):
        m = bpy.data.materials.new('%s_%s' % (s.name, key)); m.use_nodes = True
        nt = m.node_tree; b = nt.nodes.get('Principled BSDF')
        b.inputs['Base Color'].default_value = (*color, 1)
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
        if tex:
            d, n = tex
            if d is not None:
                t = nt.nodes.new('ShaderNodeTexImage'); t.image = d
                nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
                if alpha_clip:
                    rd = nt.nodes.new('ShaderNodeMath'); rd.operation = 'ROUND'
                    nt.links.new(t.outputs['Alpha'], rd.inputs[0]); nt.links.new(rd.outputs[0], b.inputs['Alpha'])
                    try: m.blend_method = 'CLIP'
                    except Exception: pass
            if n is not None:
                t2 = nt.nodes.new('ShaderNodeTexImage'); t2.image = n
                try: t2.image.colorspace_settings.name = 'Non-Color'
                except Exception: pass
                nm = nt.nodes.new('ShaderNodeNormalMap')
                nt.links.new(t2.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
        if emit:
            b.inputs['Emission Color'].default_value = (*emit[0], 1)
            b.inputs['Emission Strength'].default_value = emit[1]
        m.use_backface_culling = not double
        s.mats[key] = len(s.order); s.order.append(m); s.keys.append(key)
        s.uvs[key] = uv or ('none',)
        return key

    # ------------------------------------------------ 基本面
    def face(s, pts, key, want=None, center=None):
        pts = [Vector(p) for p in pts]
        vs = [s.bm.verts.new(p) for p in pts]
        try: f = s.bm.faces.new(vs)
        except ValueError: return None
        f.material_index = s.mats[key]
        n = newell(pts)
        if center is not None:
            c = sum(pts, Vector()) / len(pts); want = c - Vector(center)
        if want is not None and n.dot(Vector(want)) < 0: f.normal_flip()
        return f

    def face2(s, pts, key):            # 双面（旗子、铁丝网）
        n = newell([Vector(p) for p in pts])
        s.face(pts, key, want=n); s.face(list(reversed(pts)), key, want=-n)

    def hexa(s, C, key, skip=()):
        cen = sum(C.values(), Vector()) / 8
        quads = {'-a': [(0, 0, 0), (0, 1, 0), (0, 1, 1), (0, 0, 1)], '+a': [(1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1)],
                 '-b': [(0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)], '+b': [(0, 1, 0), (1, 1, 0), (1, 1, 1), (0, 1, 1)],
                 '-c': [(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0)], '+c': [(0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)]}
        for k, q in quads.items():
            if k in skip: continue
            s.face([C[i] for i in q], key, center=cen)

    def box(s, x0, x1, y0, y1, z0, z1, key, skip=()):
        """世界轴对齐盒子；skip 用 '-x','+x','-y','+y','-z','+z'。"""
        mp = {'-x': '-a', '+x': '+a', '-y': '-b', '+y': '+b', '-z': '-c', '+z': '+c'}
        X = (x0, x1); Y = (y0, y1); Z = (z0, z1)
        C = {(i, j, k): Vector((X[i], Y[j], Z[k])) for i in (0, 1) for j in (0, 1) for k in (0, 1)}
        s.hexa(C, key, tuple(mp[k] for k in skip))

    def wbox(s, fr, a0, a1, t0, t1, d0, d1, key, skip=()):
        A = (a0, a1); Tt = (t0, t1); D = (d0, d1)
        C = {(i, j, k): fr.M(A[i], Tt[j], D[k]) for i in (0, 1) for j in (0, 1) for k in (0, 1)}
        mp = {'-a': '-a', '+a': '+a', '-t': '-b', '+t': '+b', '-d': '-c', '+d': '+c'}
        s.hexa(C, key, tuple(mp[k] for k in skip))

    def wquad(s, fr, a0, a1, t0, t1, d, key):
        s.face([fr.M(a0, t0, d), fr.M(a1, t0, d), fr.M(a1, t1, d), fr.M(a0, t1, d)], key, want=fr.O)

    def beam(s, p, q, w, key, h=None):
        p = Vector(p); q = Vector(q); ax = (q - p)
        if ax.length < 1e-6: return
        ax.normalize()
        up = Vector((0, 0, 1)) if abs(ax.z) < 0.95 else Vector((1, 0, 0))
        u = ax.cross(up).normalized(); v = ax.cross(u).normalized()
        hw = w / 2; hh = (h if h else w) / 2
        C = {}
        for i, P in ((0, p), (1, q)):
            for j in (0, 1):
                for k in (0, 1):
                    C[(i, j, k)] = P + u * (hw if j else -hw) + v * (hh if k else -hh)
        s.hexa(C, key)

    def cyl(s, cx, cy, z0, z1, r, key, seg=8, cap=True):
        pts0 = [Vector((cx + r * math.cos(2 * math.pi * i / seg), cy + r * math.sin(2 * math.pi * i / seg), z0)) for i in range(seg)]
        pts1 = [p + Vector((0, 0, z1 - z0)) for p in pts0]
        c = Vector((cx, cy, (z0 + z1) / 2))
        for i in range(seg):
            j = (i + 1) % seg
            s.face([pts0[i], pts0[j], pts1[j], pts1[i]], key, center=c)
        if cap: s.face(pts1, key, want=(0, 0, 1))

    def disc(s, fr, a, t, d, r, key, seg=16, thick=0.03):
        rim0 = [fr.M(a + r * math.cos(2 * math.pi * i / seg), t + r * math.sin(2 * math.pi * i / seg), d) for i in range(seg)]
        rim1 = [fr.M(a + r * math.cos(2 * math.pi * i / seg), t + r * math.sin(2 * math.pi * i / seg), d + thick) for i in range(seg)]
        s.face(rim1, key, want=fr.O)
        c = fr.M(a, t, d + thick / 2)
        for i in range(seg):
            j = (i + 1) % seg
            s.face([rim0[i], rim0[j], rim1[j], rim1[i]], key, center=c)

    def star(s, fr, a, t, d, r, key, n=5, thick=0.03):
        pts = []
        for i in range(2 * n):
            rr = r if i % 2 == 0 else r * 0.42
            ang = math.pi / 2 + math.pi * i / n
            pts.append((a + rr * math.cos(ang), t + rr * math.sin(ang)))
        c = fr.M(a, t, d + thick)
        for i in range(2 * n):         # 扇形三角（凹多边形不直接做 ngon）
            j = (i + 1) % (2 * n)
            s.face([c, fr.M(pts[i][0], pts[i][1], d + thick), fr.M(pts[j][0], pts[j][1], d + thick)], key, want=fr.O)

    def dish(s, c, az, el, r, key, seg=16, mount_key=None, roofz=None):
        """卫星天线：凹面朝 (az, el) 方向，c = 盘口中心。"""
        c = Vector(c)
        a = Vector((math.cos(el) * math.sin(az), -math.cos(el) * math.cos(az), math.sin(el))).normalized()
        u = a.cross(Vector((0, 0, 1)))
        if u.length < 1e-3: u = Vector((1, 0, 0))
        u.normalize(); v = a.cross(u).normalized()
        depth = r * 0.28; apex = c - a * depth
        rim = [c + (u * math.cos(2 * math.pi * i / seg) + v * math.sin(2 * math.pi * i / seg)) * r for i in range(seg)]
        mid = [c - a * depth * 0.55 + (u * math.cos(2 * math.pi * i / seg) + v * math.sin(2 * math.pi * i / seg)) * r * 0.62 for i in range(seg)]
        for i in range(seg):
            j = (i + 1) % seg
            s.face([mid[i], mid[j], rim[j], rim[i]], key, want=a)
            s.face([rim[i], rim[j], mid[j], mid[i]], key, want=-a)
            s.face([apex, mid[i], mid[j]], key, want=a)
            s.face([apex, mid[j], mid[i]], key, want=-a)
        mk = mount_key or key
        s.beam(c, c + a * r * 0.75, r * 0.05, mk)                   # 馈源杆
        for k in range(3):
            ang = 2 * math.pi * k / 3
            s.beam(c + (u * math.cos(ang) + v * math.sin(ang)) * r * 0.95, c + a * r * 0.75, r * 0.025, mk)
        if roofz is not None:
            s.beam(apex, Vector((apex.x, apex.y, roofz)), max(0.12, r * 0.1), mk)
            s.box(apex.x - r * 0.3, apex.x + r * 0.3, apex.y - r * 0.3, apex.y + r * 0.3, roofz, roofz + 0.3, mk)

    def text(s, fr, txt, a, t, size, d, key, extrude=0.015, align='CENTER', fnt=None, spacing=1.0, shear=0.0, line=1.0):
        cu = bpy.data.curves.new('txt', 'FONT')
        cu.body = txt; cu.size = size; cu.align_x = align; cu.align_y = 'CENTER'
        cu.extrude = extrude; cu.resolution_u = 2; cu.space_character = spacing; cu.shear = shear; cu.space_line = line
        if fnt is not None: cu.font = fnt
        ob = bpy.data.objects.new('txt', cu); bpy.context.scene.collection.objects.link(ob)
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        n = 0
        for p in me.polygons:
            pts = [fr.M(a + me.vertices[i].co.x, t + me.vertices[i].co.y, d + extrude + me.vertices[i].co.z) for i in p.vertices]
            nn = p.normal
            s.face(pts, key, want=fr.R * nn.x + fr.U * nn.y + fr.O * nn.z); n += 1
        bpy.data.objects.remove(ob); bpy.data.curves.remove(cu); bpy.data.meshes.remove(me)
        return n

    def col(s, x0, x1, y0, y1, z0, z1):
        """碰撞盒（游戏坐标：x，y 向上，z = -y_blender）。"""
        s.cols.append({'min': [round(x0, 3), round(z0, 3), round(-y1, 3)], 'max': [round(x1, 3), round(z1, 3), round(-y0, 3)]})

    # ------------------------------------------------ 屋顶
    def roof(s, x0, x1, y0, y1, ze, pitch, ov, ridge='x', hipA=False, hipB=False, th=0.14, key='roof',
             fascia='trim', gable=None, gutters=True, gkey='trim', soffit=None):
        """双坡/四坡屋顶。ridge='x' 屋脊沿 x；hipA/hipB = 起/止端做成四坡（否则山墙）。返回屋顶信息。"""
        if ridge == 'x': u0, u1, v0, v1 = x0, x1, y0, y1; mp = lambda u, v, z: Vector((u, v, z))
        else:            u0, u1, v0, v1 = y0, y1, x0, x1; mp = lambda u, v, z: Vector((v, u, z))
        t = math.tan(math.radians(pitch))
        hv = (v1 - v0) / 2; vc = (v0 + v1) / 2
        v0o, v1o, u0o, u1o = v0 - ov, v1 + ov, u0 - ov, u1 + ov
        zeo = ze - ov * t; zr = ze + hv * t
        ua = u0o + (hv + ov if hipA else 0); ub = u1o - (hv + ov if hipB else 0)
        if ua > ub: ua = ub = (u0o + u1o) / 2
        top = []
        top.append(([mp(u0o, v0o, zeo), mp(u1o, v0o, zeo), mp(ub, vc, zr), mp(ua, vc, zr)], mp(0, -1, 1) - mp(0, 0, 0)))
        top.append(([mp(u1o, v1o, zeo), mp(u0o, v1o, zeo), mp(ua, vc, zr), mp(ub, vc, zr)], mp(0, 1, 1) - mp(0, 0, 0)))
        if hipA: top.append(([mp(u0o, v1o, zeo), mp(u0o, v0o, zeo), mp(ua, vc, zr)], mp(-1, 0, 1) - mp(0, 0, 0)))
        if hipB: top.append(([mp(u1o, v0o, zeo), mp(u1o, v1o, zeo), mp(ub, vc, zr)], mp(1, 0, 1) - mp(0, 0, 0)))
        dz = Vector((0, 0, -th))
        for pts, w in top:
            pts = [p for i, p in enumerate(pts) if i == 0 or (p - pts[i - 1]).length > 1e-5]
            if len(pts) >= 3 and (pts[0] - pts[-1]).length < 1e-5: pts = pts[:-1]
            if len(pts) < 3: continue
            s.face(pts, key, want=w)
            s.face([p + dz for p in pts], soffit or fascia, want=-Vector(w))
        loop = [mp(u0o, v0o, zeo), mp(u1o, v0o, zeo)] + ([] if hipB else [mp(u1o, vc, zr)]) + \
               [mp(u1o, v1o, zeo), mp(u0o, v1o, zeo)] + ([] if hipA else [mp(u0o, vc, zr)])
        cen = sum(loop, Vector()) / len(loop)
        for i in range(len(loop)):
            p = loop[i]; q = loop[(i + 1) % len(loop)]
            if (p - q).length < 1e-5: continue
            mid = (p + q) / 2; w = mid - cen; w.z = 0
            s.face([p, q, q + dz, p + dz], fascia, want=w)
        if gable:
            for (uu, isHip, sgn) in ((u0, hipA, -1), (u1, hipB, 1)):
                if isHip: continue
                s.face([mp(uu, v0, ze), mp(uu, v1, ze), mp(uu, vc, zr - th * 0.5)], gable, want=mp(sgn, 0, 0) - mp(0, 0, 0))
        info = dict(zr=zr, zeo=zeo, u0o=u0o, u1o=u1o, v0o=v0o, v1o=v1o, vc=vc, t=t, ridge=ridge)
        if gutters:
            gs = 0.13
            for vv, sg in ((v0o, -1), (v1o, 1)):
                a0, a1 = u0o, u1o
                pa = mp(a0, vv, zeo - 0.02); pb = mp(a1, vv + sg * gs, zeo - 0.02 - gs)
                s.box(min(pa.x, pb.x), max(pa.x, pb.x), min(pa.y, pb.y), max(pa.y, pb.y), pb.z, pa.z, gkey)
        return info

    def mansard(s, x0, x1, y0, y1, z0, h, inset, ov, key, top_key, fascia='trim', skip=()):
        """孟莎式披檐（警察局 / Benny's）：外下沿外扩 ov，上沿内收 inset，顶上平屋面。"""
        lo = [Vector((x0 - ov, y0 - ov, z0)), Vector((x1 + ov, y0 - ov, z0)), Vector((x1 + ov, y1 + ov, z0)), Vector((x0 - ov, y1 + ov, z0))]
        hi = [Vector((x0 - ov + inset, y0 - ov + inset, z0 + h)), Vector((x1 + ov - inset, y0 - ov + inset, z0 + h)),
              Vector((x1 + ov - inset, y1 + ov - inset, z0 + h)), Vector((x0 - ov + inset, y1 + ov - inset, z0 + h))]
        names = ['-y', '+x', '+y', '-x']
        cen = Vector(((x0 + x1) / 2, (y0 + y1) / 2, z0))
        for i in range(4):
            if names[i] in skip: continue
            j = (i + 1) % 4
            w = (lo[i] + lo[j]) / 2 - cen; w.z = 0; w = w.normalized() + Vector((0, 0, 0.3))
            s.face([lo[i], lo[j], hi[j], hi[i]], key, want=w)
            ww = (lo[i] + lo[j]) / 2 - cen; ww.z = 0
            s.face([lo[i], lo[j], lo[j] + Vector((0, 0, -0.18)), lo[i] + Vector((0, 0, -0.18))], fascia, want=ww)
        s.face([p + Vector((0, 0, -0.18)) for p in lo], fascia, want=(0, 0, -1))
        s.face(hi, top_key, want=(0, 0, 1))

    # ------------------------------------------------ 门窗
    def window(s, fr, h, sill, w, ht, cols=3, rows=2, sashes=2, shutters=True, trim='trim', glass='glass', shut='shutter',
               casing=0.09, sw=0.42, panel=None, depth=0.035, frame_key=None):
        a = fr.a(h); a0 = a - w / 2; a1 = a + w / 2; t0 = sill; t1 = sill + ht; c = casing
        fk = frame_key or trim
        s.wquad(fr, a0, a1, t0, t1, 0.006, glass)
        s.wbox(fr, a0 - c, a0, t0, t1, 0, depth, fk, skip=('-d',)); s.wbox(fr, a1, a1 + c, t0, t1, 0, depth, fk, skip=('-d',))
        s.wbox(fr, a0 - c, a1 + c, t1, t1 + c * 1.25, 0, depth + 0.01, fk, skip=('-d',))
        s.wbox(fr, a0 - c - 0.04, a1 + c + 0.04, t0 - 0.06, t0, 0, depth + 0.035, fk, skip=('-d',))
        if s.lod == 0:
            mw = 0.024
            if sashes == 2: s.wbox(fr, a0, a1, (t0 + t1) / 2 - 0.028, (t0 + t1) / 2 + 0.028, 0.006, 0.03, fk, skip=('-d',))
            for i in range(1, cols):
                xx = a0 + w * i / cols; s.wbox(fr, xx - mw / 2, xx + mw / 2, t0, t1, 0.006, 0.02, fk, skip=('-d',))
            shh = (t1 - t0) / sashes
            for si in range(sashes):
                for j in range(1, rows):
                    yy = t0 + shh * si + shh * j / rows; s.wbox(fr, a0, a1, yy - mw / 2, yy + mw / 2, 0.006, 0.02, fk, skip=('-d',))
        st0 = panel[0] if panel else t0 - 0.03
        if panel:
            s.wbox(fr, a0 - c, a1 + c, panel[0], panel[1], 0, 0.03, trim, skip=('-d',))
            if s.lod == 0: s.wbox(fr, a0 + 0.07, a1 - 0.07, panel[0] + 0.08, panel[1] - 0.08, 0.03, 0.036, shut, skip=('-d',))
        if shutters:
            for (q0, q1) in ((a0 - c - sw - 0.01, a0 - c - 0.01), (a1 + c + 0.01, a1 + c + sw + 0.01)):
                s.wbox(fr, q0, q1, st0, t1 + 0.03, 0.004, 0.04, shut, skip=('-d',))
                if s.lod == 0:
                    mid = (st0 + t1) / 2
                    s.wbox(fr, q0 + 0.035, q1 - 0.035, mid - 0.035, mid + 0.035, 0.04, 0.05, shut, skip=('-d',))

    def door(s, fr, h, w, ht, key='door', trim='trim', glass='glass', lites=None, z0=0.0, casing=0.1, panels=True, recess=0.0):
        a = fr.a(h); a0, a1 = a - w / 2, a + w / 2; t0 = z0; t1 = z0 + ht
        dd = 0.012 - recess
        s.wquad(fr, a0, a1, t0, t1, dd, key)
        if recess > 0:
            s.wbox(fr, a0 - 0.02, a0, t0, t1, -recess, 0, trim, skip=('-a', '-d', '+d'))
            s.wbox(fr, a1, a1 + 0.02, t0, t1, -recess, 0, trim, skip=('+a', '-d', '+d'))
        s.wbox(fr, a0 - casing, a0, t0, t1, 0, 0.04, trim, skip=('-d',)); s.wbox(fr, a1, a1 + casing, t0, t1, 0, 0.04, trim, skip=('-d',))
        s.wbox(fr, a0 - casing, a1 + casing, t1, t1 + casing * 1.3, 0, 0.05, trim, skip=('-d',))
        if lites:
            cols, rows, lz = lites
            g0, g1, gt0, gt1 = a0 + 0.1, a1 - 0.1, t0 + lz, t1 - 0.1
            s.wquad(fr, g0, g1, gt0, gt1, dd + 0.006, glass)
            if s.lod == 0:
                for i in range(1, cols):
                    xx = g0 + (g1 - g0) * i / cols; s.wbox(fr, xx - 0.012, xx + 0.012, gt0, gt1, dd + 0.006, dd + 0.02, key, skip=('-d',))
                for j in range(1, rows):
                    yy = gt0 + (gt1 - gt0) * j / rows; s.wbox(fr, g0, g1, yy - 0.012, yy + 0.012, dd + 0.006, dd + 0.02, key, skip=('-d',))
            top_panel = gt0 - 0.1
        else:
            top_panel = t1 - 0.15
        if panels and s.lod == 0:
            pw = (w - 0.3) / 2
            for k in range(2):
                p0 = a0 + 0.1 + k * (pw + 0.1)
                s.wbox(fr, p0, p0 + pw, t0 + 0.15, top_panel, dd, dd + 0.015, key, skip=('-d',))

    # ------------------------------------------------ 收尾
    def crop(s, drop):
        """删掉 drop(centroid, material_key) 为真的面（从整排店面里单独切出一栋）。"""
        dead = []
        for f in s.bm.faces:
            if drop(f.calc_center_median(), s.keys[f.material_index]): dead.append(f)
        bmesh.ops.delete(s.bm, geom=dead, context='FACES')
        s.cols = [c for c in s.cols if not drop(Vector(((c['min'][0] + c['max'][0]) / 2, -(c['min'][2] + c['max'][2]) / 2, 0)), 'brick')]

    def finish(s):
        bm = s.bm
        bm.normal_update()
        uvl = bm.loops.layers.uv.new('UVMap')
        Z = Vector((0, 0, 1)); X = Vector((1, 0, 0))
        for f in bm.faces:
            key = s.keys[f.material_index]; spec = s.uvs[key]; n = f.normal
            if spec[0] == 'none':
                for l in f.loops: l[uvl].uv = (0.5, 0.5)
                continue
            tu = X if abs(n.z) > 0.98 else Z.cross(n).normalized()
            tv = n.cross(tu)
            if spec[0] == 'tile':
                us, vs = spec[1], spec[2]
                for l in f.loops: l[uvl].uv = (l.vert.co.dot(tu) / us, l.vert.co.dot(tv) / vs)
            else:   # strip
                us, vs, sv0, sv1 = spec[1], spec[2], spec[3], spec[4]
                vals = [l.vert.co.dot(tv) for l in f.loops]; vm = min(vals)
                for l, val in zip(f.loops, vals):
                    k = min(max((val - vm) / vs, 0.0), 1.0)
                    l[uvl].uv = (l.vert.co.dot(tu) / us, sv0 + (sv1 - sv0) * (0.002 + 0.996 * k))
        me = bpy.data.meshes.new(s.name)
        bm.to_mesh(me); bm.free()
        for m in s.order: me.materials.append(m)
        ob = bpy.data.objects.new(s.name, me)
        bpy.context.scene.collection.objects.link(ob)
        tris = sum(len(p.vertices) - 2 for p in me.polygons)
        mn = [min(v.co[i] for v in me.vertices) for i in range(3)]
        mx = [max(v.co[i] for v in me.vertices) for i in range(3)]
        s.obj = ob; s.tris = tris; s.bbox = (mn, mx)
        return ob

def export_glb(ob, path, fmt='JPEG'):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
              export_cameras=False, export_lights=False)
    try:
        bpy.ops.export_scene.gltf(**kw, export_image_format=fmt, export_jpeg_quality=82)
    except TypeError:
        bpy.ops.export_scene.gltf(**kw)
    return os.path.getsize(path)

def scale_images(ob, factor=0.5):
    seen = set()
    for m in ob.data.materials:
        if not m or not m.use_nodes: continue
        for n in m.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image and n.image.name not in seen:
                seen.add(n.image.name); im = n.image
                im.scale(max(64, int(im.size[0] * factor)), max(64, int(im.size[1] * factor)))

# ===================================================================== 预览渲染（Eevee）
def look_at(ob, target):
    d = Vector(target) - ob.location
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

def render_preview(targets, cams, out_prefix, ground=(0.20, 0.23, 0.12), sky=(0.62, 0.70, 0.80), sun_dir=(-0.5, -0.8, 0.65), res=(960, 540)):
    sc = bpy.context.scene
    ok_engine = None
    for eng in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
        try: sc.render.engine = eng; ok_engine = eng; break
        except Exception: pass
    try: sc.eevee.taa_render_samples = 24
    except Exception: pass
    try: sc.view_settings.view_transform = 'Standard'
    except Exception: pass
    w = bpy.data.worlds.new('w'); w.use_nodes = True
    bg = w.node_tree.nodes.get('Background'); bg.inputs[0].default_value = (*sky, 1); bg.inputs[1].default_value = 0.9
    sc.world = w
    ld = bpy.data.lights.new('sun', 'SUN'); ld.energy = 3.2; ld.angle = math.radians(3)
    so = bpy.data.objects.new('sun', ld); sc.collection.objects.link(so)
    so.rotation_euler = Vector(sun_dir).normalized().to_track_quat('Z', 'Y').to_euler()
    gm = bpy.data.meshes.new('ground')
    gm.from_pydata([(-300, -300, -0.01), (300, -300, -0.01), (300, 300, -0.01), (-300, 300, -0.01)], [], [(0, 1, 2, 3)])
    gmat = bpy.data.materials.new('ground'); gmat.use_nodes = True
    gmat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*ground, 1)
    gmat.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1.0
    gm.materials.append(gmat)
    go = bpy.data.objects.new('ground', gm); sc.collection.objects.link(go)
    cd = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cd); sc.collection.objects.link(co); sc.camera = co
    sc.render.resolution_x, sc.render.resolution_y = res; sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 88
    outs = []
    for i, (loc, tgt, lens) in enumerate(cams):
        co.location = Vector(loc); look_at(co, tgt); cd.lens = lens; cd.clip_end = 2000
        sc.render.filepath = '%s_%d.jpg' % (out_prefix, i)
        try:
            bpy.ops.render.render(write_still=True)
        except Exception as e:
            log('eevee failed', e, '→ cycles cpu')
            sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.device = 'CPU'
            bpy.ops.render.render(write_still=True)
        outs.append(sc.render.filepath)
    return outs

def update_manifest(entry):
    p = os.path.join(OUTD, 'manifest.json')
    data = {'version': 1, 'note': 'Hawkins landmark exteriors. Units metres; origin = front-door ground centre; front faces +Z. colliders in model space (y up).', 'buildings': []}
    if os.path.exists(p):
        try: data = json.load(open(p, encoding='utf-8'))
        except Exception: pass
    data['buildings'] = [b for b in data.get('buildings', []) if b.get('name') != entry['name']] + [entry]
    data['buildings'].sort(key=lambda b: b['name'])
    json.dump(data, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
