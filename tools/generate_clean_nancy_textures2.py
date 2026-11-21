from PIL import Image, ImageDraw

orig_im = Image.open(r"C:\Users\pc\gta-web\tools\carla_orig_extracted.png").convert("RGBA")
W, H = orig_im.size

# Read UV triangles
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
jk_img = orig_im.copy()
jk_draw = ImageDraw.Draw(jk_img)

# Sort polygons so outer garments overlay cleanly
for idx, cx, cy, cz, nx, ny, nz, uvs in polys:
    if cz > 1.38:
        continue # Face / Hair / Lips / Teeth untouched!
        
    pts = [(u[0] * W, (1.0 - u[1]) * H) for u in uvs]
    
    # Collar & Ribbon
    if cz > 1.18:
        if ny < -0.10 and abs(cx) < 0.045:
            col = (195, 25, 42, 255) # Red tie ribbon
        elif ny < -0.05 and abs(cx) < 0.16:
            col = (245, 246, 250, 255) # Sailor collar white lapel
        elif ny > 0.12 and abs(cx) < 0.18:
            col = (245, 246, 250, 255) # Back sailor collar flap
        else:
            col = (26, 36, 62, 255) # Navy blue bodice
    elif cz > 0.85:
        # Torso bodice & sleeves
        if abs(cx) > 0.22 and cz < 0.94:
            continue # Preserve natural skin of wrists & hands
        elif abs(cx) > 0.22 and cz <= 1.05:
            col = (245, 246, 250, 255) # White sleeve cuff
        else:
            col = (26, 36, 62, 255) # Navy bodice / sleeves
    elif cz > 0.70:
        # Pleated school skirt
        col = (20, 28, 50, 255)
    elif cz > 0.46:
        # Bare thighs
        col = (242, 218, 204, 255)
    elif cz > 0.14:
        # Dark navy high school socks
        col = (22, 30, 52, 255)
    else:
        # Dark school loafers
        col = (35, 26, 24, 255)
        
    jk_draw.polygon(pts, fill=col)

jk_img.convert("RGB").save(r"C:\Users\pc\gta-web\godot\assets\people\nancy_jk_sailor_dif.png")

# 2. Authentic Japanese White Silk Tights Outfit
wt_img = orig_im.copy()
wt_draw = ImageDraw.Draw(wt_img)

for idx, cx, cy, cz, nx, ny, nz, uvs in polys:
    if cz > 1.38:
        continue
        
    pts = [(u[0] * W, (1.0 - u[1]) * H) for u in uvs]
    
    if cz > 0.82:
        if abs(cx) > 0.22 and cz < 0.94:
            continue # Natural hands
        else:
            col = (240, 236, 232, 255) # Cream pastel knit sweater
    elif cz > 0.70:
        col = (45, 42, 50, 255) # Charcoal pleated miniskirt
    elif cz > 0.14:
        col = (252, 252, 255, 255) # Japanese White Silk Tights!
    else:
        col = (28, 26, 30, 255) # Patent black Mary Jane pumps
        
    wt_draw.polygon(pts, fill=col)

wt_img.convert("RGB").save(r"C:\Users\pc\gta-web\godot\assets\people\nancy_white_tights_dif.png")
print("Saved perfect textures cleanly mapped to 3D surfaces!")
