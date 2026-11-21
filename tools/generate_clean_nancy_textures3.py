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

# Helper to check if a triangle is in the upper head/face/hands zones
def is_protected_uv(pts):
    # Check if all points are inside known face/head/hand islands:
    # Face & ears:
    # Top face: X > 550, Y < 240
    # Hair: X in [160, 390], Y in [100, 300]
    # Right Hand: X in [370, 590], Y in [50, 230]
    # Left Hand: X in [810, 990], Y in [30, 230]
    # Teeth: X in [300, 440], Y in [600, 740]
    # Neck/chin: X in [560, 750], Y in [10, 240]
    for px, py in pts:
        if py < 250:
            if px > 360: # Face, neck, chin, both hands
                return True
            if 160 <= px <= 390 and 90 <= py <= 300: # Hair
                return True
            if px < 210 and py < 160: # Upper neck / ear
                return True
        if 590 <= py <= 740 and 290 <= px <= 440: # Teeth
            return True
    return False

# 1. Authentic Japanese JK Sailor Uniform
jk_img = orig_im.copy()
jk_draw = ImageDraw.Draw(jk_img)

for idx, cx, cy, cz, nx, ny, nz, uvs in polys:
    pts = [(u[0] * W, (1.0 - u[1]) * H) for u in uvs]
    
    if cz > 1.38 or is_protected_uv(pts):
        continue # 100% preserve face, hair, lips, teeth, hands!
        
    # Torso / Skirt / Legs
    if cz > 1.18:
        # Collar and red tie
        if ny < -0.10 and abs(cx) < 0.045:
            col = (195, 25, 42, 255) # Red bow ribbon
        elif ny < -0.05 and abs(cx) < 0.16:
            col = (245, 246, 250, 255) # White collar lapel
        elif ny > 0.12 and abs(cx) < 0.18:
            col = (245, 246, 250, 255) # White back sailor flap
        else:
            col = (26, 36, 62, 255) # Navy blue bodice
    elif cz > 0.85:
        # Navy bodice
        col = (26, 36, 62, 255)
    elif cz > 0.70:
        # Pleated school skirt
        col = (20, 28, 50, 255)
    elif cz > 0.46:
        # Bare thighs
        col = (242, 218, 204, 255)
    elif cz > 0.14:
        # Navy high socks
        col = (22, 30, 52, 255)
    else:
        # Loafers
        col = (35, 26, 24, 255)
        
    jk_draw.polygon(pts, fill=col)

jk_img.convert("RGB").save(r"C:\Users\pc\gta-web\godot\assets\people\nancy_jk_sailor_dif.png")

# 2. Authentic Japanese White Silk Tights Outfit
wt_img = orig_im.copy()
wt_draw = ImageDraw.Draw(wt_img)

for idx, cx, cy, cz, nx, ny, nz, uvs in polys:
    pts = [(u[0] * W, (1.0 - u[1]) * H) for u in uvs]
    
    if cz > 1.38 or is_protected_uv(pts):
        continue
        
    if cz > 0.82:
        col = (240, 236, 232, 255) # Cream sweater blouse
    elif cz > 0.70:
        col = (45, 42, 50, 255) # Charcoal pleated miniskirt
    elif cz > 0.14:
        col = (252, 252, 255, 255) # Japanese White Silk Tights!
    else:
        col = (28, 26, 30, 255) # Patent black Mary Janes
        
    wt_draw.polygon(pts, fill=col)

wt_img.convert("RGB").save(r"C:\Users\pc\gta-web\godot\assets\people\nancy_white_tights_dif.png")
print("Saved perfect textures with hands protected!")
