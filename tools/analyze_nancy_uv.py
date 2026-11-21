import numpy as np
from PIL import Image

im = Image.open(r"C:\Users\pc\gta-web\godot\assets\people\nancy_rp_carla_rigged_001_dif.jpg")
W, H = im.size
print("Image size:", W, H)

# Let us analyze nancy_detailed_polys.txt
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

print("Total parsed polys:", len(polys))

# Check where head polys (cz > 1.40) land in UV space
head_uvs = []
for p in polys:
    if p[3] > 1.40:
        head_uvs.extend(p[7])

u_coords = [u[0] for u in head_uvs]
v_coords = [u[1] for u in head_uvs]
print(f"Head UV bbox: U=[{min(u_coords):.3f}, {max(u_coords):.3f}], V=[{min(v_coords):.3f}, {max(v_coords):.3f}]")

# Let us check how many islands exist or how UV space is organized!
# We can paint each polygon's category onto a 1024x1024 debug map
from PIL import ImageDraw
debug_im = Image.new("RGBA", (W, H), (0,0,0,255))
draw = ImageDraw.Draw(debug_im)

# Categories:
# Head/Face (cz > 1.38): Yellow
# Upper body (0.82 < cz <= 1.38): Blue
# Skirt / Pelvis (0.65 < cz <= 0.82): Red
# Legs (0.16 < cz <= 0.65): Green
# Feet / Shoes (cz <= 0.16): Magenta

for p in polys:
    cz = p[3]
    pts = [(u[0] * W, (1.0 - u[1]) * H) for u in p[7]]
    if cz > 1.38:
        col = (255, 255, 0, 180) # Head
    elif cz > 0.82:
        col = (0, 100, 255, 180) # Upper
    elif cz > 0.65:
        col = (255, 0, 0, 180)   # Skirt/pelvis
    elif cz > 0.16:
        col = (0, 255, 100, 180) # Legs
    else:
        col = (255, 0, 255, 180) # Feet
    draw.polygon(pts, fill=col)

debug_im.save(r"C:\Users\pc\gta-web\tools\uv_category_debug.png")
print("Saved uv_category_debug.png")
