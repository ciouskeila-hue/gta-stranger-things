import numpy as np
from PIL import Image

# Load original extracted texture
orig = Image.open(r"C:\Users\pc\gta-web\tools\carla_orig_extracted.png").convert("RGB")
W, H = orig.size
arr = np.array(orig)

# Let's inspect pixel colors in original Carla texture:
r = arr[:, :, 0].astype(int)
g = arr[:, :, 1].astype(int)
b = arr[:, :, 2].astype(int)

# 1. Skin mask:
# Human skin: R > 120, G > 70, B > 50, R > G, G >= B, (R-G) >= 15
is_skin = (r > 120) & (g > 65) & (b > 45) & (r > g) & (g >= b - 10) & ((r - g) >= 12) & ((r - b) >= 20)

# 2. Teeth / Mouth / Eyes:
# Teeth are bright pink/white:
is_teeth = (r > 160) & (g > 140) & (b > 130) & (abs(r - g) < 25) & (abs(g - b) < 25)
# Mouth interior / tongue:
is_mouth = (r > 110) & (g < 75) & (b < 80)
# Eyes:
is_eyes = (r > 150) & (g > 130) & (b > 110)

# 3. Hair:
# Carla has dark brown hair in UV island (X: 180..380, Y: 120..280)
# Let's protect head/hair region completely:
# In UV space, Carla's face/hair/ears are at:
# Face: top right (X > 550, Y < 220)
# Hair back/bun: (X: 170..380, Y: 110..290)
# Ear left: (X < 200, Y < 80)
# Ear right / neck / mouth: (X > 900, Y: 150..450)
is_protected_head = np.zeros((H, W), dtype=bool)
# Top face / head zone
is_protected_head[:220, 550:] = True
# Hair bun / back
is_protected_head[100:300, 160:390] = True
# Ears / nose / lips
is_protected_head[:80, :220] = True
is_protected_head[140:460, 930:] = True
# Teeth strip
is_protected_head[600:730, 310:430] = True

# Also protect any skin anywhere (hands, chest)
is_protected = is_protected_head | is_skin | is_teeth | is_mouth

# Everything else is clothing fabric!
# Houndstooth jacket & skirt: gray patterned
# Black top & black tights & shoes: dark fabric
is_clothing = ~is_protected

print(f"Total clothing pixels: {np.sum(is_clothing)} ({np.sum(is_clothing)/(W*H)*100:.1f}%)")

# 1. Authentic Japanese JK Sailor Uniform:
# - Bodice & Skirt: Deep Navy Blue (#1c2642)
# - Sailor Collar accents & cuffs: Crisp White (#f5f6fa)
# - Ribbon tie: Crimson Red (#ba1b2b)
jk_arr = arr.copy()

# Turn all houndstooth and black jacket fabric into rich Japanese school navy!
jk_arr[is_clothing, 0] = 28  # Navy R
jk_arr[is_clothing, 1] = 38  # Navy G
jk_arr[is_clothing, 2] = 66  # Navy B

# In Carla's original outfit, the houndstooth panels on the jacket chest:
# Top lapels / collar: (X: 20..320, Y: 240..420)
# Add crisp white sailor trim & red tie!
# Sailor V-neck collar flap:
collar_mask = np.zeros((H, W), dtype=bool)
# Left lapel
collar_mask[240:340, 20:300] = True
# Right lapel
collar_mask[240:340, 680:920] = True
collar_clothing = collar_mask & is_clothing
jk_arr[collar_clothing, 0] = 246
jk_arr[collar_clothing, 1] = 248
jk_arr[collar_clothing, 2] = 252

# Center red necktie / ribbon knot:
tie_mask = np.zeros((H, W), dtype=bool)
tie_mask[340:460, 190:290] = True
tie_clothing = tie_mask & is_clothing
jk_arr[tie_clothing, 0] = 195
jk_arr[tie_clothing, 1] = 26
jk_arr[tie_clothing, 2] = 42

Image.fromarray(jk_arr).save(r"C:\Users\pc\gta-web\godot\assets\people\nancy_jk_sailor_dif.png")
print("Saved perfect seamless nancy_jk_sailor_dif.png!")

# 2. Authentic Japanese White Silk Tights Outfit:
# - Elegant cream sweater top (#f0ece6)
# - Dark pleated miniskirt (#2e2a34)
# - Pure White Silk Tights on all leg/sock fabric (#fafaff)!
# - Patent black Mary Jane pumps (#1a181c)
wt_arr = arr.copy()

# Leg columns in UV layout:
# Carla's legs are at:
# Left leg: (X: 350..650, Y: 470..990)
# Right leg: (X: 620..900, Y: 650..990)
# Other leg parts: (X: 410..610, Y: 710..990)
# Everything below the skirt is tights!
leg_mask = np.zeros((H, W), dtype=bool)
leg_mask[480:, 350:900] = True
tights_pixels = leg_mask & is_clothing

# Upper clothing (sweater/blouse):
upper_mask = np.zeros((H, W), dtype=bool)
upper_mask[:480, :] = True
sweater_pixels = upper_mask & is_clothing

# Skirt (waist area):
skirt_mask = np.zeros((H, W), dtype=bool)
skirt_mask[460:680, :400] = True
skirt_mask[770:990, :250] = True
skirt_pixels = skirt_mask & is_clothing

# Shoes (bottom heel tips):
shoe_mask = np.zeros((H, W), dtype=bool)
shoe_mask[950:, :] = True
shoe_pixels = shoe_mask & is_clothing

# Apply outfit colors:
# Cream sweater:
wt_arr[sweater_pixels, 0] = 240
wt_arr[sweater_pixels, 1] = 236
wt_arr[sweater_pixels, 2] = 232

# Dark chic pleated skirt:
wt_arr[skirt_pixels, 0] = 46
wt_arr[skirt_pixels, 1] = 42
wt_arr[skirt_pixels, 2] = 52

# Pristine Japanese White Silk Tights:
wt_arr[tights_pixels, 0] = 252
wt_arr[tights_pixels, 1] = 252
wt_arr[tights_pixels, 2] = 255

# Patent Black Mary Janes:
wt_arr[shoe_pixels, 0] = 26
wt_arr[shoe_pixels, 1] = 24
wt_arr[shoe_pixels, 2] = 28

Image.fromarray(wt_arr).save(r"C:\Users\pc\gta-web\godot\assets\people\nancy_white_tights_dif.png")
print("Saved perfect seamless nancy_white_tights_dif.png!")
