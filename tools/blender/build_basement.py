# build_basement.py — 惠勒家地下室（m01）的整套室内壳：Blender 里建模 + 合成 PBR 贴图 → 一个 GLB
#   blender -b --factory-startup --python tools/blender/build_basement.py -- <out.glb> [--retex] [--preview <dir>]
#
# 坐标：脚本里一律用游戏坐标（three.js：x 向东，y 向上，z 向南，米），建网格时换成 Blender 的 (x, -z, y)，
#       glTF 导出（+Y up）再换回来，所以 GLB 里的顶点就是游戏世界坐标，直接放到场景原点即可。
# 房间内表面：x ∈ [-3.9, 3.9]，z ∈ [-3.3, 3.3]，吊顶 2.35（和 act1-set.js 里 B 常量 + 墙厚 0.2 一致）。
# 贴图：toolchain/tex_src/ 下的 CC0 扫描（Poly Haven / ambientCG，见 web/assets/props/LICENSE.txt），
#       在这里合成成游戏用的图（墙板整张 4×8 英尺、吊顶 2×4 英尺板、刷漆的煤渣砖……），缓存在 basement_src/tex/。
# 光照不在这里烘：GLB 进游戏后和其它静态网格一起走 prologue-bake.js → bake_prologue.py 的光照贴图。
import bpy, bmesh, math, os, sys, json, random, time
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0]) if argv else None
RETEX = set(sum([a.split('=')[1].split(',') if '=' in a else ['*'] for a in argv if a.startswith('--retex')], []))
PREVIEW = argv[argv.index('--preview') + 1] if '--preview' in argv else None
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
SRC = os.path.join(ROOT, 'toolchain', 'tex_src')
ART = os.path.join(HERE, 'basement_src')
TEXO = os.path.join(ART, 'tex')
os.makedirs(TEXO, exist_ok=True)
t0 = time.time()
rng = np.random.default_rng(1983)
random.seed(1983)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

# =====================================================================  贴图合成（numpy）
def load_px(path, size=None):
    im = bpy.data.images.load(path, check_existing=False)
    if size and (im.size[0] != size[0] or im.size[1] != size[1]): im.scale(size[0], size[1])
    w, h = im.size
    a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[:, :, :3].copy()
    bpy.data.images.remove(im)
    return a            # 行 0 = 图的底边（v = 0）

def save_png(a, name):
    h, w = a.shape[:2]
    path = os.path.join(TEXO, name + '.png')
    im = bpy.data.images.new(name, w, h, alpha=False)
    rgba = np.concatenate([np.clip(a, 0, 1), np.ones((h, w, 1))], axis=2).astype(np.float32)
    im.pixels.foreach_set(rgba.ravel())
    im.filepath_raw = path; im.file_format = 'PNG'; im.save()
    bpy.data.images.remove(im)
    return path

def blur(a, s):     # 高斯模糊（FFT，可平铺）
    h, w = a.shape[:2]
    fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.fftfreq(w)[None, :]
    k = np.exp(-2 * (math.pi * s) ** 2 * (fx * fx + fy * fy))
    if a.ndim == 2: return np.real(np.fft.ifft2(np.fft.fft2(a) * k))
    return np.stack([np.real(np.fft.ifft2(np.fft.fft2(a[:, :, c]) * k)) for c in range(a.shape[2])], -1)

def lum(a): return a[:, :, 0] * 0.2126 + a[:, :, 1] * 0.7152 + a[:, :, 2] * 0.0722

def normal_from_height(hm, strength):
    dx = (np.roll(hm, -1, 1) - np.roll(hm, 1, 1)) * strength
    dy = (np.roll(hm, -1, 0) - np.roll(hm, 1, 0)) * strength
    n = np.stack([-dx, -dy, np.ones_like(hm)], -1)
    return n / np.linalg.norm(n, axis=2, keepdims=True)

def enc_n(n): return n * 0.5 + 0.5
def dec_n(a): return a * 2 - 1

def combine_n(n1, n2, k2=1.0):      # 细节法线叠加（UDN）
    n = np.stack([n1[:, :, 0] + n2[:, :, 0] * k2, n1[:, :, 1] + n2[:, :, 1] * k2, n1[:, :, 2]], -1)
    return n / np.linalg.norm(n, axis=2, keepdims=True)

def T(*p): return os.path.join(SRC, *p)
TEX = {}

def tex_or_make(key, make):
    paths = {k: os.path.join(TEXO, f'{key}_{k}.png') for k in ('d', 'n', 'r')}
    if not (RETEX & {key, '*'}) and os.path.exists(paths['d']):
        TEX[key] = {k: p for k, p in paths.items() if os.path.exists(p)}
        return
    out = make()
    TEX[key] = {k: save_png(v, f'{key}_{k}') for k, v in out.items()}
    print('TEX', key, round(time.time() - t0, 1), 's')

# ---- 70 年代胡桃木纹墙板：整张 4×8 英尺（1.22 × 2.44 m）一格，图集里左右两种（512×1024 各一张）
def make_panel():
    W, H = 512, 1024                      # 420 px/m
    src = load_px(T('walnut_veneer', 'Diffuse.jpg'), (756, 756))          # 1.8 m → 420 px/m
    srcn = dec_n(load_px(T('walnut_veneer', 'nor_gl.jpg'), (756, 756)))
    srcr = load_px(T('walnut_veneer', 'Rough.jpg'), (756, 756))[:, :, 0]
    D = np.zeros((H, 2 * W, 3), np.float32); N = np.zeros((H, 2 * W, 3), np.float32); R = np.zeros((H, 2 * W), np.float32)
    for s in range(2):
        r = np.random.default_rng(7 + s * 31)
        # 槽位：两边是整张板的接缝，中间随机间距（8–22 cm），70 年代“random groove”
        g = [0.0]
        while g[-1] < 1.22 - 0.12: g.append(g[-1] + r.uniform(0.08, 0.22))
        g[-1] = 1.22
        gx = np.array(g) * W / 1.22
        x = np.arange(W)[None, :].astype(np.float32)
        dist = np.min(np.abs(x - gx[:, None]), axis=0)[None, :].repeat(H, 0)
        # 每条“板”一个起点偏移（纹理不重样）+ 一点明暗
        col = np.zeros((H, W, 3), np.float32); nn = np.zeros((H, W, 3), np.float32); rr = np.zeros((H, W), np.float32)
        tone = np.ones((1, W), np.float32)
        for i in range(len(gx) - 1):
            a, b = int(gx[i]), int(math.ceil(gx[i + 1]))
            ox, oy = int(r.uniform(0, 756)), int(r.uniform(0, 756))
            xs = (np.arange(a, b) + ox) % 756; ys = (np.arange(H) + oy) % 756
            col[:, a:b] = src[np.ix_(ys, xs)]; nn[:, a:b] = srcn[np.ix_(ys, xs)]; rr[:, a:b] = srcr[np.ix_(ys, xs)]
            tone[0, a:b] = r.uniform(0.86, 1.08)
        L = lum(col); L = (L - L.mean()) / (L.std() + 1e-5)
        stain = np.array([0.30, 0.19, 0.115], np.float32)       # 深胡桃色印刷贴面
        c = stain[None, None, :] * (1 + 0.22 * L[:, :, None]) * tone[:, :, None]
        c *= (1 + 0.05 * np.sin(np.arange(H)[:, None, None] / H * 6.3 + s))      # 一点竖向的光泽起伏
        groove = np.exp(-(dist / 1.3) ** 2)
        c *= (1 - 0.72 * groove[:, :, None])
        c *= (1 + 0.10 * np.exp(-((dist - 2.4) / 0.9) ** 2))[:, :, None]          # 槽边一条亮边
        hm = 1 - groove
        n = combine_n(normal_from_height(hm, 2.2), nn, 0.45)
        D[:, s * W:(s + 1) * W] = np.clip(c, 0, 1)
        N[:, s * W:(s + 1) * W] = enc_n(n)
        R[:, s * W:(s + 1) * W] = np.clip(0.42 + 0.25 * (rr - rr.mean()) + 0.35 * groove, 0.2, 0.95)
    return {'d': D, 'n': N, 'r': np.repeat(R[:, :, None], 3, 2)}

# ---- 吊顶矿棉板（2×4 英尺）：左边干净，右边一块水渍
def make_ceil():
    W, H = 512, 1024
    base = load_px(T('ceiling_interior', 'Diffuse.jpg'), (1024, 1024))
    L = lum(base); L = (L - L.mean()) / (L.std() + 1e-5)
    D = np.zeros((H, 2 * W, 3), np.float32); N = np.zeros((H, 2 * W, 3), np.float32)
    for s in range(2):
        r = np.random.default_rng(11 + s)
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        detail = L[(np.arange(H)[:, None] + s * 300) % 1024, (np.arange(W)[None, :] + s * 200) % 1024]
        n1 = blur(r.normal(0, 1, (H, W)), 9); n1 /= n1.std()
        n2 = blur(r.normal(0, 1, (H, W)), 30); n2 /= n2.std()
        fiss = np.exp(-(n1 / 0.13) ** 2) * np.clip(n2 * 0.8 + 0.4, 0, 1)            # 蠕虫状的裂纹
        pins = (r.uniform(0, 1, (H, W)) > 0.9965).astype(np.float32); pins = np.clip(blur(pins, 0.8) * 6, 0, 1)
        hgt = 1 - 0.9 * fiss - 0.7 * pins + 0.06 * detail
        edge = np.minimum(np.minimum(xx, W - 1 - xx), np.minimum(yy, H - 1 - yy))
        bev = np.clip(edge / 9.0, 0, 1)
        hgt = hgt * (0.35 + 0.65 * bev)
        tone = 0.80 + 0.035 * detail - 0.30 * fiss - 0.35 * pins
        c = np.array([0.86, 0.84, 0.78])[None, None, :] * tone[:, :, None]
        c *= (0.72 + 0.28 * bev)[:, :, None]
        c *= (1 - 0.06 * blur(r.normal(0, 1, (H, W)), 60)[:, :, None] * 8)                 # 发黄不均
        if s == 1:          # 漏水的水渍：一圈不规则的褐色边
            warp = blur(r.normal(0, 1, (H, W)), 40); warp /= warp.std()
            rr_ = np.hypot((xx - W * 0.45) / W, (yy - H * 0.55) / H * 0.55) + warp * 0.035
            ring = np.exp(-((rr_ - 0.26) / 0.018) ** 2) + 0.6 * np.exp(-((rr_ - 0.20) / 0.012) ** 2)
            inside = np.clip((0.26 - rr_) / 0.05, 0, 1)
            stainc = np.array([0.70, 0.55, 0.32])
            c = c * (1 - (0.30 * inside + 0.55 * ring)[:, :, None] * (1 - stainc[None, None, :]))
        D[:, s * W:(s + 1) * W] = np.clip(c, 0, 1)
        N[:, s * W:(s + 1) * W] = enc_n(normal_from_height(hgt, 1.6))
    return {'d': D, 'n': N}

# ---- 刷了米白漆的煤渣砖墙（设备间）
def make_block():
    d = load_px(T('concrete_block_wall', 'Diffuse.jpg'), (1024, 1024))
    L = lum(d); L = L / (L.mean() + 1e-5)
    paint = np.array([0.80, 0.78, 0.71])
    c = paint[None, None, :] * np.clip(0.48 + 0.55 * L, 0, 1.15)[:, :, None]
    c *= (1 - 0.18 * np.clip(blur(rng.normal(0, 1, (1024, 1024)), 50) * 10, 0, 1))[:, :, None]   # 潮气印
    return {'d': np.clip(c, 0, 1), 'n': load_px(T('concrete_block_wall', 'nor_gl.jpg'), (1024, 1024)), 'r': load_px(T('concrete_block_wall', 'Rough.jpg'), (1024, 1024))}

def make_simple(src_id, files, size, tint=(1, 1, 1), gamma=1.0, rough_k=None):
    def mk():
        out = {}
        d = load_px(files['d'], size)
        out['d'] = np.clip(np.power(np.clip(d, 0, 1), gamma) * np.array(tint)[None, None, :], 0, 1)
        if 'n' in files: out['n'] = load_px(files['n'], size)
        if 'r' in files:
            r = load_px(files['r'], size)
            if rough_k: r = np.clip(r * rough_k[0] + rough_k[1], 0, 1)
            out['r'] = r
        return out
    return mk

C15 = lambda s: T('Carpet015', 'Carpet015_1K-JPG_' + s + '.jpg')
tex_or_make('panel', make_panel)
tex_or_make('ceil', make_ceil)
tex_or_make('block', make_block)
tex_or_make('carpet', make_simple('carpet', {'d': C15('Color'), 'n': C15('NormalGL')}, (1024, 1024), tint=(0.70, 0.52, 0.40), gamma=1.15))
tex_or_make('concrete', make_simple('concrete', {'d': T('garage_floor', 'Diffuse.jpg'), 'n': T('garage_floor', 'nor_gl.jpg'), 'r': T('garage_floor', 'Rough.jpg')}, (1024, 1024), tint=(0.78, 0.78, 0.76)))
tex_or_make('tread', make_simple('tread', {'d': T('wood_floor_worn', 'Diffuse.jpg'), 'n': T('wood_floor_worn', 'nor_gl.jpg'), 'r': T('wood_floor_worn', 'Rough.jpg')}, (1024, 1024), tint=(0.62, 0.50, 0.42), gamma=1.1))
tex_or_make('trim', make_simple('trim', {'d': T('walnut_veneer', 'Diffuse.jpg'), 'n': T('walnut_veneer', 'nor_gl.jpg')}, (512, 512), tint=(0.50, 0.30, 0.17), gamma=1.25))
TEX['poster'] = {'d': os.path.join(ART, 'posters.jpg')}
REG = json.load(open(os.path.join(ART, 'posters.json')))

# =====================================================================  材质
def image_node(nt, path, noncolor):
    im = bpy.data.images.load(path, check_existing=True)
    if noncolor: im.colorspace_settings.name = 'Non-Color'
    n = nt.nodes.new('ShaderNodeTexImage'); n.image = im
    return n

MATS = {}
def mat(name, color=(0.8, 0.8, 0.8), rough=0.6, metal=0.0, tex=None, emit=None, emit_s=0.0):
    m = bpy.data.materials.new('bsm_' + name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if tex:
        t = TEX[tex]
        if 'd' in t: nt.links.new(image_node(nt, t['d'], False).outputs['Color'], b.inputs['Base Color'])
        if 'n' in t:
            nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 1.0
            nt.links.new(image_node(nt, t['n'], True).outputs['Color'], nm.inputs['Color'])
            nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
        if 'r' in t:
            sep = nt.nodes.new('ShaderNodeSeparateColor')
            nt.links.new(image_node(nt, t['r'], True).outputs['Color'], sep.inputs['Color'])
            nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = emit_s
    MATS[name] = m
    return name

mat('panel', tex='panel')
mat('carpet', rough=0.95, tex='carpet')
mat('ceil', rough=0.92, tex='ceil')
mat('tbar', color=(0.86, 0.85, 0.80), rough=0.45)
mat('block', tex='block')
mat('concrete', tex='concrete')
mat('tread', tex='tread')
mat('trim', rough=0.45, tex='trim')
mat('drywall', color=(0.62, 0.60, 0.55), rough=0.85)
mat('glass', color=(0.012, 0.016, 0.02), rough=0.06, metal=0.3)
mat('alu', color=(0.70, 0.70, 0.68), rough=0.35, metal=0.9)
mat('poster', rough=0.8, tex='poster')
mat('plastic', color=(0.80, 0.76, 0.66), rough=0.45)
mat('vinyl', color=(0.13, 0.09, 0.07), rough=0.55)
mat('enamel', color=(0.72, 0.68, 0.58), rough=0.32)
mat('iron', color=(0.07, 0.07, 0.07), rough=0.55, metal=0.6)
mat('copper', color=(0.72, 0.42, 0.26), rough=0.32, metal=1.0)
mat('galv', color=(0.62, 0.63, 0.62), rough=0.4, metal=0.85)
mat('doorpaint', color=(0.36, 0.22, 0.13), rough=0.5)
mat('brass', color=(0.78, 0.60, 0.30), rough=0.3, metal=1.0)
mat('glow', color=(0.0, 0.0, 0.0), rough=1.0, emit=(1.0, 0.72, 0.42), emit_s=1.6)
mat('cork', color=(0.6, 0.6, 0.6), rough=0.9, tex='poster')

# =====================================================================  网格累加器（游戏坐标）
class Acc:
    def __init__(self): self.v = []; self.f = []; self.uv = []
ACC = {}
OBJ_ACC = {}     # 单独成物体的（门扇）
def acc(m, obj=None):
    d = OBJ_ACC if obj else ACC
    key = (obj, m) if obj else m
    if key not in d: d[key] = Acc()
    return d[key]

V = lambda x, y, z: np.array([x, y, z], np.float64)
def nrm(a): return a / (np.linalg.norm(a) + 1e-12)

def uv_world(p, n, s=1.0, ou=0.0, ov=0.0):
    ax = np.argmax(np.abs(n))
    if ax == 0: u, v = (-p[2] if n[0] > 0 else p[2]), p[1]
    elif ax == 2: u, v = (p[0] if n[2] > 0 else -p[0]), p[1]
    else: u, v = p[0], (-p[2] if n[1] > 0 else p[2])
    return (u / s + ou, v / s + ov)

def face(m, pts, uvs=None, n=None, s=1.0, ou=0.0, ov=0.0, obj=None):
    pts = [np.asarray(p, np.float64) for p in pts]
    fn = nrm(np.cross(pts[1] - pts[0], pts[2] - pts[0]))
    if n is not None and np.dot(fn, n) < 0:
        pts = pts[::-1]
        if uvs: uvs = uvs[::-1]
        fn = -fn
    if uvs is None: uvs = [uv_world(p, fn, s, ou, ov) for p in pts]
    A = acc(m, obj); b = len(A.v)
    A.v.extend(pts); A.f.append(tuple(range(b, b + len(pts)))); A.uv.extend(uvs)

def box(m, x0, x1, y0, y1, z0, z1, skip=(), s=1.0, ou=0.0, ov=0.0, obj=None):
    c = [V(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    P = lambda i, j, k: c[i * 4 + j * 2 + k]
    F = {'+x': ([P(1, 0, 0), P(1, 1, 0), P(1, 1, 1), P(1, 0, 1)], V(1, 0, 0)), '-x': ([P(0, 0, 0), P(0, 1, 0), P(0, 1, 1), P(0, 0, 1)], V(-1, 0, 0)),
         '+y': ([P(0, 1, 0), P(1, 1, 0), P(1, 1, 1), P(0, 1, 1)], V(0, 1, 0)), '-y': ([P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)], V(0, -1, 0)),
         '+z': ([P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)], V(0, 0, 1)), '-z': ([P(0, 0, 0), P(1, 0, 0), P(1, 1, 0), P(0, 1, 0)], V(0, 0, -1))}
    for k, (pts, n) in F.items():
        if k in skip: continue
        face(m, pts, n=n, s=s, ou=ou, ov=ov, obj=obj)

def obox(m, c, ax, hs, skip=(), s=1.0, obj=None):     # 任意朝向的长方体：中心 c，三个单位轴 ax，半尺寸 hs
    c = np.asarray(c, np.float64); a = [np.asarray(v, np.float64) * h for v, h in zip(ax, hs)]
    for i in range(3):
        for sg in (1, -1):
            j, k = (i + 1) % 3, (i + 2) % 3
            ctr = c + sg * a[i]
            pts = [ctr - a[j] - a[k], ctr + a[j] - a[k], ctr + a[j] + a[k], ctr - a[j] + a[k]]
            face(m, pts, n=sg * nrm(a[i]), s=s, obj=obj)

def prism_x(m, prof, x0, x1, s=1.0, caps=True, obj=None):    # 截面 (z, y) 沿 x 拉伸
    P0 = [V(x0, y, z) for z, y in prof]; P1 = [V(x1, y, z) for z, y in prof]
    n = len(prof)
    cz = np.mean([p[0] for p in prof]); cy = np.mean([p[1] for p in prof])
    for i in range(n):
        j = (i + 1) % n
        mid = (P0[i] + P0[j]) / 2; out = nrm(V(0, mid[1] - cy, mid[2] - cz))
        face(m, [P0[i], P0[j], P1[j], P1[i]], n=out, s=s, obj=obj)
    if caps:
        face(m, P0, n=V(-1, 0, 0), s=s, obj=obj); face(m, P1, n=V(1, 0, 0), s=s, obj=obj)

def cyl(m, p0, p1, r, seg=12, caps=(True, True), r1=None, smooth=True, obj=None, uvs=1.0):
    p0 = np.asarray(p0, np.float64); p1 = np.asarray(p1, np.float64); r1 = r if r1 is None else r1
    d = nrm(p1 - p0); t = nrm(np.cross(d, V(0, 1, 0) if abs(d[1]) < 0.9 else V(1, 0, 0))); b = np.cross(d, t)
    A = acc(m, obj); base = len(A.v); L = np.linalg.norm(p1 - p0)
    for i in range(seg + 1):
        a = i / seg * 2 * math.pi; o = t * math.cos(a) + b * math.sin(a)
        A.v.append(p0 + o * r); A.uv.append((i / seg * 2 * math.pi * r / uvs, 0))
        A.v.append(p1 + o * r1); A.uv.append((i / seg * 2 * math.pi * r / uvs, L / uvs))
    # 侧面共享顶点 → 光滑；索引按面写，uv 跟顶点走（导出前会按 loop 展开）
    for i in range(seg):
        a0, a1, b0, b1 = base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 3
        A.f.append((a0, b0, b1, a1))
    A.smooth = True
    for k, (pc, rc, sg) in enumerate([(p0, r, -1), (p1, r1, 1)]):
        if not caps[k]: continue
        pts = [pc + (t * math.cos(i / seg * 2 * math.pi) + b * math.sin(i / seg * 2 * math.pi)) * rc for i in range(seg)]
        face(m, pts, uvs=[(0.5 + 0.5 * math.cos(i / seg * 2 * math.pi), 0.5 + 0.5 * math.sin(i / seg * 2 * math.pi)) for i in range(seg)], n=d * sg, obj=obj)

# 面朝 n 的墙面（n 只取 ±x / ±z），沿墙 u ∈ [u0, u1]，高 v ∈ [v0, v1]；墙原点 o（u = 0, 地面）
def wall_dir(n): return V(n[2], 0, -n[0])
def wall_pt(o, n, u, v, off=0.0): return o + wall_dir(n) * u + V(0, v, 0) + n * off

def rect_sub(r, holes):   # 矩形减去若干矩形 → 矩形列表（u0,u1,v0,v1）
    out = [r]
    for h in holes:
        nxt = []
        for a in out:
            if h[0] >= a[1] or h[1] <= a[0] or h[2] >= a[3] or h[3] <= a[2]: nxt.append(a); continue
            if h[0] > a[0]: nxt.append((a[0], h[0], a[2], a[3]))
            if h[1] < a[1]: nxt.append((h[1], a[1], a[2], a[3]))
            cu0, cu1 = max(a[0], h[0]), min(a[1], h[1])
            if h[2] > a[2]: nxt.append((cu0, cu1, a[2], h[2]))
            if h[3] < a[3]: nxt.append((cu0, cu1, h[3], a[3]))
        out = nxt
    return [a for a in out if a[1] - a[0] > 1e-4 and a[3] - a[2] > 1e-4]

def wall_quad(m, o, n, u0, u1, v0, v1, off=0.0, uvf=None):
    pts = [wall_pt(o, n, u0, v0, off), wall_pt(o, n, u1, v0, off), wall_pt(o, n, u1, v1, off), wall_pt(o, n, u0, v1, off)]
    uvs = [uvf(u, v) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))] if uvf else None
    face(m, pts, uvs=uvs, n=n)

SHEET = 1.22
def paneled(o, n, u0, u1, v0, v1, holes=(), off=0.01, start=None, seed=0):
    """墙板：从 start 起每 1.22 m 一整张（图集里随机挑左 / 右一种，随机左右翻），挖掉 holes。"""
    r = random.Random(seed)
    st = u0 if start is None else start
    k0 = int(math.floor((u0 - st) / SHEET))
    for k in range(k0, int(math.ceil((u1 - st) / SHEET)) + 1):
        a, b = st + k * SHEET, st + (k + 1) * SHEET
        a2, b2 = max(a, u0), min(b, u1)
        if b2 - a2 < 1e-4: continue
        var = r.random() < 0.5; flip = r.random() < 0.5; vo = r.uniform(0, 0.03)
        def uvf(u, v, a=a, var=var, flip=flip, vo=vo):
            t = (u - a) / SHEET; t = 1 - t if flip else t
            return ((t + (1 if var else 0)) * 0.5, v / 2.44 + vo)
        for (q0, q1, w0, w1) in rect_sub((a2, b2, v0, v1), holes):
            wall_quad('panel', o, n, q0, q1, w0, w1, off, uvf)

def plain_wall(m, o, n, u0, u1, v0, v1, holes=(), off=0.0, s=1.0, ou=0.0, ov=0.0):
    for (q0, q1, w0, w1) in rect_sub((u0, u1, v0, v1), holes):
        pts = [wall_pt(o, n, q0, w0, off), wall_pt(o, n, q1, w0, off), wall_pt(o, n, q1, w1, off), wall_pt(o, n, q0, w1, off)]
        face(m, pts, n=n, s=s, ou=ou, ov=ov)

# 沿墙的线脚：截面 (深 d 向室内, 高 h)，带圆顶 / 斜面
def molding(m, o, n, u0, u1, y0, prof, off=0.0):
    dirv = wall_dir(n)
    P = lambda u, d, h: o + dirv * u + n * (off + d) + V(0, y0 + h, 0)
    k = len(prof)
    for i in range(k - 1):
        (d0, h0), (d1, h1) = prof[i], prof[i + 1]
        pts = [P(u0, d0, h0), P(u1, d0, h0), P(u1, d1, h1), P(u0, d1, h1)]
        nn = nrm(np.cross(dirv, V(0, h1 - h0, 0) + n * (d1 - d0)))      # 截面切线转 −90° = 朝外
        face(m, pts, n=nn, s=0.5)
    for u, sg in ((u0, -1), (u1, 1)):
        pts = [P(u, d, h) for d, h in prof]
        if prof[-1][0] > 1e-6: pts.append(P(u, 0, prof[-1][1]))
        if prof[0][0] > 1e-6: pts.append(P(u, 0, prof[0][1]))
        face(m, pts, n=dirv * sg, s=0.5)

BASE_PROF = [(0.0, 0.0), (0.014, 0.0), (0.014, 0.062), (0.011, 0.074), (0.006, 0.081), (0.0, 0.084)]
COVE_PROF = [(0.0, 0.0), (0.006, 0.0), (0.004, 0.006), (0.003, 0.1), (0.0, 0.101)]

# =====================================================================  房间
X0, X1, Z0, Z1, H = -3.9, 3.9, -3.3, 3.3, 2.35
UX0, UZ0 = 2.2, 1.15                    # 设备间（未装修）：x ≥ 2.2, z ≥ 1.15
SX0, SX1, SZ0, SZN = 1.8, 3.0, -1.2, -3.5   # 楼梯井：x ∈ [1.8, 3.0]，z ∈ [−3.5, −1.2]（北墙在楼梯处退进 20 cm）
SH = 4.6
DOOR = (-0.2, 0.85, 2.05)               # 东墙落地门 z0, z1, 高
WINS = [(-2.8, 0.8), (-0.2, 0.8)]       # 南墙高窗中心 x, 宽
WY0, WY1 = 1.92, 2.24

# ---- 地面：长毛地毯 + 设备间水泥地（低 1 cm，铝压条收口）
for (x0, x1, z0, z1) in [(X0, UX0, Z0, Z1), (UX0, X1, Z0, UZ0), (SX0, SX1, SZN, Z0)]:
    face('carpet', [V(x0, 0, z0), V(x1, 0, z0), V(x1, 0, z1), V(x0, 0, z1)], n=V(0, 1, 0), s=0.75)
face('concrete', [V(UX0, -0.01, UZ0), V(X1, -0.01, UZ0), V(X1, -0.01, Z1), V(UX0, -0.01, Z1)], n=V(0, 1, 0), s=1.9)
box('alu', UX0 - 0.015, UX0 + 0.015, -0.01, 0.006, UZ0, Z1, skip=('-y',))
box('alu', UX0 - 0.015, X1, -0.01, 0.006, UZ0 - 0.015, UZ0 + 0.015, skip=('-y',))
# 地漏
cyl('iron', V(3.0, -0.0105, 2.25), V(3.0, -0.004, 2.25), 0.095, seg=20, caps=(False, True))
for k in range(-3, 4): box('vinyl', 3.0 - 0.07, 3.0 + 0.07, -0.0039, -0.0035, 2.25 + k * 0.02 - 0.004, 2.25 + k * 0.02 + 0.004)

# ---- 墙（内表面在边界上；装墙板的那几段贴 1 cm 厚的板）
oW, nW = V(X0, 0, Z1), V(1, 0, 0)            # 西墙：u 从 z = 3.3 往北
oN, nN = V(X0, 0, Z0), V(0, 0, 1)            # 北墙：u = x + 3.9
oNa = V(X0, 0, SZN)                          # 楼梯处退进的北墙
oE, nE = V(X1, 0, Z0), V(-1, 0, 0)           # 东墙：u = z + 3.3
oS, nS = V(X1, 0, Z1), V(0, 0, -1)           # 南墙：u = 3.9 − x
paneled(oW, nW, 0, 6.6, 0, H, seed=1)
paneled(oN, nN, 0, SX0 - X0, 0, H, seed=2)
paneled(oN, nN, SX1 - X0, 7.8, 0, H, seed=3, start=0)
paneled(oNa, nN, SX0 - X0, SX1 - X0, 0, H, seed=4, start=SX0 - X0)
eu_door = (DOOR[0] - Z0, DOOR[1] - Z0, 0, DOOR[2])
paneled(oE, nE, 0, UZ0 - Z0, 0, H, holes=[eu_door], seed=5)
win_holes = [(X1 - (wx + ww / 2), X1 - (wx - ww / 2), WY0, WY1) for wx, ww in WINS]
paneled(oS, nS, X1 - UX0, 7.8, 0, H, holes=win_holes, seed=6, start=X1 - UX0)
plain_wall('block', oE, nE, UZ0 - Z0, 6.6, 0, H, s=2.0, ou=0.13)
plain_wall('block', oS, nS, 0, X1 - UX0, 0, H, s=2.0, ou=0.37)
# 楼梯处北墙退进的两条侧面（全高到楼梯井顶），楼梯井三面墙 + 顶（2.35 以上是石膏板）
for x, n in ((SX0, V(1, 0, 0)), (SX1, V(-1, 0, 0))):
    face('panel', [V(x, 0, Z0), V(x, 0, SZN), V(x, H, SZN), V(x, H, Z0)], uvs=[(0.49, 0), (0.41, 0), (0.41, H / 2.44), (0.49, H / 2.44)], n=n)
    face('drywall', [V(x, H, SZ0), V(x, H, SZN), V(x, SH, SZN), V(x, SH, SZ0)], n=n)
face('drywall', [V(SX0, H, SZ0), V(SX1, H, SZ0), V(SX1, SH, SZ0), V(SX0, SH, SZ0)], n=V(0, 0, -1))
face('drywall', [V(SX0, SH, SZ0), V(SX1, SH, SZ0), V(SX1, SH, SZN), V(SX0, SH, SZN)], n=V(0, -1, 0))
TOPDOOR = (1.98, 2.82, 2.432, 4.432)
plain_wall('drywall', oNa, nN, SX0 - X0, SX1 - X0, H, SH, holes=[(TOPDOOR[0] - X0, TOPDOOR[1] - X0, TOPDOOR[2], TOPDOOR[3])])

# 墙板 → 煤渣砖的收口条、阴角线
box('trim', X1 - 0.025, X1, 0.0, H, UZ0 - 0.035, UZ0 + 0.005, skip=('+x',))
box('trim', UX0 - 0.005, UX0 + 0.035, 0.0, H, Z1 - 0.025, Z1, skip=('+z',))
for (x, z) in [(X0 + 0.01, Z0 + 0.01), (X0 + 0.01, Z1 - 0.01), (SX0 - 0.0, Z0 + 0.01), (SX1, Z0 + 0.01), (X1 - 0.01, Z0 + 0.01)]:
    box('trim', x - 0.012, x + 0.012, 0.08, H - 0.01, z - 0.012, z + 0.012)

# ---- 踢脚线（墙板段：胡桃木圆顶线；砖墙段：深棕橡胶踢脚）
molding('trim', oW, nW, 0, 6.6, 0, BASE_PROF, off=0.01)
molding('trim', oN, nN, 0, SX0 - X0, 0, BASE_PROF, off=0.01)
molding('trim', oN, nN, SX1 - X0, 7.8, 0, BASE_PROF, off=0.01)
molding('trim', oE, nE, 0, DOOR[0] - Z0 - 0.07, 0, BASE_PROF, off=0.01)
molding('trim', oE, nE, DOOR[1] - Z0 + 0.07, UZ0 - Z0 - 0.035, 0, BASE_PROF, off=0.01)
molding('trim', oS, nS, X1 - UX0 + 0.035, 7.8, 0, BASE_PROF, off=0.01)
molding('vinyl', oE, nE, UZ0 - Z0 + 0.005, 6.6, -0.01, COVE_PROF)
molding('vinyl', oS, nS, 0, X1 - UX0 - 0.005, -0.01, COVE_PROF)

# ---- 东墙落地门：门框衬板（嵌在墙厚里，比房子外墙的洞口内缩 2 cm）、门挡、贴脸、铝门槛
dz0, dz1, dh = DOOR[0] + 0.02, DOOR[1] - 0.02, DOOR[2] - 0.02
box('trim', 3.89, 4.10, 0, dh, dz0 - 0.02, dz0, skip=('-z', '-x', '+x'))
box('trim', 3.89, 4.10, 0, dh, dz1, dz1 + 0.02, skip=('+z', '-x', '+x'))
box('trim', 3.89, 4.10, dh, dh + 0.02, dz0 - 0.02, dz1 + 0.02, skip=('+y', '-x', '+x'))
# 门往外开（+x）：门挡在门扇里侧
for (a, b) in ((dz0, dz0 + 0.012), (dz1 - 0.012, dz1)): box('trim', 3.955, 3.976, 0.0, dh, a, b)
box('trim', 3.955, 3.976, dh - 0.012, dh, dz0, dz1, skip=('+y',))
for (za, zb) in ((DOOR[0] - 0.07, DOOR[0]), (DOOR[1], DOOR[1] + 0.07)):
    box('trim', 3.872, 3.89, 0, DOOR[2] + 0.07, za, zb, skip=('+x',))
box('trim', 3.872, 3.89, DOOR[2], DOOR[2] + 0.07, DOOR[0] - 0.07, DOOR[1] + 0.07, skip=('+x',))
box('trim', 3.862, 3.89, DOOR[2] + 0.07, DOOR[2] + 0.085, DOOR[0] - 0.08, DOOR[1] + 0.08, skip=('+x',))
box('alu', 3.89, 4.12, 0.0, 0.018, dz0, dz1, skip=('-y',))

# ---- 门扇（单独的物体，原点在合页 = 游戏里的 doorPivot (4.0, 0, −0.2)）：下半两块凸板，上半九格玻璃
DL = 'door_leaf'
def dbox(m, x0, x1, y0, y1, z0, z1, skip=()): box(m, x0, x1, y0, y1, z0, z1, skip=skip, s=0.6, obj=DL)
LZ0, LZ1, LY1, LX0, LX1 = 0.026, 1.024, 2.01, -0.022, 0.022
dbox('doorpaint', LX0, LX1, 0.012, 0.012 + 0.13, LZ0, LZ1)                          # 下冒头
dbox('doorpaint', LX0, LX1, 0.93, 1.06, LZ0, LZ1)                                   # 腰冒头
dbox('doorpaint', LX0, LX1, LY1 - 0.11, LY1, LZ0, LZ1)                              # 上冒头
dbox('doorpaint', LX0, LX1, 0.012, LY1, LZ0, LZ0 + 0.12, skip=())                   # 合页梃
dbox('doorpaint', LX0, LX1, 0.012, LY1, LZ1 - 0.12, LZ1)                            # 锁梃
dbox('doorpaint', LX0, LX1, 0.142, 0.93, 0.5 - 0.04, 0.5 + 0.04)                    # 中梃
for (za, zb) in ((LZ0 + 0.12, 0.46), (0.54, LZ1 - 0.12)):
    dbox('doorpaint', -0.008, 0.008, 0.142, 0.93, za, zb)                           # 芯板
    dbox('doorpaint', -0.014, 0.014, 0.2, 0.87, za + 0.05, zb - 0.05)               # 凸起
gz0, gz1, gy0, gy1 = LZ0 + 0.12, LZ1 - 0.12, 1.06, LY1 - 0.11
dbox('glass', -0.004, 0.004, gy0, gy1, gz0, gz1)
for k in (1, 2):
    zz = gz0 + (gz1 - gz0) * k / 3; yy = gy0 + (gy1 - gy0) * k / 3
    dbox('doorpaint', -0.012, 0.012, gy0, gy1, zz - 0.012, zz + 0.012)
    dbox('doorpaint', -0.012, 0.012, yy - 0.012, yy + 0.012, gz0, gz1)
for sx in (-1, 1):   # 门把手 + 圆盘 + 上面的暗锁
    cyl('brass', V(sx * LX1, 1.0, 0.95), V(sx * (LX1 + 0.012), 1.0, 0.95), 0.03, seg=16, obj=DL)
    cyl('brass', V(sx * (LX1 + 0.012), 1.0, 0.95), V(sx * (LX1 + 0.065), 1.0, 0.95), 0.009, seg=10, obj=DL)
    cyl('brass', V(sx * (LX1 + 0.055), 1.0, 0.95), V(sx * (LX1 + 0.075), 1.0, 0.95), 0.028, r1=0.026, seg=16, obj=DL)
    cyl('brass', V(sx * LX1, 1.16, 0.95), V(sx * (LX1 + 0.01), 1.16, 0.95), 0.025, seg=16, obj=DL)
for y in (0.25, 1.75): dbox('brass', -0.004, 0.004, y, y + 0.09, 0.0, 0.03)

# ---- 南墙高窗：窗洞侧板 + 窗台板 + 贴脸 + 铝推拉窗 + 深色玻璃
for (wx, ww) in WINS:
    xa, xb = wx - ww / 2, wx + ww / 2
    box('trim', xa, xb, WY0 - 0.02, WY0, Z1 - 0.04, Z1 + 0.18, skip=('-y',))                 # 窗台（凸出 3 cm）
    box('trim', xa - 0.05, xb + 0.05, WY0 - 0.055, WY0 - 0.02, Z1 - 0.02, Z1 - 0.01, skip=('+z',))   # 窗台下的线
    face('trim', [V(xa, WY1, Z1 - 0.01), V(xb, WY1, Z1 - 0.01), V(xb, WY1, Z1 + 0.18), V(xa, WY1, Z1 + 0.18)], n=V(0, -1, 0), s=0.5)
    face('trim', [V(xa, WY0, Z1 - 0.01), V(xa, WY1, Z1 - 0.01), V(xa, WY1, Z1 + 0.18), V(xa, WY0, Z1 + 0.18)], n=V(1, 0, 0), s=0.5)
    face('trim', [V(xb, WY0, Z1 - 0.01), V(xb, WY1, Z1 - 0.01), V(xb, WY1, Z1 + 0.18), V(xb, WY0, Z1 + 0.18)], n=V(-1, 0, 0), s=0.5)
    box('trim', xa - 0.05, xa, WY0, WY1 + 0.05, Z1 - 0.028, Z1 - 0.01, skip=('+z',))
    box('trim', xb, xb + 0.05, WY0, WY1 + 0.05, Z1 - 0.028, Z1 - 0.01, skip=('+z',))
    box('trim', xa, xb, WY1, WY1 + 0.05, Z1 - 0.028, Z1 - 0.01, skip=('+z',))
    gz = Z1 + 0.15
    face('glass', [V(xa, WY0, gz), V(xb, WY0, gz), V(xb, WY1, gz), V(xa, WY1, gz)], n=V(0, 0, -1))
    for (a, b, c, d) in [(xa, xb, WY0, WY0 + 0.025), (xa, xb, WY1 - 0.025, WY1), (xa, xa + 0.025, WY0, WY1), (xb - 0.025, xb, WY0, WY1), (wx - 0.015, wx + 0.015, WY0, WY1)]:
        box('alu', a, b, c, d, gz - 0.03, gz, skip=('+z',))
    box('alu', wx - 0.06, wx - 0.02, WY0 + 0.12, WY0 + 0.16, gz - 0.045, gz - 0.03)        # 插销

# ---- 吊顶：2×4 英尺矿棉板 + 白色 T 形龙骨 + 边角线；楼梯井开口
TW, TL = 0.61, 1.22
gx0 = X0 + ((X1 - X0) - 12 * TW) / 2; gz0 = Z0 + ((Z1 - Z0) - 5 * TL) / 2
HOLE = (SX0, SX1, Z0, SZ0)
stained = {(9, 4), (1, 0), (6, 2)}
YT = H + 0.008
for i in range(-1, 14):
    for j in range(-1, 7):
        cx0, cx1, cz0, cz1 = gx0 + i * TW, gx0 + (i + 1) * TW, gz0 + j * TL, gz0 + (j + 1) * TL
        r = (max(cx0, X0), min(cx1, X1), max(cz0, Z0), min(cz1, Z1))
        if r[1] - r[0] < 1e-3 or r[3] - r[2] < 1e-3: continue
        var = (i, j) in stained
        for (a, b, c, d) in rect_sub(r, [HOLE]):
            uvs = [(((x - cx0) / TW + (1 if var else 0)) * 0.5, (z - cz0) / TL) for x, z in ((a, c), (b, c), (b, d), (a, d))]
            face('ceil', [V(a, YT, c), V(b, YT, c), V(b, YT, d), V(a, YT, d)], uvs=uvs, n=V(0, -1, 0))
def tbar_x(z, xa, xb):
    for (a, b, _, _) in rect_sub((xa, xb, -1, 1), [(HOLE[0], HOLE[1], -1, 1)] if HOLE[2] - 0.02 < z < HOLE[3] + 0.02 else []):
        box('tbar', a, b, H, YT, z - 0.012, z + 0.012, skip=('+y',))
def tbar_z(x, za, zb):
    segs = [(za, zb)]
    if HOLE[0] - 0.02 < x < HOLE[1] + 0.02: segs = [(a, b) for (a, b, _, _) in rect_sub((za, zb, -1, 1), [(HOLE[2], HOLE[3], -1, 1)])]
    for a, b in segs: box('tbar', x - 0.012, x + 0.012, H, YT, a, b, skip=('+y',))
for i in range(0, 13): tbar_z(gx0 + i * TW, Z0, Z1)
for j in range(0, 6): tbar_x(gz0 + j * TL, X0, X1)
for (o, n, L) in ((oW, nW, 6.6), (oN, nN, 7.8), (oE, nE, 6.6), (oS, nS, 7.8)):
    molding('tbar', o, n, 0, L, H - 0.022, [(0.0, 0.0), (0.022, 0.0), (0.022, 0.022), (0.0, 0.022)], off=0.01)
# 开口一圈木贴边
for (a, b, c, d) in [(SX0 - 0.06, SX1 + 0.06, SZ0, SZ0 + 0.06)]:
    box('trim', a, b, H - 0.015, H + 0.01, c, d)
for x in (SX0 - 0.06, SX1):
    box('trim', x, x + 0.06, H - 0.015, H + 0.01, Z0, SZ0)
# 两个送风口
for (vx, vz) in ((-1.0 + 0.0, -1.6), (-1.9, 2.1)):
    box('tbar', vx - 0.17, vx + 0.17, H - 0.012, YT, vz - 0.17, vz + 0.17, skip=('+y',))
    for k in range(-5, 6): box('iron', vx - 0.14, vx + 0.14, H - 0.013, H - 0.011, vz + k * 0.025 - 0.006, vz + k * 0.025 + 0.006)

# ---- 楼梯（和 act1-set.js 原来的踏步位置一致：第 k 级踏面顶 = 0.225 + 0.2k，前沿 z = −0.465 − 0.25k）
TX0, TX1 = 1.835, 2.965
for k in range(12):
    zr = -0.47 - 0.25 * k
    yb, yt = 0.19 + 0.2 * k, 0.225 + 0.2 * k
    zf, zb = zr + 0.025, zr - 0.25
    prof = [(zb, yb), (zf - 0.008, yb), (zf, yb + 0.01), (zf, yt - 0.008), (zf - 0.008, yt), (zb, yt)]
    # 踏面贴图：每级用木地板图里不同的一条
    A0 = len(acc('tread').v)
    prism_x('tread', [(z, y) for z, y in prof], TX0, TX1, s=1.0)
    A = acc('tread'); vo = (k * 0.37) % 1.0
    for q in range(A0, len(A.uv)): A.uv[q] = (A.uv[q][0] * 0.55 + 0.1, A.uv[q][1] * 0.55 + vo)
    box('trim', TX0, TX1, 0.2 * k, yb, zr - 0.018, zr, skip=('+y',), s=0.7)          # 踢面
def top_line(z): return 0.285 + (-0.465 - z) * 0.8
for (xa, xb) in ((1.80, 1.835), (2.965, 3.0)):
    prism_x('trim', [(-0.36, 0.0), (-0.36, top_line(-0.36)), (SZN, top_line(SZN)), (SZN, top_line(SZN) - 0.33), (-0.521, 0.0)], xa, xb, s=0.8)
# 栏杆：底柱 + 斜扶手 + 方立柱（每级两根），上到楼梯井里变成墙上的扶手
box('trim', 1.775, 1.875, 0.0, 0.98, -0.43, -0.33)
box('trim', 1.765, 1.885, 0.98, 1.01, -0.44, -0.32)
box('trim', 1.79, 1.86, 1.01, 1.05, -0.415, -0.345)
slope = math.atan2(0.8, 1.0)
def rail_y(z): return 0.225 + (-0.465 - z) * 0.8 + 0.86
ra, rb = -0.40, -3.42
c = V(1.835, (rail_y(ra) + rail_y(rb)) / 2, (ra + rb) / 2)
L = math.hypot(rb - ra, rail_y(rb) - rail_y(ra))
axd = nrm(V(0, rail_y(rb) - rail_y(ra), rb - ra)); axu = nrm(np.cross(V(1, 0, 0), axd))
obox('trim', c, [V(1, 0, 0), axd, axu], [0.03, L / 2, 0.022], s=0.6)
for k in range(11):
    for t in (0.25, 0.75):
        z = -0.465 - 0.25 * k - 0.25 * t
        if z > -0.55: continue
        y0 = top_line(z); y1 = rail_y(z) - 0.02
        box('trim', 1.805, 1.83, y0, y1, z - 0.0125, z + 0.0125)
# 楼梯顶上的门（关着，门缝下透一线暖光）
box('trim', TOPDOOR[0] - 0.07, TOPDOOR[0], TOPDOOR[2], TOPDOOR[3] + 0.07, SZN, SZN + 0.018, skip=('-z',))
box('trim', TOPDOOR[1], TOPDOOR[1] + 0.07, TOPDOOR[2], TOPDOOR[3] + 0.07, SZN, SZN + 0.018, skip=('-z',))
box('trim', TOPDOOR[0], TOPDOOR[1], TOPDOOR[3], TOPDOOR[3] + 0.07, SZN, SZN + 0.018, skip=('-z',))
box('doorpaint', TOPDOOR[0], TOPDOOR[1], TOPDOOR[2] + 0.012, TOPDOOR[3], SZN - 0.05, SZN - 0.01, s=0.6)
for (y0, y1) in ((TOPDOOR[2] + 0.15, TOPDOOR[2] + 0.95), (TOPDOOR[2] + 1.1, TOPDOOR[3] - 0.15)):
    for (xa, xb) in ((TOPDOOR[0] + 0.1, 2.38), (2.42, TOPDOOR[1] - 0.1)):
        box('doorpaint', xa, xb, y0, y1, SZN - 0.01, SZN - 0.002, skip=('-z',), s=0.6)
face('glow', [V(TOPDOOR[0], TOPDOOR[2], SZN - 0.02), V(TOPDOOR[1], TOPDOOR[2], SZN - 0.02), V(TOPDOOR[1], TOPDOOR[2] + 0.012, SZN - 0.02), V(TOPDOOR[0], TOPDOOR[2] + 0.012, SZN - 0.02)], n=V(0, 0, 1))
cyl('brass', V(2.74, 3.43, SZN - 0.002), V(2.74, 3.43, SZN + 0.06), 0.026, seg=14)

# ---- 设备间：热水器（原来 JS 里的圆柱位置 3.5, 2.9）、烟道、铜水管、燃气管、阀门
hx, hz, hr = 3.5, 2.9, 0.28
cyl('enamel', V(hx, 0.04, hz), V(hx, 1.40, hz), hr, seg=28, caps=(False, False))
cyl('enamel', V(hx, 1.40, hz), V(hx, 1.47, hz), hr, r1=hr * 0.55, seg=28, caps=(False, True))
cyl('iron', V(hx, 0.0, hz), V(hx, 0.05, hz), hr + 0.01, seg=28, caps=(False, True))
cyl('galv', V(hx, 1.47, hz), V(hx, 1.56, hz), 0.07, r1=0.11, seg=16, caps=(False, False))     # 防倒风罩
cyl('galv', V(hx, 1.56, hz), V(hx, YT + 0.05, hz), 0.055, seg=16, caps=(False, False))
cyl('galv', V(hx, YT - 0.01, hz), V(hx, YT - 0.002, hz), 0.08, seg=16, caps=(True, False))    # 穿吊顶的护圈
box('iron', hx - hr - 0.075, hx - hr + 0.02, 0.28, 0.42, hz - 0.07, hz + 0.07)                 # 燃气阀
cyl('vinyl', V(hx - hr - 0.075, 0.37, hz), V(hx - hr - 0.1, 0.37, hz), 0.022, seg=12)
box('plastic', hx - hr - 0.004, hx - hr + 0.002, 0.75, 1.0, hz - 0.12, hz + 0.12)                # 铭牌
cyl('iron', V(hx - hr - 0.03, 0.35, hz + 0.05), V(hx - hr - 0.03, YT, hz + 0.05), 0.013, seg=10)   # 燃气管
cyl('copper', V(hx, 0.2, hz - hr - 0.01), V(hx, 0.2, hz - hr - 0.07), 0.012, seg=10)            # 排水阀
cyl('brass', V(hx, 0.2, hz - hr - 0.07), V(hx, 0.18, hz - hr - 0.09), 0.016, seg=10)
for dx in (-0.12, 0.12):
    cyl('copper', V(hx + dx, 1.42, hz), V(hx + dx, H - 0.09, hz), 0.011, seg=10)
    cyl('copper', V(hx + dx, H - 0.09, hz), V(hx + dx, H - 0.09, 1.25), 0.011, seg=10)
    cyl('copper', V(hx + dx, H - 0.09, 1.25), V(hx + dx, YT, 1.25), 0.011, seg=10)
    cyl('brass', V(hx + dx, 1.62, hz), V(hx + dx, 1.70, hz), 0.017, seg=10)
    for zz in (2.4, 1.8): box('galv', hx + dx - 0.015, hx + dx + 0.015, H - 0.12, YT, zz - 0.01, zz + 0.01)
cyl('brass', V(hx + 0.2, 1.3, hz - 0.12), V(hx + 0.26, 1.3, hz - 0.16), 0.012, seg=8)            # 泄压阀
cyl('copper', V(hx + 0.26, 1.3, hz - 0.16), V(hx + 0.26, 0.12, hz - 0.16), 0.01, seg=8)

# ---- 墙上的小东西：插座面板、开关、圆形温控器
def plate(o, n, u, y, kind='outlet'):
    dirv = wall_dir(n); p = wall_pt(o, n, u, y, 0.01)
    t = V(0, 1, 0)
    obox('plastic', p + n * 0.003, [dirv, t, n], [0.035, 0.058, 0.003])
    if kind == 'outlet':
        for dy in (-0.022, 0.022): obox('plastic', p + n * 0.0075 + t * dy, [dirv, t, n], [0.017, 0.014, 0.0015])
        for dy in (-0.022, 0.022):
            for du in (-0.006, 0.006): obox('iron', p + n * 0.0091 + t * (dy + 0.002) + dirv * du, [dirv, t, n], [0.0012, 0.004, 0.0002])
    else:
        obox('plastic', p + n * 0.008 + t * 0.004, [dirv, t, n], [0.005, 0.011, 0.004])
plate(oW, nW, 2.8, 0.3); plate(oN, nN, 3.5, 0.3); plate(oS, nS, 5.4, 0.3); plate(oE, nE, 1.6, 0.3)
plate(oE, nE, 2.75, 1.2, 'switch')
th = wall_pt(oN, nN, 5.25, 1.45, 0.01)
cyl('plastic', th, th + nN * 0.028, 0.04, seg=20, caps=(False, True))
cyl('brass', th + nN * 0.028, th + nN * 0.032, 0.022, seg=16, caps=(False, True))

# ---- 海报 / 日历 / 软木板（不透明的纸，离墙 3 mm；四角图钉）
def poster(o, n, u, y, w, h, key, tilt=0.0, pins=True, off=0.013):
    r = REG[key]; dirv = wall_dir(n)
    ca, sa = math.cos(tilt), math.sin(tilt)
    def P(a, b): return wall_pt(o, n, u + a * ca - b * sa, y + a * sa + b * ca, off)
    pts = [P(-w / 2, -h / 2), P(w / 2, -h / 2), P(w / 2, h / 2), P(-w / 2, h / 2)]
    # 图集里第 0 行是图的顶部：v 要翻（Blender 的 v 从下往上）
    uvs = [(r[0], 1 - r[3]), (r[2], 1 - r[3]), (r[2], 1 - r[1]), (r[0], 1 - r[1])]
    face('poster', pts, uvs=uvs, n=n)
    if pins:
        for a, b in ((-w / 2 + 0.015, h / 2 - 0.015), (w / 2 - 0.015, h / 2 - 0.015), (-w / 2 + 0.015, -h / 2 + 0.015), (w / 2 - 0.015, -h / 2 + 0.015)):
            p = P(a, b); cyl(random.choice(['brass', 'vinyl']) if key != 'calendar' else 'brass', p, p + n * 0.006, 0.0055, seg=8, caps=(False, True))
poster(oE, nE, 2.05, 1.5, 0.30, 0.50, 'calendar', pins=False)
cyl('brass', wall_pt(oE, nE, 2.05, 1.765, 0.01), wall_pt(oE, nE, 2.05, 1.765, 0.025), 0.003, seg=6)
poster(oN, nN, 4.3, 1.42, 0.46, 0.69, 'scifi', tilt=0.012)
poster(oS, nS, 5.4, 1.32, 0.72, 0.45, 'solar', tilt=-0.008)
# 三角旗（西墙电视上方）：三角形
pr = REG['pennant']; pu, py = 0.9, 1.78
pp = [wall_pt(oW, nW, pu - 0.3, py + 0.1, 0.012), wall_pt(oW, nW, pu + 0.32, py + 0.0, 0.012), wall_pt(oW, nW, pu - 0.3, py - 0.1, 0.012)]
face('poster', pp, uvs=[(pr[0], 1 - pr[1]), (pr[2], 1 - (pr[1] + pr[3]) / 2), (pr[0], 1 - pr[3])], n=nW)
# 软木板（南墙，窗和设备间之间）+ 钉着的三张纸
cu, cy, cw, ch = 3.0, 1.38, 0.62, 0.46
box('trim', X1 - cu - cw / 2 - 0.02, X1 - cu + cw / 2 + 0.02, cy - ch / 2 - 0.02, cy + ch / 2 + 0.02, Z1 - 0.03, Z1 - 0.01, skip=('+z',))
poster(oS, nS, cu, cy, cw, ch, 'cork', pins=False, off=0.031)
for (du, dy, key, tl) in ((-0.17, 0.02, 'sheet1', 0.06), (0.03, -0.03, 'flyer', -0.04), (0.2, 0.04, 'sheet2', 0.1)):
    poster(oS, nS, cu + du, cy + dy, 0.17, 0.22, key, tilt=tl, pins=False, off=0.034)
    p = wall_pt(oS, nS, cu + du, cy + dy + 0.095, 0.034); cyl(random.choice(['brass', 'copper', 'vinyl']), p, p + nS * 0.008, 0.006, seg=8)

# =====================================================================  建物体、导出
def build(name, A, m, origin=None):
    me = bpy.data.meshes.new(name)
    vs = np.array(A.v, np.float64)
    if origin is not None: vs = vs - origin
    bl = np.stack([vs[:, 0], -vs[:, 2], vs[:, 1]], 1)
    me.from_pydata(bl.tolist(), [], A.f)
    uvl = me.uv_layers.new(name='UVMap')
    loop_v = np.zeros(len(me.loops), np.int64); me.loops.foreach_get('vertex_index', loop_v)
    uv = np.array(A.uv, np.float64)[loop_v]
    uvl.data.foreach_set('uv', uv.ravel())
    me.validate(clean_customdata=False); me.update()
    if getattr(A, 'smooth', False):
        me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(40))
    me.materials.append(MATS[m])
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    return ob

tris = 0
objs = []
for m, A in ACC.items():
    ob = build('bsm_' + m, A, m); objs.append(ob)
    tris += sum(len(f) - 2 for f in A.f)
# 门扇：几个材质合成一个物体，原点在合页
pivot = V(4.0, 0, -0.2)
parts = []
for (o, m), A in OBJ_ACC.items():
    if o != DL: continue
    for q in range(len(A.v)): A.v[q] = A.v[q] + pivot      # 门扇是按合页局部坐标建的
    parts.append(build('dl_' + m, A, m, origin=pivot))
    tris += sum(len(f) - 2 for f in A.f)
bpy.ops.object.select_all(action='DESELECT')
for p in parts: p.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
leaf = bpy.context.view_layer.objects.active; leaf.name = DL; leaf.data.name = DL
leaf.location = (pivot[0], -pivot[2], pivot[1])
print('BSM objects', len(objs) + 1, 'tris', tris, 'secs', round(time.time() - t0, 1))

if OUT:
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=86,
                              export_yup=True, export_apply=True, export_animations=False, export_cameras=False, export_lights=False,
                              export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT')
    print('BSM glb', OUT, round(os.path.getsize(OUT) / 1048576, 2), 'MB')
    json.dump({'tris': tris, 'objects': len(objs) + 1, 'mb': round(os.path.getsize(OUT) / 1048576, 2), 'stamp': int(time.time())},
              open(OUT.replace('.glb', '.json'), 'w'), indent=1)

# =====================================================================  预览渲染（只看壳子：EEVEE，灯位 = act1-set.js 的灯具）
if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    def G(x, y, z): return (x, -z, y)
    for nm, p, I, col in [('pend', (-1.0, 1.52, 0.4), 2.4, (1, 0.76, 0.48)), ('lamp', (-3.5, 0.97, -0.9), 1.1, (1, 0.75, 0.47)),
                          ('bulb', (2.4, 2.2, -1.0), 0.9, (1, 0.85, 0.63)), ('tv', (-3.1, 0.75, 1.6), 0.35, (0.54, 0.66, 0.85))]:
        ld = bpy.data.lights.new(nm, 'POINT'); ld.energy = 4 * math.pi * I * 1.0; ld.color = col; ld.shadow_soft_size = 0.08
        o = bpy.data.objects.new(nm, ld); o.location = G(*p); sc.collection.objects.link(o)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 0.02
    sc.render.engine = 'CYCLES'
    try:
        cp = bpy.context.preferences.addons['cycles'].preferences; cp.compute_device_type = 'CUDA'; cp.get_devices()
        for d in cp.devices: d.use = True
        sc.cycles.device = 'GPU'
    except Exception as e: print('no cuda', e)
    sc.cycles.samples = 48; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 4
    sc.render.resolution_x, sc.render.resolution_y = 640, 360
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.exposure = 1.6
    views = [('base-wide', [3.2, 1.7, 2.9], [-1.5, 0.7, -0.8], 22), ('base-tv', [-1.2, 1.3, 1.8], [-3.6, 0.7, 1.6], 28), ('base-shelf', [-1.4, 1.4, -1.0], [-1.4, 1.2, -3.2], 26),
             ('base-couch', [-1.4, 1.3, -0.6], [-3.2, 0.5, -2.4], 26), ('base-store', [1.2, 1.5, 1.0], [3.4, 0.6, 2.2], 26), ('stairs', [0.2, 1.4, 0.6], [2.4, 1.6, -2.2], 24),
             ('door', [0.5, 1.5, -1.2], [3.9, 1.1, 0.3], 26), ('south', [0.0, 1.5, -1.5], [-1.0, 1.6, 3.3], 22)]
    for nm, p, l, mm in views:
        cd = bpy.data.cameras.new(nm); cd.lens = mm; cd.sensor_fit = 'VERTICAL'; cd.sensor_height = 24
        co = bpy.data.objects.new(nm, cd); sc.collection.objects.link(co); co.location = G(*p)
        d = Vector(G(*l)) - Vector(G(*p)); co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        sc.camera = co; sc.render.filepath = os.path.join(PREVIEW, nm + '.jpg'); sc.render.image_settings.file_format = 'JPEG'
        bpy.ops.render.render(write_still=True)
    print('BSM preview done', round(time.time() - t0, 1))
