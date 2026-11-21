from PIL import Image, ImageDraw

orig_im = Image.open(r"C:\Users\pc\gta-web\godot\assets\people\nancy_rp_carla_rigged_001_dif.jpg").convert("RGBA")
W, H = orig_im.size

polys = []
with open(r"C:\Users\pc\gta-web\tools\nancy_anatomical_polys.txt", "r") as f:
    for line in f:
        toks = line.strip().split()
        if len(toks) < 9: continue
        idx = int(toks[0])
        part = toks[1]
        cx, cy, cz = float(toks[2]), float(toks[3]), float(toks[4])
        nx, ny, nz = float(toks[5]), float(toks[6]), float(toks[7])
        uvs = [list(map(float, p.split(','))) for p in toks[8:]]
        polys.append((part, cx, cy, cz, nx, ny, nz, uvs))

print("Total anatomical polys:", len(polys))

# 1. Authentic Japanese JK Sailor Uniform:
# - Head/Face: DO NOT TOUCH (100% original Carla/Nancy)
# - Neck/Collar:
#   * Front neck / upper chest (ny < -0.1 and cz > 1.25): Sailor collar (Pure White #F4F5F8)
#   * Center chest ribbon (abs(cx) < 0.035 and 1.15 < cz < 1.30 and ny < -0.1): Crimson Red (#B51A2B)
# - Torso (spine / pelvis / upper arm):
#   * Navy Blue sailor bodice (#1A243D)
#   * Sailor cuffs on sleeves (cz < 0.95 on arms): White band with navy trim
# - Skirt (cz between 0.72 and 0.88, pelvis/thigh upper):
#   * Classic pleated Japanese school navy skirt (#162035)
# - Bare Legs / Thighs (thigh, 0.46 < cz < 0.72):
#   * Natural pale skin (#F3DDD0)
# - High Navy Sailor Socks (calf / shin / lower leg, 0.13 < cz <= 0.46):
#   * Deep navy sailor socks (#182238)
# - Loafers (foot, cz <= 0.13):
#   * Classic dark leather loafers (#251C1A)

jk_img = orig_im.copy()
jk_draw = ImageDraw.Draw(jk_img)

for part, cx, cy, cz, nx, ny, nz, uvs in polys:
    pts = [(u[0] * W, (1.0 - u[1]) * H) for u in uvs]
    
    if part == 'head':
        continue # Preserve face, eyes, hair, lips perfectly!
    elif part == 'neck':
        if cz > 1.38:
            continue # Upper neck connects to chin
        # Sailor collar
        if ny < -0.1 and abs(cx) < 0.04:
            jk_draw.polygon(pts, fill=(185, 25, 42, 255)) # Red tie knot
        else:
            jk_draw.polygon(pts, fill=(245, 246, 250, 255)) # Sailor collar white
    elif part in ('spine', 'pelvis'):
        if cz > 1.22 and ny < -0.15:
            # Front sailor bib / collar / tie
            if abs(cx) < 0.045:
                jk_draw.polygon(pts, fill=(185, 25, 42, 255)) # Red tie
            else:
                jk_draw.polygon(pts, fill=(245, 246, 250, 255)) # White collar
        elif cz > 0.86:
            # Sailor navy bodice
            jk_draw.polygon(pts, fill=(26, 36, 62, 255))
        else:
            # Pleated school skirt
            jk_draw.polygon(pts, fill=(20, 28, 50, 255))
    elif part == 'arm':
        if cz > 1.05:
            # Upper sleeve navy
            jk_draw.polygon(pts, fill=(26, 36, 62, 255))
        elif cz > 0.92:
            # Sailor cuff white band
            jk_draw.polygon(pts, fill=(245, 246, 250, 255))
        else:
            # Forearm / hand natural skin
            jk_draw.polygon(pts, fill=(242, 220, 205, 255))
    elif part == 'thigh':
        if cz > 0.72:
            # Under skirt / hem
            jk_draw.polygon(pts, fill=(20, 28, 50, 255))
        else:
            # Bare thigh skin
            jk_draw.polygon(pts, fill=(244, 222, 208, 255))
    elif part == 'calf':
        if cz > 0.48:
            # Upper calf bare skin
            jk_draw.polygon(pts, fill=(244, 222, 208, 255))
        else:
            # Dark navy high socks
            jk_draw.polygon(pts, fill=(22, 30, 52, 255))
    elif part == 'foot':
        # Dark school loafers
        jk_draw.polygon(pts, fill=(35, 26, 24, 255))
    else:
        # Default fallback
        if cz > 0.85:
            jk_draw.polygon(pts, fill=(26, 36, 62, 255))
        elif cz > 0.15:
            jk_draw.polygon(pts, fill=(244, 222, 208, 255))
        else:
            jk_draw.polygon(pts, fill=(35, 26, 24, 255))

jk_img.convert("RGB").save(r"C:\Users\pc\gta-web\godot\assets\people\nancy_jk_sailor_dif.png")
print("Saved authentic nancy_jk_sailor_dif.png!")

# 2. Authentic Japanese White Silk Tights Outfit:
# - Head/Face: DO NOT TOUCH
# - Upper body (spine, neck, arm):
#   * Chic knit pastel cream cardigan / blouse (#EDE8E4)
#   * Gold accent buttons (#D4AF37)
# - Mid-body: Elegant pleated mini skirt / shorts (#3C3B44)
# - Legs (thigh, calf, lower legs):
#   * High-denier Japanese White Silk Tights (#FBFBFE) with subtle pearl sheen
# - Feet (foot):
#   * Glossy patent black Mary Jane platform shoes (#1E1C20)

wt_img = orig_im.copy()
wt_draw = ImageDraw.Draw(wt_img)

for part, cx, cy, cz, nx, ny, nz, uvs in polys:
    pts = [(u[0] * W, (1.0 - u[1]) * H) for u in uvs]
    
    if part == 'head':
        continue # Preserve face, eyes, hair perfectly!
    elif part in ('neck', 'spine'):
        if cz > 1.38:
            continue
        elif cz > 0.84:
            # Chic cream sweater / top
            wt_draw.polygon(pts, fill=(238, 234, 230, 255))
        else:
            # Dark stylish skirt
            wt_draw.polygon(pts, fill=(45, 42, 50, 255))
    elif part == 'pelvis':
        # Dark stylish pleated skirt
        wt_draw.polygon(pts, fill=(45, 42, 50, 255))
    elif part == 'arm':
        # Matching long cream sleeves
        wt_draw.polygon(pts, fill=(238, 234, 230, 255))
    elif part in ('thigh', 'calf'):
        # Pure White Silk Tights!
        wt_draw.polygon(pts, fill=(252, 252, 255, 255))
    elif part == 'foot':
        # Glossy black Mary Jane shoes
        wt_draw.polygon(pts, fill=(28, 26, 30, 255))
    else:
        if cz > 0.84:
            wt_draw.polygon(pts, fill=(238, 234, 230, 255))
        elif cz > 0.14:
            wt_draw.polygon(pts, fill=(252, 252, 255, 255))
        else:
            wt_draw.polygon(pts, fill=(28, 26, 30, 255))

wt_img.convert("RGB").save(r"C:\Users\pc\gta-web\godot\assets\people\nancy_white_tights_dif.png")
print("Saved authentic nancy_white_tights_dif.png!")
