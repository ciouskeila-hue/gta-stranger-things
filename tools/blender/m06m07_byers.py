# m06m07_byers.py — 第二幕 m06 / m07 的拜尔斯家室内壳（灯墙版）
#   blender -b --factory-startup --python tools/blender/m06m07_byers.py -- web/assets/act2/m06/byers_m06.glb
# 不复制 build_byers.py：读它的源码，做几处有断言的替换，再接上本关的改动，一起执行（m02 的壳以后改了，这里跟着变）。
#   · 北墙（客厅）两个书架、沙发后的风景画搬走 —— 乔伊斯把整面墙腾出来贴字母、挂灯
#   · 北墙上半截墙纸切成 8 cm 网格（游戏里墙纸鼓起 / 波纹是顶点着色器在烘焙过的墙面上做的）
#   · 西墙近墙角：旧插座 + 被扯开的一块墙纸（露出灰泥和木条）
#   · 厨房后门（侧门）改成单独的门扇 back_leaf（合页在南侧门框，往外开），外墙东立面 + 侧廊（地台、廊柱、栏杆、顶棚）、
#     外露的砖烟囱；这些外面的东西用 *_e 材质（不和南立面合批，不进室内烘焙区）
#   · 不导出前门门扇（游戏里沿用 byers.glb 的 front_leaf）
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(HERE, 'build_byers.py'), encoding='utf-8').read()

def sub(old, new):
    global src
    n = src.count(old)
    assert n == 1, ('m06m07: pattern count %d' % n, old[:80])
    src = src.replace(old, new)

# 1. 书架、风景画搬走
sub("shelf_unit(0.12, 1.12, 0.01, 0.32, 1.95, 3)\n", "pass  # m06: 书架搬走\n")
sub("shelf_unit(3.78, 4.98, 0.01, 0.32, 1.95, 4)\n", "pass\n")
sub("poster('atlas', REG, oN, nN, 2.4, 1.62, 1.05, 0.66, 'art', off=0.03)\n", "pass  # m06: 风景画摘了\n")
sub("box('cab', 2.4 - 0.55, 2.4 + 0.55, 1.62 - 0.36, 1.62 + 0.36, 0.0, 0.03, s=0.6)\n", "pass\n")
# 2. 北墙网格墙纸
sub("lr_wall(oN, nN, 0, PX - PT)\n", "lr_wall_grid(oN, nN, 0, PX - PT)\n")
sub("def lr_wall(o, n, u0, u1, holes=(), v_top=H):", '''def lr_wall_grid(o, n, u0, u1, v_top=H, du=0.08, dv=0.08):
    plain_wall('wainscot', o, n, u0, u1, 0, WSC, off=0.012, uvf=uv_ws)
    nu = int(math.ceil((u1 - u0) / du)); nv = int(math.ceil((v_top - WSC) / dv))
    for i in range(nu):
        for j in range(nv):
            plain_wall('wallpaper', o, n, u0 + (u1 - u0) * i / nu, u0 + (u1 - u0) * (i + 1) / nu, WSC + (v_top - WSC) * j / nv, WSC + (v_top - WSC) * (j + 1) / nv, uvf=uv_wp)
    molding('trim', o, n, u0, u1, WSC - 0.02, K.CHAIR_PROF, off=0.012)
    molding('trim', o, n, u0, u1, 0, K.BASE_PROF, off=0.012)
    molding('trim', o, n, u0, u1, v_top - 0.05, [(0.0, 0.0), (0.03, 0.02), (0.03, 0.05), (0.0, 0.05)], off=0.0)

def lr_wall(o, n, u0, u1, holes=(), v_top=H):''')
# 3. 后门：去掉关着的门扇（改成单独物体，见下面）
a = src.index("# 后门（关着，上半九格玻璃，米白漆）")
b = src.index("# 砖烟囱：三面砖 + 顶到天花")
src = src[:a] + "# 后门门扇：m06m07 里单独建（back_leaf）\n" + src[b:]
# 4. 导出 / 预览换成本关的
a = src.index("tris = K.export(K.OUT, pivots={DL: V(5.0, 0, 6.0)})")
src = src[:a] + "M06_EXTRA()\n"

EXTRA = r'''
def M06_EXTRA():
    mat('clap_e', tex='clap', rough=0.7)
    mat('ext_e', color=(0.72, 0.70, 0.62), rough=0.6)
    mat('deck_e', tex='deck')
    mat('brick_e', tex='brick')
    mat('roof_e', color=(0.06, 0.055, 0.05), rough=0.85)
    mat('plaster', color=(0.50, 0.46, 0.39), rough=0.95)
    mat('lath', color=(0.30, 0.20, 0.11), rough=0.85)
    mat('wp_back', color=(0.74, 0.68, 0.54), rough=0.9)
    # ---- 西墙近墙角：旧插座（踢脚上方）+ 扯开的一块墙纸
    for (z, y) in ((0.55, 0.32),):
        p = wall_pt(oW, nW, uW(z), y, 0.012); dv = wall_dir(nW)
        K.obox('ceramic', p + nW * 0.004, [dv, V(0, 1, 0), nW], [0.036, 0.06, 0.004])
        for dy in (-0.022, 0.022):
            K.obox('black', p + nW * 0.009 + V(0, dy, 0), [dv, V(0, 1, 0), nW], [0.009, 0.004, 0.002])
        K.obox('ceramic', p + nW * 0.009, [dv, V(0, 1, 0), nW], [0.004, 0.004, 0.003])
    # 扯开的墙纸：锯齿口子 → 灰泥；中间灰泥也掉了一块，露出黑缝和三根木条；口子边上翘起的纸边
    rng2 = np.random.default_rng(76)
    cz, cy = 0.62, 1.45
    def jag(N, r0, k, amp):
        out = []
        for i in range(N):
            a = i / N * 2 * math.pi
            rr = r0 * (1 + amp * rng2.standard_normal()) * (1.2 if math.sin(a) > 0.2 else 1.0)
            out.append((cz + math.cos(a) * rr * k, cy + math.sin(a) * rr))
        return out
    def fan(m, ring, off, c=None):
        ctr = wall_pt(oW, nW, uW(c[0] if c else cz), c[1] if c else cy, off); n = len(ring)
        for i in range(n):
            z0, y0 = ring[i]; z1, y1 = ring[(i + 1) % n]
            face(m, [ctr, wall_pt(oW, nW, uW(z0), y0, off), wall_pt(oW, nW, uW(z1), y1, off)], n=nW)
    ring = jag(26, 0.23, 1.3, 0.09)
    fan('plaster', ring, 0.003)
    inner = [(cz - 0.04 + (z - cz) * 0.42, cy + 0.02 + (y - cy) * 0.5) for (z, y) in jag(16, 0.23, 1.3, 0.16)]
    fan('black', inner, 0.0036, (cz - 0.04, cy + 0.02))
    for yy in (1.39, 1.45, 1.51):
        p0 = wall_pt(oW, nW, uW(cz - 0.17), yy, 0.0036); p1 = wall_pt(oW, nW, uW(cz + 0.11), yy + 0.032, 0.0075)
        box('lath', min(p0[0], p1[0]), max(p0[0], p1[0]), yy, yy + 0.032, min(p0[2], p1[2]), max(p0[2], p1[2]))
    for k, i0 in enumerate((1, 5, 9, 13, 17, 22)):
        z0, y0 = ring[i0]; z1, y1 = ring[(i0 + 2) % len(ring)]
        zm, ym = (z0 + z1) / 2, (y0 + y1) / 2
        dz, dy = zm - cz, ym - cy; L = math.hypot(dz, dy)
        tip = (zm - dz / L * 0.045, ym - dy / L * 0.045)
        q = [wall_pt(oW, nW, uW(z0), y0, 0.0045), wall_pt(oW, nW, uW(z1), y1, 0.0045), wall_pt(oW, nW, uW(tip[0]), tip[1], 0.012 + 0.01 * (k % 3))]
        face('wp_back', q, n=nW)
    # ---- 侧门（厨房东墙后门）门扇：合页在 z = 4.4、x = 9.09；门扇沿本地 −z 伸 0.85，厚 0.04（x ∈ [−0.04, 0]）
    BL = 'back_leaf'
    def lb(m, x0, x1, y0, y1, z0, z1): box(m, x0, x1, y0, y1, z0, z1, s=0.5, obj=BL)
    W0, W1 = -0.85, -0.01; LY = BDOOR[2] - 0.01
    for (y0, y1) in ((0.0, 0.14), (0.95, 1.06), (LY - 0.11, LY)): lb('paint_w', -0.04, 0.0, y0, y1, W0, W1)
    for (z0, z1) in ((W0, W0 + 0.11), (W1 - 0.11, W1)): lb('paint_w', -0.04, 0.0, 0.0, LY, z0, z1)
    lb('paint_w', -0.032, -0.008, 0.14, 0.95, W0 + 0.11, W1 - 0.11)
    for (z0, z1) in ((W0 + 0.2, W0 + 0.36), (W1 - 0.36, W1 - 0.2)):
        lb('paint_w', -0.044, 0.004, 0.24, 0.85, z0, z1)
    gz0, gz1, gy0, gy1 = W0 + 0.11, W1 - 0.11, 1.06, LY - 0.11
    lb('iglass', -0.024, -0.016, gy0, gy1, gz0, gz1)
    for k in (1, 2):
        zz = gz0 + (gz1 - gz0) * k / 3; yy = gy0 + (gy1 - gy0) * k / 3
        lb('paint_w', -0.036, -0.004, gy0, gy1, zz - 0.012, zz + 0.012)
        lb('paint_w', -0.036, -0.004, yy - 0.012, yy + 0.012, gz0, gz1)
    for sx in (-1, 1):
        xa = 0.0 if sx > 0 else -0.04
        cyl('brass', V(xa, 1.0, W0 + 0.07), V(xa + sx * 0.012, 1.0, W0 + 0.07), 0.03, seg=14, obj=BL)
        cyl('brass', V(xa + sx * 0.012, 1.0, W0 + 0.07), V(xa + sx * 0.06, 1.0, W0 + 0.07), 0.024, r1=0.026, seg=14, obj=BL)
    for yy in (0.25, 1.75): cyl('brass', V(-0.02, yy, -0.004), V(-0.02, yy + 0.1, -0.004), 0.008, seg=8, obj=BL)
    # 门闩（门框外侧的老式插销）
    box('brass', 9.2, 9.215, 1.12, 1.2, BDOOR[0] - 0.06, BDOOR[0] - 0.02)
    # ---- 东立面（外墙面 x = 9.2）：护墙板 + 门洞贴脸 + 墙角板 + 檐口；外露的砖烟囱
    EY2 = 2.75
    holes = [(-BDOOR[1], -BDOOR[0], 0, BDOOR[2])]           # u = −z
    for (u0, u1, v0, v1) in K.rect_sub((-6.2, 0.2, 0, EY2), holes):
        face('clap_e', [V(9.2, v0, -u0), V(9.2, v0, -u1), V(9.2, v1, -u1), V(9.2, v1, -u0)], n=V(1, 0, 0), s=1.2)
    for z in (BDOOR[0] - 0.09, BDOOR[1]): box('ext_e', 9.2, 9.225, 0, BDOOR[2] + 0.09, z, z + 0.09)
    box('ext_e', 9.2, 9.225, BDOOR[2], BDOOR[2] + 0.09, BDOOR[0] - 0.09, BDOOR[1] + 0.09)
    box('ext_e', 9.2, 9.26, -0.02, 0.0, BDOOR[0], BDOOR[1])                         # 门槛
    for z in (-0.2, 6.2 - 0.12): box('ext_e', 9.2, 9.23, 0, EY2, z, z + 0.12)
    box('ext_e', 9.2, 9.5, EY2 - 0.02, EY2 + 0.16, -0.3, 6.3)
    face('ext_e', [V(9.2, EY2 - 0.02, -0.3), V(9.5, EY2 - 0.02, -0.3), V(9.5, EY2 - 0.02, 6.3), V(9.2, EY2 - 0.02, 6.3)], n=V(0, -1, 0))
    for k in range(5):     # 屋面：向外倾的一截沥青瓦（只看得见檐口那一段）
        x0 = 9.2 - k * 0.5; y0 = EY2 + 0.16 + k * 0.28
        face('roof_e', [V(x0 + 0.35, y0, -0.35), V(x0 + 0.35, y0, 6.35), V(x0 - 0.15, y0 + 0.28, 6.35), V(x0 - 0.15, y0 + 0.28, -0.35)], n=V(0.5, 1, 0))
    box('brick_e', 9.2, 9.72, 0, 4.3, 4.85, 5.85, skip=('-x',), s=1.0)
    box('brick_e', 9.15, 9.78, 4.3, 4.42, 4.8, 5.9, s=1.0)
    # ---- 侧廊：木地台 x ∈ [9.2, 11.5] z ∈ [2.25, 4.78]，两根廊柱、栏杆（东侧中间留台阶口）、顶棚
    QX0, QX1, QZ0, QZ1 = 9.2, 11.5, 2.25, 4.78
    box('deck_e', QX0, QX1, -0.02, 0.0, QZ0, QZ1, s=1.4)
    for k in range(int((QX1 - QX0) / 0.14)): box('deck_e', QX0 + k * 0.14 + 0.135, QX0 + k * 0.14 + 0.14, -0.002, 0.0, QZ0, QZ1)
    for k in range(2): box('deck_e', QX1 + k * 0.28, QX1 + (k + 1) * 0.28, -0.02, -0.02 - 0.06 * (k + 1) + 0.04, 3.1, 3.95)
    POSTS = [(11.38, 2.37), (11.38, 4.66)]
    for (x, z) in POSTS:
        box('ext_e', x - 0.07, x + 0.07, 0, 2.5, z - 0.07, z + 0.07, s=0.6)
        box('ext_e', x - 0.1, x + 0.1, 0, 0.12, z - 0.1, z + 0.1)
    for (x, z) in ((11.38, 3.1), (11.38, 3.95)): box('ext_e', x - 0.05, x + 0.05, 0, 1.0, z - 0.05, z + 0.05)
    def rail_z(x, z0, z1):
        box('ext_e', x - 0.03, x + 0.03, 0.86, 0.92, z0, z1); box('ext_e', x - 0.03, x + 0.03, 0.08, 0.12, z0, z1)
        n2 = max(1, int((z1 - z0) / 0.12))
        for k in range(1, n2): z = z0 + k * (z1 - z0) / n2; box('ext_e', x - 0.015, x + 0.015, 0.12, 0.86, z - 0.018, z + 0.018)
    def rail_x(z, x0, x1):
        box('ext_e', x0, x1, 0.86, 0.92, z - 0.03, z + 0.03); box('ext_e', x0, x1, 0.08, 0.12, z - 0.03, z + 0.03)
        n2 = max(1, int((x1 - x0) / 0.12))
        for k in range(1, n2): x = x0 + k * (x1 - x0) / n2; box('ext_e', x - 0.018, x + 0.018, 0.12, 0.86, z - 0.015, z + 0.015)
    rail_z(11.38, 2.44, 3.05); rail_z(11.38, 4.0, 4.59); rail_x(2.37, 9.22, 11.31)
    box('ext_e', QX0, QX1 + 0.1, 2.5, 2.62, QZ0 - 0.06, QZ0 + 0.06); box('ext_e', 11.3, 11.46, 2.5, 2.62, QZ0 - 0.06, QZ1 + 0.06)
    face('ext_e', [V(QX0, 2.5, QZ0 - 0.06), V(QX1 + 0.1, 2.5, QZ0 - 0.06), V(QX1 + 0.1, 2.5, QZ1 + 0.06), V(QX0, 2.5, QZ1 + 0.06)], n=V(0, -1, 0))
    face('roof_e', [V(QX0, 2.66, QZ0 - 0.1), V(QX1 + 0.18, 2.52, QZ0 - 0.1), V(QX1 + 0.18, 2.52, QZ1 + 0.1), V(QX0, 2.66, QZ1 + 0.1)], n=V(0.1, 1, 0))
    # 侧廊上：一张旧藤椅的木框、一只装空瓶的木箱、门边一块棕色门垫、晾在栏杆上的一条毛巾
    ybox('deck_e', 10.9, 2.75, 0.35, 0.44, 0.42, 0.40, 0.44)
    for (x, z) in ((10.72, 2.58), (11.08, 2.62), (10.7, 2.93), (11.06, 2.97)): box('deck_e', x - 0.02, x + 0.02, 0, 0.4, z - 0.02, z + 0.02)
    ybox('deck_e', 10.98, 2.6, 0.35, 0.44, 0.04, 0.44, 0.9)
    box('deck_e', 9.4, 9.82, 0.0, 0.26, 2.45, 2.75)
    box('red', 9.25, 9.85, 0.0, 0.012, BDOOR[0] + 0.05, BDOOR[1] - 0.05)
    box('blue', 11.36, 11.4, 0.5, 0.92, 2.6, 2.9)
    tris = K.export(K.OUT, pivots={'back_leaf': V(9.09, 0, 4.4)})
'''
src = src.replace("import shellkit as K\n", "import shellkit as K\n" + "", 1)
src += "\n"
code = src.replace("M06_EXTRA()\n", EXTRA + "\nM06_EXTRA()\n")
g = {'__name__': '__main__', '__file__': os.path.join(HERE, 'build_byers.py')}
exec(compile(code, 'm06m07_byers(build_byers)', 'exec'), g)
