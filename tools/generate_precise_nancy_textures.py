from PIL import Image, ImageDraw
import numpy as np

# Load original texture
orig_tex_path = r"C:\Users\pc\gta-web\godot\assets\people\nancy_rp_carla_rigged_001_dif.jpg"
orig_im = Image.open(orig_tex_path).convert("RGBA")
W, H = orig_im.size

print(f"Original texture size: {W}x{H}")

# Read UV triangles
triangles = []
with open(r"C:\Users\pc\gta-web\tools\nancy_uv_map.txt", "r") as f:
    for line in f:
        tokens = line.strip().split()
        if len(tokens) < 4:
            continue
        part = tokens[0]
        cz = float(tokens[1])
        cx = float(tokens[2])
        uv_pairs = [list(map(float, p.split(','))) for p in tokens[3:]]
        # convert UV to pixel coords (UV origin (0,0) is bottom-left, PIL is top-left)
        pts = [(u * W, (1.0 - v) * H) for u, v in uv_pairs]
        triangles.append((part, cz, cx, pts))

print(f"Loaded {len(triangles)} triangles")

# 1. Generate Authentic JK Sailor Uniform
# - Upper body / Torso: Classic Deep Navy / Dark Sailor Blue bodice with pure White Sailor collar
# - Skirt / Mid-waist: Japanese Pleated Navy Skirt
# - Legs: Pale translucent bare legs / knee-high navy sailor socks
# - Head / Face / Hair: Keep 100% original authentic Carla/Nancy features!

jk_img = orig_im.copy()
jk_draw = ImageDraw.Draw(jk_img)

for part, cz, cx, pts in triangles:
    if part == "torso":
        # Torso ranges Z from 0.88 to 1.40
        # If upper chest / collar (cz > 1.25): pure white sailor collar with navy tie
        if cz > 1.25:
            if abs(cx) < 0.05:
                # Red / Navy Sailor ribbon tie
                jk_draw.polygon(pts, fill=(180, 25, 40, 255))
            else:
                # Crisp white sailor collar
                jk_draw.polygon(pts, fill=(245, 245, 250, 255))
        elif cz > 0.98:
            # Navy sailor bodice
            jk_draw.polygon(pts, fill=(24, 32, 60, 255))
        else:
            # Pleated Navy skirt
            jk_draw.polygon(pts, fill=(20, 26, 48, 255))
    elif part == "legs":
        # Legs: Z 0.22 to 0.88
        # Thighs: natural skin tone
        # Calves / Socks (cz < 0.55): Navy high socks
        if cz < 0.55:
            jk_draw.polygon(pts, fill=(22, 28, 52, 255)) # High socks
        else:
            jk_draw.polygon(pts, fill=(240, 218, 202, 255)) # Bare skin thighs

jk_img.convert("RGB").save(r"C:\Users\pc\gta-web\godot\assets\people\nancy_jk_sailor_dif.png")
print("Saved nancy_jk_sailor_dif.png")

# 2. Generate Authentic Japanese White Silk / Satin Tights Outfit
# - Keep head/face/hair untouched
# - Upper body: Elegant aesthetic pastel blouse / cardigan (soft lilac / cream)
# - Lower body (Legs Z 0.22 to 0.92): Pure, silky, lustrous Japanese White Silk Tights (Shimmering Pearl White)
# - Shoes: Classic patent leather Mary Jane shoes (Z < 0.22)

wt_img = orig_im.copy()
wt_draw = ImageDraw.Draw(wt_img)

for part, cz, cx, pts in triangles:
    if part == "torso":
        if cz > 1.22:
            wt_draw.polygon(pts, fill=(250, 246, 242, 255)) # Cream lace collar
        else:
            wt_draw.polygon(pts, fill=(210, 215, 230, 255)) # Elegant soft lavender blouse
    elif part == "legs":
        # Pristine Japanese White Silk Tights!
        wt_draw.polygon(pts, fill=(250, 252, 255, 255))
    elif part == "shoes":
        wt_draw.polygon(pts, fill=(35, 30, 32, 255)) # Dark patent Mary Jane shoes

wt_img.convert("RGB").save(r"C:\Users\pc\gta-web\godot\assets\people\nancy_white_tights_dif.png")
print("Saved nancy_white_tights_dif.png")
