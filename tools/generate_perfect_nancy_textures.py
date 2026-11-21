from PIL import Image, ImageDraw

orig_im = Image.open(r"C:\Users\pc\gta-web\godot\assets\people\nancy_rp_carla_rigged_001_dif.jpg").convert("RGBA")
W, H = orig_im.size

polys = []
with open(r"C:\Users\pc\gta-web\tools\nancy_detailed_polys.txt", "r") as f:
    for line in f:
        toks = line.strip().split()
        if len(toks) < 8: continue
        idx = int(toks[0])
        cx, cy, cz = float(toks[1]), float(toks[2]), float(toks[3])
        nx, ny, nz = float(toks[4]), float(toks[5]), float(toks[6])
        uvs = [list(map(float, p.split(','))) for p in toks[7:]]
        polys.append((idx, cx, cy, cz, nx, ny, nz, uvs))

# 1. Authentic Japanese JK Sailor Uniform
# Head & Face: cz > 1.38 (DO NOT TOUCH)
# Sailor collar & Red tie: cz between 1.20 and 1.38
#   Front (ny < -0.15): Red bow tie (abs(cx) < 0.045), white collar (0.045 <= abs(cx) < 0.16)
#   Back (ny > 0.15): Classic square white sailor collar flap down to cz = 1.15
# Sailor Navy Bodice: cz between 0.85 and 1.20 (Navy Blue #1A243D)
# Sailor Pleated Skirt: cz between 0.70 and 0.85 (Dark Navy #161E34)
# Bare Legs / Thighs: cz between 0.46 and 0.70 (Natural Pale Skin #F3DDD0)
# Dark Navy Sailor Socks: cz between 0.13 and 0.46 (Dark Navy #182238)
# Loafers / Shoes: cz <= 0.13 (Dark Brown / Black Leather #251C1A)
# Arms (abs(cx) > 0.20 and cz > 0.85):
#   Upper sleeve (cz > 1.05): Navy Blue
#   Sleeve white band / cuff (0.94 < cz <= 1.05): White
#   Forearms & hands (cz <= 0.94): Natural Skin Tone

jk_img = orig_im.copy()
jk_draw = ImageDraw.Draw(jk_img)

for idx, cx, cy, cz, nx, ny, nz, uvs in polys:
    pts = [(u[0] * W, (1.0 - u[1]) * H) for u in uvs]
    if cz > 1.38:
        continue # Face / Hair untouched
    elif cz > 1.18:
        # Collar and upper chest
        if ny < -0.12 and abs(cx) < 0.045:
            jk_draw.polygon(pts, fill=(185, 25, 42, 255)) # Red tie
        elif ny < -0.05 and abs(cx) < 0.16:
            jk_draw.polygon(pts, fill=(245, 246, 250, 255)) # Front white collar
        elif ny > 0.15 and abs(cx) < 0.18 and cz > 1.12:
            jk_draw.polygon(pts, fill=(245, 246, 250, 255)) # Back sailor flap
        else:
            jk_draw.polygon(pts, fill=(26, 36, 62, 255)) # Navy bodice
    elif cz > 0.85:
        # Bodice or sleeves
        if abs(cx) > 0.22: # Arms
            if cz > 1.05:
                jk_draw.polygon(pts, fill=(26, 36, 62, 255))
            elif cz > 0.94:
                jk_draw.polygon(pts, fill=(245, 246, 250, 255)) # White cuff
            else:
                jk_draw.polygon(pts, fill=(244, 222, 208, 255)) # Hand skin
        else:
            jk_draw.polygon(pts, fill=(26, 36, 62, 255)) # Navy bodice
    elif cz > 0.70:
        # Pleated school skirt
        jk_draw.polygon(pts, fill=(20, 28, 50, 255))
    elif cz > 0.46:
        # Bare thighs
        jk_draw.polygon(pts, fill=(244, 222, 208, 255))
    elif cz > 0.13:
        # Navy high socks
        jk_draw.polygon(pts, fill=(22, 30, 52, 255))
    else:
        # School loafers
        jk_draw.polygon(pts, fill=(35, 26, 24, 255))

jk_img.convert("RGB").save(r"C:\Users\pc\gta-web\godot\assets\people\nancy_jk_sailor_dif.png")
print("Saved perfect nancy_jk_sailor_dif.png")

# 2. Authentic Japanese White Silk Tights Outfit:
# Head/Face: cz > 1.38 untouched
# Upper body (cz > 0.82): Elegant cream pastel knit sweater / top (#EEEAE6)
# Skirt (0.70 < cz <= 0.82): Dark charcoal chic pleated miniskirt (#2D2A32)
# Tights (0.13 < cz <= 0.70): Japanese Pure White Silk Tights (#FBFBFE)
# Shoes (cz <= 0.13): Glossy black Mary Jane pumps (#1C1A1E)

wt_img = orig_im.copy()
wt_draw = ImageDraw.Draw(wt_img)

for idx, cx, cy, cz, nx, ny, nz, uvs in polys:
    pts = [(u[0] * W, (1.0 - u[1]) * H) for u in uvs]
    if cz > 1.38:
        continue
    elif cz > 0.82:
        if abs(cx) > 0.22 and cz < 0.92:
            wt_draw.polygon(pts, fill=(244, 222, 208, 255)) # Bare hands
        else:
            wt_draw.polygon(pts, fill=(238, 234, 230, 255)) # Cream sweater
    elif cz > 0.70:
        wt_draw.polygon(pts, fill=(45, 42, 50, 255)) # Miniskirt
    elif cz > 0.13:
        wt_draw.polygon(pts, fill=(252, 252, 255, 255)) # White Silk Tights!
    else:
        wt_draw.polygon(pts, fill=(28, 26, 30, 255)) # Black shoes

wt_img.convert("RGB").save(r"C:\Users\pc\gta-web\godot\assets\people\nancy_white_tights_dif.png")
print("Saved perfect nancy_white_tights_dif.png")
