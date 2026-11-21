import numpy as np
from PIL import Image, ImageDraw

# Load original extracted texture
orig = Image.open(r"C:\Users\pc\gta-web\tools\carla_orig_extracted.png").convert("RGBA")
W, H = orig.size

# Read all 3D mesh polygons with their 3D coordinates and UVs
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
# Let's paint cleanly:
# ONLY modify polygons below the neck (cz <= 1.38)!
# Face, ears, hair, eyes, teeth, lips remain 100% original high-res Carla/Nancy!

jk_img = orig.copy()
jk_draw = ImageDraw.Draw(jk_img)

# Sort polygons back-to-front or by size
for idx, cx, cy, cz, nx, ny, nz, uvs in polys:
    if cz > 1.38:
        continue # 100% preserved face / hair
    
    pts = [(u[0] * W, (1.0 - u[1]) * H) for u in uvs]
    
    # 3D anatomy determines exact garment part:
    if cz > 1.20:
        # Sailor collar & Ribbon tie
        if ny < -0.12 and abs(cx) < 0.045:
            # Red sailor scarf / ribbon
            col = (195, 25, 42, 255)
        elif ny < -0.05 and abs(cx) < 0.18:
            # White sailor collar lapel
            col = (248, 248, 252, 255)
        elif ny > 0.12 and abs(cx) < 0.18:
            # Back sailor collar square flap
            col = (248, 248, 252, 255)
        else:
            col = (26, 36, 62, 255) # Navy bodice
    elif cz > 0.85:
        # Torso & Arms
        if abs(cx) > 0.22:
            # Arm
            if cz > 1.05:
                col = (26, 36, 62, 255) # Navy sleeve
            elif cz > 0.94:
                col = (248, 248, 252, 255) # White cuff
            else:
                col = (242, 218, 204, 255) # Bare wrist & hands
        else:
            col = (26, 36, 62, 255) # Navy sailor bodice
    elif cz > 0.70:
        # Japanese pleated school skirt
        col = (20, 28, 48, 255)
    elif cz > 0.46:
        # Bare thighs (Zettai Ryouiki)
        col = (242, 218, 204, 255)
    elif cz > 0.14:
        # High dark navy sailor socks
        col = (22, 30, 52, 255)
    else:
        # Classic school loafers
        col = (35, 26, 24, 255)
        
    jk_draw.polygon(pts, fill=col)

jk_img.convert("RGB").save(r"C:\Users\pc\gta-web\godot\assets\people\nancy_jk_sailor_dif.png")
print("Saved nancy_jk_sailor_dif.png")

# 2. Authentic Japanese White Silk Tights Outfit
wt_img = orig.copy()
wt_draw = ImageDraw.Draw(wt_img)

for idx, cx, cy, cz, nx, ny, nz, uvs in polys:
    if cz > 1.38:
        continue
        
    pts = [(u[0] * W, (1.0 - u[1]) * H) for u in uvs]
    
    if cz > 0.82:
        if abs(cx) > 0.22 and cz < 0.94:
            col = (242, 218, 204, 255) # Bare hands
        else:
            # Elegant cream sweater blouse
            col = (238, 235, 230, 255)
    elif cz > 0.70:
        # Stylish dark charcoal pleated miniskirt
        col = (45, 42, 50, 255)
    elif cz > 0.14:
        # Pristine Japanese White Silk Tights!
        col = (252, 252, 255, 255)
    else:
        # Patent black Mary Jane shoes
        col = (28, 26, 30, 255)
        
    wt_draw.polygon(pts, fill=col)

wt_img.convert("RGB").save(r"C:\Users\pc\gta-web\godot\assets\people\nancy_white_tights_dif.png")
print("Saved nancy_white_tights_dif.png")
