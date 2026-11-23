# shellkit.py — 室内壳的公共工具（从 build_basement.py 抽出来）：numpy 贴图合成、PBR 材质、按游戏坐标累加网格、墙 / 线脚 / 导出
#   用法：import shellkit as K; K.init(art_dir, prefix)；然后 K.face / K.box / K.cyl ... ；最后 K.export(out_glb)
#   坐标：游戏坐标（x 东，y 上，z 南，米）；建网格时换成 Blender (x, -z, y)，glTF 导出再换回，GLB 顶点 = 世界坐标。
import bpy, math, os, sys, json, random, time
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
SRC = os.path.join(ROOT, 'toolchain', 'tex_src')
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0]) if argv and not argv[0].startswith('--') else None
RETEX = set(sum([a.split('=')[1].split(',') if '=' in a else ['*'] for a in argv if a.startswith('--retex')], []))
PREVIEW = argv[argv.index('--preview') + 1] if '--preview' in argv else None
t0 = time.time()
rng = np.random.default_rng(1983)
random.seed(1983)
ART = TEXO = PFX = None
sc = None

def init(art, prefix):
    global ART, TEXO, PFX, sc
    ART = art; TEXO = os.path.join(art, 'tex'); PFX = prefix
    os.makedirs(TEXO, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene

# ===================================================================== 贴图合成（numpy；行 0 = 图的底边 v = 0）
def load_px(path, size=None):
    im = bpy.data.images.load(path, check_existing=False)
    if size and (im.size[0] != size[0] or im.size[1] != size[1]): im.scale(size[0], size[1])
    w, h = im.size
    a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[:, :, :3].copy()
    bpy.data.images.remove(im)
    return a

def save_png(a, name):
    h, w = a.shape[:2]
    path = os.path.join(TEXO, name + '.png')
    im = bpy.data.images.new(name, w, h, alpha=False)
    if a.ndim == 2: a = np.repeat(a[:, :, None], 3, 2)
    rgba = np.concatenate([np.clip(a, 0, 1), np.ones((h, w, 1))], axis=2).astype(np.float32)
    im.pixels.foreach_set(rgba.ravel())
    im.filepath_raw = path; im.file_format = 'PNG'; im.save()
    bpy.data.images.remove(im)
    return path

def blur(a, s):
    h, w = a.shape[:2]
    fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.fftfreq(w)[None, :]
    k = np.exp(-2 * (math.pi * s) ** 2 * (fx * fx + fy * fy))
    if a.ndim == 2: return np.real(np.fft.ifft2(np.fft.fft2(a) * k))
    return np.stack([np.real(np.fft.ifft2(np.fft.fft2(a[:, :, c]) * k)) for c in range(a.shape[2])], -1)

def lum(a): return a[:, :, 0] * 0.2126 + a[:, :, 1] * 0.7152 + a[:, :, 2] * 0.0722
def noise(shape, s, seed=0):
    r = np.random.default_rng(seed); n = blur(r.normal(0, 1, shape), s); return n / (n.std() + 1e-6)

def normal_from_height(hm, strength):
    dx = (np.roll(hm, -1, 1) - np.roll(hm, 1, 1)) * strength
    dy = (np.roll(hm, -1, 0) - np.roll(hm, 1, 0)) * strength
    n = np.stack([-dx, -dy, np.ones_like(hm)], -1)
    return n / np.linalg.norm(n, axis=2, keepdims=True)
def enc_n(n): return n * 0.5 + 0.5
def dec_n(a): return a * 2 - 1
def combine_n(n1, n2, k2=1.0):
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

def tint_src(name, size, tint, gamma=1.0, rough=None, flat=0.0):
    """Poly Haven 扫描：去色后按 tint 重新上色（保留纹理明暗），flat 把明暗往均值压。"""
    def mk():
        d = load_px(T(name, 'Diffuse.jpg'), size)
        L = lum(d); L = L / (L.mean() + 1e-5); L = 1 + (L - 1) * (1 - flat)
        c = np.array(tint)[None, None, :] * np.power(np.clip(L, 0, 3), gamma)[:, :, None]
        out = {'d': np.clip(c, 0, 1), 'n': load_px(T(name, 'nor_gl.jpg'), size)}
        if os.path.exists(T(name, 'Rough.jpg')):
            r = load_px(T(name, 'Rough.jpg'), size)
            if rough: r = np.clip(r * rough[0] + rough[1], 0, 1)
            out['r'] = r
        return out
    return mk

def boards(src, W, H, px_per_m, widths, stain, seed, groove_px=1.6, contrast=0.22, vee=True):
    """竖向企口木板：src 是木纹扫描（Diffuse/nor_gl/Rough 文件夹名）。widths = 一张图里每条板的宽（米）。"""
    S = 1024
    d = load_px(T(src, 'Diffuse.jpg'), (S, S)); nn = dec_n(load_px(T(src, 'nor_gl.jpg'), (S, S)))
    rr = load_px(T(src, 'Rough.jpg'), (S, S))[:, :, 0] if os.path.exists(T(src, 'Rough.jpg')) else np.full((S, S), 0.5, np.float32)
    r = np.random.default_rng(seed)
    gx = np.concatenate([[0], np.cumsum(widths)]) * px_per_m
    col = np.zeros((H, W, 3), np.float32); nrm = np.zeros((H, W, 3), np.float32); ro = np.zeros((H, W), np.float32)
    tone = np.ones((1, W), np.float32)
    for i in range(len(gx) - 1):
        a, b = int(round(gx[i])), min(W, int(round(gx[i + 1])))
        ox, oy = int(r.uniform(0, S)), int(r.uniform(0, S))
        xs = (np.arange(a, b) + ox) % S; ys = (np.arange(H) + oy) % S
        col[:, a:b] = d[np.ix_(ys, xs)]; nrm[:, a:b] = nn[np.ix_(ys, xs)]; ro[:, a:b] = rr[np.ix_(ys, xs)]
        tone[0, a:b] = r.uniform(0.84, 1.1)
    x = np.arange(W)[None, :].astype(np.float32)
    dist = np.min(np.abs(x - gx[:, None]), axis=0)[None, :].repeat(H, 0)
    L = lum(col); L = (L - L.mean()) / (L.std() + 1e-5)
    c = np.array(stain, np.float32)[None, None, :] * (1 + contrast * L[:, :, None]) * tone[:, :, None]
    groove = np.exp(-(dist / groove_px) ** 2)
    c *= (1 - 0.75 * groove[:, :, None])
    if vee: c *= (1 + 0.08 * np.exp(-((dist - groove_px * 2) / 1.0) ** 2))[:, :, None]
    hm = 1 - groove
    n = combine_n(normal_from_height(hm, 2.0), nrm, 0.45)
    R = np.clip(0.5 + 0.25 * (ro - ro.mean()) + 0.35 * groove, 0.25, 0.95)
    return {'d': np.clip(c, 0, 1), 'n': enc_n(n), 'r': np.repeat(R[:, :, None], 3, 2)}

# ===================================================================== 材质
def image_node(nt, path, noncolor):
    im = bpy.data.images.load(path, check_existing=True)
    if noncolor: im.colorspace_settings.name = 'Non-Color'
    n = nt.nodes.new('ShaderNodeTexImage'); n.image = im
    return n

MATS = {}
def mat(name, color=(0.8, 0.8, 0.8), rough=0.6, metal=0.0, tex=None, emit=None, emit_s=0.0, nstr=1.0, alpha=None):
    m = bpy.data.materials.new(PFX + name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if tex:
        t = TEX[tex]
        if 'd' in t:
            dn = image_node(nt, t['d'], False)
            if color != (0.8, 0.8, 0.8):
                mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1.0
                nt.links.new(dn.outputs['Color'], mx.inputs['A']); mx.inputs['B'].default_value = (*color, 1)
                nt.links.new(mx.outputs['Result'], b.inputs['Base Color'])
            else: nt.links.new(dn.outputs['Color'], b.inputs['Base Color'])
        if 'n' in t:
            nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = nstr
            nt.links.new(image_node(nt, t['n'], True).outputs['Color'], nm.inputs['Color'])
            nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
        if 'r' in t:
            sep = nt.nodes.new('ShaderNodeSeparateColor')
            nt.links.new(image_node(nt, t['r'], True).outputs['Color'], sep.inputs['Color'])
            nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = emit_s
    if alpha is not None:
        b.inputs['Alpha'].default_value = alpha; m.blend_method = 'BLEND'
    MATS[name] = m
    return name

# ===================================================================== 网格累加器（游戏坐标）
class Acc:
    def __init__(self): self.v = []; self.f = []; self.uv = []
ACC = {}
OBJ_ACC = {}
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

def bx(m, cx, cy, cz, w, h, d, **k):     # 中心 + 尺寸
    box(m, cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2, cz - d / 2, cz + d / 2, **k)

def obox(m, c, ax, hs, skip=(), s=1.0, obj=None):
    c = np.asarray(c, np.float64); a = [np.asarray(v, np.float64) * h for v, h in zip(ax, hs)]
    for i in range(3):
        for sg in (1, -1):
            j, k = (i + 1) % 3, (i + 2) % 3
            ctr = c + sg * a[i]
            pts = [ctr - a[j] - a[k], ctr + a[j] - a[k], ctr + a[j] + a[k], ctr - a[j] + a[k]]
            face(m, pts, n=sg * nrm(a[i]), s=s, obj=obj)

def ybox(m, cx, cz, yaw, w, d, y0, y1, s=1.0, obj=None):    # 绕 y 转 yaw 的盒子（w 沿本地 x，d 沿本地 z）
    ca, sa = math.cos(yaw), math.sin(yaw)
    obox(m, V(cx, (y0 + y1) / 2, cz), [V(ca, 0, -sa), V(0, 1, 0), V(sa, 0, ca)], [w / 2, (y1 - y0) / 2, d / 2], s=s, obj=obj)

def prism_x(m, prof, x0, x1, s=1.0, caps=True, obj=None):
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
    for i in range(seg):
        a0, a1, b0, b1 = base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 3
        A.f.append((a0, b0, b1, a1))
    A.smooth = True
    for k, (pc, rc, sg) in enumerate([(p0, r, -1), (p1, r1, 1)]):
        if not caps[k]: continue
        pts = [pc + (t * math.cos(i / seg * 2 * math.pi) + b * math.sin(i / seg * 2 * math.pi)) * rc for i in range(seg)]
        face(m, pts, uvs=[(0.5 + 0.5 * math.cos(i / seg * 2 * math.pi), 0.5 + 0.5 * math.sin(i / seg * 2 * math.pi)) for i in range(seg)], n=d * sg, obj=obj)

def lathe(m, c, prof, seg=16, obj=None):    # prof: [(r, y)]，绕 c 的竖轴旋转
    A = acc(m, obj); base = len(A.v); n = len(prof)
    L = np.concatenate([[0], np.cumsum([math.hypot(prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1]) for i in range(n - 1)])])
    for i in range(seg + 1):
        a = i / seg * 2 * math.pi
        for k, (r, y) in enumerate(prof):
            A.v.append(np.asarray(c) + V(math.cos(a) * r, y, math.sin(a) * r)); A.uv.append((i / seg * 2, L[k]))
    for i in range(seg):
        for k in range(n - 1):
            a0 = base + i * n + k; b0 = base + (i + 1) * n + k
            A.f.append((a0, a0 + 1, b0 + 1, b0))
    A.smooth = True

# 墙面（n 只取 ±x / ±z），沿墙 u ∈ [u0, u1]，高 v ∈ [v0, v1]；墙原点 o（u = 0, 地面）
def wall_dir(n): return V(n[2], 0, -n[0])
def wall_pt(o, n, u, v, off=0.0): return o + wall_dir(n) * u + V(0, v, 0) + n * off

def rect_sub(r, holes):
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

def plain_wall(m, o, n, u0, u1, v0, v1, holes=(), off=0.0, s=1.0, ou=0.0, ov=0.0, uvf=None):
    for (q0, q1, w0, w1) in rect_sub((u0, u1, v0, v1), holes):
        pts = [wall_pt(o, n, q0, w0, off), wall_pt(o, n, q1, w0, off), wall_pt(o, n, q1, w1, off), wall_pt(o, n, q0, w1, off)]
        uvs = [uvf(u, v) for u, v in ((q0, w0), (q1, w0), (q1, w1), (q0, w1))] if uvf else None
        face(m, pts, uvs=uvs, n=n, s=s, ou=ou, ov=ov)

def molding(m, o, n, u0, u1, y0, prof, off=0.0, s=0.5):
    dirv = wall_dir(n)
    P = lambda u, d, h: o + dirv * u + n * (off + d) + V(0, y0 + h, 0)
    k = len(prof)
    for i in range(k - 1):
        (d0, h0), (d1, h1) = prof[i], prof[i + 1]
        pts = [P(u0, d0, h0), P(u1, d0, h0), P(u1, d1, h1), P(u0, d1, h1)]
        nn = nrm(np.cross(dirv, V(0, h1 - h0, 0) + n * (d1 - d0)))
        face(m, pts, n=nn, s=s)
    for u, sg in ((u0, -1), (u1, 1)):
        pts = [P(u, d, h) for d, h in prof]
        if prof[-1][0] > 1e-6: pts.append(P(u, 0, prof[-1][1]))
        if prof[0][0] > 1e-6: pts.append(P(u, 0, prof[0][1]))
        face(m, pts, n=dirv * sg, s=s)

BASE_PROF = [(0.0, 0.0), (0.014, 0.0), (0.014, 0.062), (0.011, 0.074), (0.006, 0.081), (0.0, 0.084)]
CHAIR_PROF = [(0.0, 0.0), (0.008, 0.0), (0.018, 0.012), (0.018, 0.03), (0.010, 0.042), (0.0, 0.045)]
CROWN_PROF = [(0.0, 0.0), (0.008, 0.0), (0.03, 0.03), (0.035, 0.05), (0.0, 0.05)]

def casing(m, o, n, u0, u1, v1, w=0.07, d=0.018, off=0.0, floor=True):
    """门 / 洞口贴脸：两侧竖条 + 顶条（墙面上，厚 d）。"""
    dirv = wall_dir(n)
    def slab(ua, ub, va, vb):
        c = (wall_pt(o, n, ua, va, off) + wall_pt(o, n, ub, vb, off)) / 2 + n * d / 2
        obox(m, c, [dirv, V(0, 1, 0), n], [abs(ub - ua) / 2, (vb - va) / 2, d / 2], s=0.6)
    slab(u0 - w, u0, 0, v1 + w); slab(u1, u1 + w, 0, v1 + w); slab(u0 - w, u1 + w, v1, v1 + w)

def poster(m, reg, o, n, u, y, w, h, key, tilt=0.0, off=0.012):
    r = reg[key]
    ca, sa = math.cos(tilt), math.sin(tilt)
    def P(a, b): return wall_pt(o, n, u + a * ca - b * sa, y + a * sa + b * ca, off)
    pts = [P(-w / 2, -h / 2), P(w / 2, -h / 2), P(w / 2, h / 2), P(-w / 2, h / 2)]
    uvs = [(r[0], 1 - r[3]), (r[2], 1 - r[3]), (r[2], 1 - r[1]), (r[0], 1 - r[1])]
    face(m, pts, uvs=uvs, n=n)

def decal_h(m, reg, key, cx, y, cz, w, d, yaw=0.0):   # 水平放着的纸（桌面上）
    r = reg[key]; ca, sa = math.cos(yaw), math.sin(yaw)
    ex, ez = V(ca, 0, -sa) * w / 2, V(sa, 0, ca) * d / 2; c = V(cx, y, cz)
    pts = [c - ex + ez, c + ex + ez, c + ex - ez, c - ex - ez]
    uvs = [(r[0], 1 - r[3]), (r[2], 1 - r[3]), (r[2], 1 - r[1]), (r[0], 1 - r[1])]
    face(m, pts, uvs=uvs, n=V(0, 1, 0))

# ===================================================================== 建物体、导出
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

def export(out, pivots=None):
    """pivots: {obj_name: V(...)}：OBJ_ACC 里同名的几块合成一个物体，原点放在 pivot（门扇之类）。"""
    tris = 0; n = 0
    for m, A in ACC.items():
        build(PFX + m, A, m); n += 1; tris += sum(len(f) - 2 for f in A.f)
    for name, pv in (pivots or {}).items():
        parts = []
        for (o, m), A in OBJ_ACC.items():
            if o != name: continue
            parts.append(build(name + '_' + m, A, m)); tris += sum(len(f) - 2 for f in A.f)     # 门扇按合页局部坐标建的
        if not parts: continue
        bpy.ops.object.select_all(action='DESELECT')
        for p in parts: p.select_set(True)
        bpy.context.view_layer.objects.active = parts[0]
        if len(parts) > 1: bpy.ops.object.join()
        ob = bpy.context.view_layer.objects.active; ob.name = name; ob.data.name = name
        ob.location = (pv[0], -pv[2], pv[1]); n += 1
    print(PFX, 'objects', n, 'tris', tris, 'secs', round(time.time() - t0, 1))
    if out:
        os.makedirs(os.path.dirname(out), exist_ok=True)
        bpy.ops.object.select_all(action='SELECT')
        bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=86,
                                  export_yup=True, export_apply=True, export_animations=False, export_cameras=False, export_lights=False,
                                  export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT')
        mb = round(os.path.getsize(out) / 1048576, 2)
        print(PFX, 'glb', out, mb, 'MB')
        json.dump({'tris': tris, 'objects': n, 'mb': mb, 'stamp': int(time.time())}, open(out.replace('.glb', '.json'), 'w'), indent=1)
    return tris

def preview(lights, views, exposure=1.4, samples=40):
    if not PREVIEW: return
    os.makedirs(PREVIEW, exist_ok=True)
    def G(x, y, z): return (x, -z, y)
    for nm, p, I, col in lights:
        ld = bpy.data.lights.new(nm, 'POINT'); ld.energy = 4 * math.pi * I; ld.color = col; ld.shadow_soft_size = 0.08
        o = bpy.data.objects.new(nm, ld); o.location = G(*p); sc.collection.objects.link(o)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 0.02
    sc.render.engine = 'CYCLES'
    try:
        cp = bpy.context.preferences.addons['cycles'].preferences; cp.compute_device_type = 'CUDA'; cp.get_devices()
        for d in cp.devices: d.use = True
        sc.cycles.device = 'GPU'
    except Exception as e: print('no cuda', e)
    sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 4
    sc.render.resolution_x, sc.render.resolution_y = 640, 360
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.exposure = exposure
    for nm, p, l, mm in views:
        cd = bpy.data.cameras.new(nm); cd.lens = mm; cd.sensor_fit = 'VERTICAL'; cd.sensor_height = 24
        co = bpy.data.objects.new(nm, cd); sc.collection.objects.link(co); co.location = G(*p)
        d = Vector(G(*l)) - Vector(G(*p)); co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        sc.camera = co; sc.render.filepath = os.path.join(PREVIEW, nm + '.jpg'); sc.render.image_settings.file_format = 'JPEG'
        bpy.ops.render.render(write_still=True)
    print(PFX, 'preview done', round(time.time() - t0, 1))
