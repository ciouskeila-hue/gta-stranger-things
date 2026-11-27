# tools/blender/rpm_mouth.py — 给 Ready Player Me 头（ygsmoke69 的怪奇物语角色）加口型形态键，不动骨骼、不改权重
#   import_rpm_char.py 带 --mouth 时调用 add(scene)。形态键：
#     jawOpen    下巴绕颞颌关节往下转（下唇、下巴、下排牙一起走；上唇不动）
#     mouthWide  嘴角往两边拉、稍微往后（e / i）
#     mouthRound 嘴角往中间收、嘴唇往前嘟（o / u）
#   坐标（Blender，导入后）：x 左右、y 前后（脸朝 −y）、z 向上。全部按牙齿和嘴缝的位置量出来，换角色不用改数。
import bpy, bmesh, math, os
from mathutils import Vector, Matrix
# 露牙的三个量（米，jawOpen = 1 时）：上唇抬起、下唇多翻下去、上排牙往下垂。可以用环境变量试别的值
LIFT = float(os.environ.get('RPM_LIFT', 0.0065))
LL_DROP = float(os.environ.get('RPM_LLDROP', 0.0045))
UT_DROP = float(os.environ.get('RPM_UTDROP', 0.0025))

def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a))) if b != a else (1.0 if x >= b else 0.0)
    return t * t * (3 - 2 * t)

def _mesh_with(scene, tag):
    return [o for o in scene.objects if o.type == 'MESH' and any(m and m.name.endswith(tag) for m in o.data.materials)]

def islands(o):
    me = o.data; par = list(range(len(me.vertices)))
    def f(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    for e in me.edges:
        a, b = f(e.vertices[0]), f(e.vertices[1])
        if a != b: par[a] = b
    g = {}
    for i in range(len(me.vertices)): g.setdefault(f(i), []).append(i)
    return list(g.values())

def add(scene, jaw_deg=18.0, log=print):
    heads, teeth = _mesh_with(scene, '_Skin'), _mesh_with(scene, '_Teeth')
    beards = [o for o in scene.objects if o.type == 'MESH' and any(m and ('Beard' in m.name or 'beard' in m.name) for m in o.data.materials)]
    if not heads or not teeth: log('MOUTH skip: no head / teeth mesh'); return False
    head, tth = heads[0], teeth[0]
    T = [tth.matrix_world @ v.co for v in tth.data.vertices]
    tlo = Vector((min(p.x for p in T), min(p.y for p in T), min(p.z for p in T))); thi = Vector((max(p.x for p in T), max(p.y for p in T), max(p.z for p in T)))
    tc = (tlo + thi) / 2; half = (thi.x - tlo.x) / 2
    H = [head.matrix_world @ v.co for v in head.data.vertices]
    N3 = head.matrix_world.to_3x3()
    HN = [(N3 @ v.normal).normalized() for v in head.data.vertices]
    cx = half * 0.92                                   # 嘴角离中线的距离
    # 嘴缝 = 上排牙下沿和下排牙上沿中间（闭嘴时上下牙咬在一起，嘴唇也在这一层合上）。
    #   上下排牙各是牙齿网格里最大的那个连通块（另外几块是舌头、上颚）。
    #   （按嘴唇轮廓、法线去找都会落进嘴里面的口腔壁上，比真正的嘴缝低 2–4 mm，下唇被分成两半、一张嘴就拉成一片）
    Tw = [tth.matrix_world @ v.co for v in tth.data.vertices]
    isl = islands(tth)
    big = sorted(isl, key=len, reverse=True)[:2]
    Lz = tc.z
    if len(big) == 2:
        up_t, lo_t = sorted(big, key=lambda g: -sum(Tw[i].z for i in g) / len(g))
        Lz = (min(Tw[i].z for i in up_t) + max(Tw[i].z for i in lo_t)) / 2
        log('MOUTH seam from teeth: upper-teeth bottom %.4f  lower-teeth top %.4f' % (min(Tw[i].z for i in up_t), max(Tw[i].z for i in lo_t)))
    lipY = min((p.y for p in H if abs(p.x - tc.x) < 0.006 and abs(p.z - Lz) < 0.008), default=tlo.y - 0.008)
    piv = Vector((tc.x, tc.y + (tc.y - lipY) * 0.55 + 0.035, Lz + 0.022))   # 颞颌关节：牙齿后面、嘴缝上方一点
    chinZ = min((p.z for p in H if abs(p.x - tc.x) < 0.01 and p.y < tc.y - 0.005), default=Lz - 0.045)
    log('MOUTH lip z %.4f  lip front y %.4f  corner x %.4f  pivot %s  chin z %.4f' % (Lz, lipY, cx, [round(c, 4) for c in piv], chinZ))
    R = Matrix.Rotation(math.radians(jaw_deg), 3, 'X')

    def lower_mask(o, flood=True):
        me = o.data; W = [o.matrix_world @ v.co for v in me.vertices]
        nb = [[] for _ in W]
        for e in me.edges: a, b = e.vertices; nb[a].append(b); nb[b].append(a)
        # 下唇 = 从下巴沿着网格“走”得到、又不绕到嘴里面去的那些顶点：只在嘴前面那层表面上（牙齿中心以前）、
        #   不到嘴角（嘴角上下唇是连着的）的范围里，从嘴缝下面 4 mm 往外漫。上唇和下唇在嘴缝处不相连，漫不过去。
        #   （按高度、法线去猜嘴缝那一圈重合的顶点会猜错几个，张嘴时嘴里拉出一排尖刺）
        front = lambda p: p.y < tc.y - 0.002 and abs(p.x - tc.x) < cx * 0.9 and p.z < Lz + 0.014 and p.z > Lz - 0.03
        # 漫的时候不越过嘴缝上面 1 mm：嘴缝中间上下唇内侧有几个点是连着的（威尔有 4 个），原来从那里漫进上唇，
        #   上唇正中间那块跟着下巴往下走，张嘴时正好挡住两颗上门牙
        flood_ok = lambda p: front(p) and p.z < Lz + 0.001
        reached = set(i for i, p in enumerate(W) if front(p) and p.z < Lz - 0.004 and abs(p.x - tc.x) < cx * 0.8) if flood else set()
        todo = list(reached)
        while todo:
            i = todo.pop()
            for j in nb[i]:
                if j not in reached and flood_ok(W[j]): reached.add(j); todo.append(j)
        if flood: log('MOUTH lower-lip flood: %d verts, %d above seam+3mm (should be ~0)' % (len(reached), sum(1 for i in reached if W[i].z > Lz + 0.003)))
        m = []
        for i, p in enumerate(W):
            ax = abs(p.x - tc.x)
            if not flood: sharp = smooth(Lz + 0.0015, Lz - 0.0015, p.z)   # 胡子：散的小块，按高度分
            elif front(p): sharp = 1.0 if i in reached else 0.0          # 嘴前面那层：上唇不动、下唇跟下巴走
            else: sharp = smooth(Lz + 0.004, Lz - 0.004, p.z)          # 嘴里面（口腔壁）和其余地方：上下渐变，拉开而不是撕开
            # 往嘴角走：慢慢换成上下渐变（嘴角是被拉开的，不是裂开）。原来到嘴角那一点突然换，嘴角撕出一个三角口子，里面的牙露出来像獠牙
            band = min(0.02, 0.0012 + max(0.0, ax - cx * 0.55) * 0.5)
            soft = smooth(Lz + band, Lz - band, p.z)
            b = smooth(cx * 0.55, cx * 1.05, ax)
            s = sharp * (1 - b) + soft * b
            m.append(s)
        return W, m

    def jaw_weight(p, s):
        ax = abs(p.x - tc.x)
        lat = 1.0 - 0.7 * smooth(cx + 0.008, cx + 0.05, ax)          # 下巴两侧也跟着走，越往外越少
        depth = smooth(piv.y + 0.012, piv.y - 0.03, p.y)               # 只有关节前面的
        neck = smooth(chinZ - 0.05, chinZ - 0.004, p.z)                # 下巴下面的脖子慢慢不动
        return s * lat * depth * neck

    # 牙齿按连通块分：整块在嘴缝下面的是下排牙（和舌头），整块跟下巴走；上排牙一个顶点都不动
    #   （按顶点高度切会把上门牙的下沿一起拉下去，张嘴时上排牙被拉成长条、两边像獠牙）
    lower_teeth = set()
    if True:
        for g in isl:
            cz = sum(Tw[i].z for i in g) / len(g)
            if cz < Lz: lower_teeth.update(g)
        log('MOUTH teeth islands', [(len(g), round(sum(Tw[i].z for i in g) / len(g), 4)) for g in isl], '-> lower', len(lower_teeth))

    def add_keys(o, teeth_mode=False, flood=True):
        if not o.data.shape_keys: o.shape_key_add(name='Basis', from_mix=False)
        inv = o.matrix_world.inverted().to_3x3()
        W, m = lower_mask(o, flood) if not teeth_mode else ([o.matrix_world @ v.co for v in o.data.vertices], None)
        kj = o.shape_key_add(name='jawOpen', from_mix=False)
        kw = o.shape_key_add(name='mouthWide', from_mix=False)
        kr = o.shape_key_add(name='mouthRound', from_mix=False)
        moved = 0
        for i, p in enumerate(W):
            if teeth_mode: wj = 1.0 if i in lower_teeth else 0.0
            else: wj = jaw_weight(p, m[i]) * (1.0 if flood else smooth(Lz - 0.012, Lz - 0.022, p.z))   # 胡子：八字胡长在上唇上，垂下来的两头也不跟下巴走；只有下巴上的胡子才走
            co = o.data.vertices[i].co
            lift = 0.0
            if teeth_mode and wj == 0.0:
                # 上排牙跟着张嘴往下垂一点（嘴唇松开时上门牙的下沿本来就在上唇下面 1–2 mm）：闭嘴不变，张嘴才露出来
                kj.data[i].co = co + inv @ Vector((0, 0, -UT_DROP)); moved += 1
                continue
            if not teeth_mode and m[i] < 0.5 and p.y < tc.y + 0.002:
                # 上唇跟着抬（发 a 的时候上唇会往上走），露出上排牙的下沿。原来只抬牙齿前面 4 mm 以外的那层、8 mm 高、3.2 mm，
                #   嘴唇内侧（贴着牙那层）不动，张嘴时上排牙还是全被挡住，只看见一个黑洞和两个嘴角的犬齿（像獠牙）
                ax = abs(p.x - tc.x)
                # 嘴前面那层（上下唇已经按网格分开了）：上唇一直抬到唇边。原来唇边那一排正好在嘴缝高度、按高度渐变只抬 1–2 mm，
                #   上面一排抬 6 mm，唇边被拉长垂下来，还是挡住门牙
                edge = 1.0 if (p.y < tc.y - 0.002 and ax < cx * 0.9 and p.z > Lz - 0.004) else smooth(Lz - 0.0004, Lz + 0.0004, p.z)
                lift = LIFT * smooth(Lz + 0.011, Lz + 0.0004, p.z) * edge * (1 - smooth(cx * 0.5, cx * 1.08, ax))
            drop = 0.0
            if not teeth_mode and flood and m[i] > 0.5 and p.y < tc.y + 0.002:
                # 下唇比下巴多往下翻一点，露出下排牙的上沿（下唇和下排牙一起转，原来下排牙一直藏在下唇后面）
                ax = abs(p.x - tc.x)
                drop = LL_DROP * m[i] * smooth(Lz - 0.013, Lz - 0.0006, p.z) * (1 - smooth(cx * 0.5, cx * 1.08, ax))
            if wj > 1e-4 or lift > 1e-5 or drop > 1e-5:
                d = (R @ (p - piv) + piv) - p
                kj.data[i].co = co + inv @ (d * wj + Vector((0, 0, lift - drop))); moved += 1
            if os.environ.get('RPM_DEBUG') and not teeth_mode and flood and abs(p.x - tc.x) < 0.0045 and abs(p.z - Lz) < 0.007:
                log('MOUTH dbg z %.4f y %.4f x %.4f  m %.2f wj %.2f lift %.4f drop %.4f' % (p.z, p.y, p.x, m[i], wj, lift, drop))
            if teeth_mode: continue
            # 嘴唇区：以嘴为中心、半径约一个牙宽的一圈
            dx, dz = p.x - tc.x, p.z - Lz
            lips = smooth(half * 2.1, half * 0.9, math.hypot(dx, dz * 1.6)) * smooth(tc.y - 0.004, lipY + 0.006, p.y)
            if not flood: lips *= 0.5   # 胡子跟着嘴唇动一半
            if lips > 1e-4:
                sgn = 1 if dx >= 0 else -1
                corner = smooth(half * 1.6, half * 0.2, math.hypot(abs(dx) - cx, dz * 1.4))
                dw = Vector((sgn * 0.0055 * corner, 0.0022 * corner, 0.0006 * corner)) * lips
                kw.data[i].co = co + inv @ dw
                dr = Vector((-dx * 0.28, -0.0042, -dz * 0.12)) * lips
                kr.data[i].co = co + inv @ dr
        return moved

    n = add_keys(head)
    nt = add_keys(tth, teeth_mode=True)
    nb = sum(add_keys(b, flood=False) for b in beards)
    log('MOUTH keys added: head %d verts move, teeth %d, beard %d' % (n, nt, nb))
    return True
