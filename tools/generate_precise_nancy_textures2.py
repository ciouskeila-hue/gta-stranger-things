from PIL import Image, ImageDraw

orig_im = Image.open(r"C:\Users\pc\gta-web\godot\assets\people\nancy_rp_carla_rigged_001_dif.jpg").convert("RGBA")
W, H = orig_im.size

# Read UV triangles
triangles = []
with open(r"C:\Users\pc\gta-web\tools\nancy_uv_map.txt", "r") as f:
    for line in f:
        tokens = line.strip().split()
        if len(tokens) < 4:
            continue
        cz = float(tokens[1])
        cx = float(tokens[2])
        uv_pairs = [list(map(float, p.split(','))) for p in tokens[3:]]
        pts = [(u * W, (1.0 - v) * H) for u, v in uv_pairs]
        triangles.append((cz, cx, pts))

# 1. JK Sailor Uniform:
# - Head & Hair: cz > 1.40 (DO NOT TOUCH)
# - Sailor Collar & Tie: cz between 1.22 and 1.40
# - Navy Sailor Bodice: cz between 0.95 and 1.22
# - Navy Pleated Skirt: cz between 0.78 and 0.95
# - Thighs (bare skin): cz between 0.48 and 0.78
# - High Navy Sailor Socks: cz between 0.14 and 0.48
# - Brown / Black Loafers: cz <= 0.14
jk_img = orig_im.copy()
jk_draw = ImageDraw.Draw(jk_img)

for cz, cx, pts in triangles:
    if cz > 1.40:
        continue # Head / Face untouched
    elif cz > 1.22:
        if abs(cx) < 0.04:
            jk_draw.polygon(pts, fill=(185, 20, 35, 255)) # Red necktie ribbon
        else:
            jk_draw.polygon(pts, fill=(245, 246, 250, 255)) # White sailor collar
    elif cz > 0.95:
        jk_draw.polygon(pts, fill=(25, 35, 65, 255)) # Navy bodice
    elif cz > 0.76:
        jk_draw.polygon(pts, fill=(20, 28, 52, 255)) # Pleated skirt
    elif cz > 0.48:
        jk_draw.polygon(pts, fill=(242, 218, 202, 255)) # Bare skin thighs
    elif cz > 0.14:
        jk_draw.polygon(pts, fill=(22, 30, 56, 255)) # Dark navy socks
    else:
        jk_draw.polygon(pts, fill=(40, 28, 24, 255)) # Classic brown loafers

jk_img.convert("RGB").save(r"C:\Users\pc\gta-web\godot\assets\people\nancy_jk_sailor_dif.png")

# 2. White Silk Tights Outfit:
# - Head & Hair: cz > 1.40 (DO NOT TOUCH)
# - Upper body: Stylish knitted ivory top / blouse: cz between 0.76 and 1.40
# - Tights: Pristine, seamless Japanese White Silk / Satin Tights: cz between 0.14 and 0.76
# - Shoes: Elegant dark patent leather Mary Jane shoes: cz <= 0.14
wt_img = orig_im.copy()
wt_draw = ImageDraw.Draw(wt_img)

for cz, cx, pts in triangles:
    if cz > 1.40:
        continue # Head / Face untouched
    elif cz > 0.76:
        # Elegant pastel ivory sweater / blouse
        wt_draw.polygon(pts, fill=(238, 235, 242, 255))
    elif cz > 0.14:
        # Pure White Silk Tights with pearl-white luminescence
        wt_draw.polygon(pts, fill=(252, 252, 255, 255))
    else:
        # Patent black Mary Jane pumps
        wt_draw.polygon(pts, fill=(30, 28, 32, 255))

wt_img.convert("RGB").save(r"C:\Users\pc\gta-web\godot\assets\people\nancy_white_tights_dif.png")
print("Successfully generated accurate textures based on real Z heights!")
