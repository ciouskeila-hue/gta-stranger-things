import numpy as np
from PIL import Image

# Load original extracted Carla texture
orig = Image.open(r"C:\Users\pc\gta-web\tools\carla_orig_extracted.png").convert("RGBA")
W, H = orig.size
orig_arr = np.array(orig)

# In original texture:
# 1. Houndstooth jacket / skirt / collar: RGB values are grayish / patterned
# Let's inspect pixel brightness and color:
# Gray houndstooth has R ~ G ~ B, typically brightness between 70 and 220
# Black top / black tights / shoes: RGB < 50
# Skin (face, hands, chest, neck, ears): R > 150, G between 80 and 150, B between 60 and 130 (R > G > B strongly)
# Lips: red, teeth: white/pink, eyes: white/brown

# Let's compute a skin mask:
r = orig_arr[:, :, 0].astype(float)
g = orig_arr[:, :, 1].astype(float)
b = orig_arr[:, :, 2].astype(float)

# Skin condition (standard YCbCr / RGB human skin heuristic):
is_skin = (r > 120) & (g > 60) & (b > 45) & (r > g) & (g > b) & ((r - g) > 15) & ((r - b) > 25)
# Teeth / eyes / mouth
is_teeth_eyes = (orig_arr[:, :, 1] > 180) & (abs(r - g) < 20) & (abs(g - b) < 20)
is_mouth = (r > 130) & (g < 90) & (b < 90)

# Check houndstooth fabric: patterned gray fabric
# Has standard deviation between nearby pixels or high grayscale balance
is_black = (r < 45) & (g < 45) & (b < 45)
is_houndstooth = (~is_skin) & (~is_black) & (~is_teeth_eyes) & (~is_mouth) & (orig_arr[:, :, 3] > 100)

print("Skin pixels:", np.sum(is_skin))
print("Houndstooth pixels:", np.sum(is_houndstooth))
print("Black garment/tights pixels:", np.sum(is_black))

# 1. Authentic Japanese JK Sailor Uniform:
# - Preserve ALL skin, face, teeth, hair, eyes 100% untouched!
# - Replace Houndstooth fabric with:
#   * Navy Blue sailor bodice / pleated skirt (#18223c)
#   * Sailor white collar accents (#f4f5f9)
# - Replace lower legs / tights:
#   * Upper thighs: smooth pale porcelain skin tone (#f3ded2)
#   * Lower legs / calves: Japanese navy school socks (#161e32)
#   * Loafers: Dark brown/black leather (#221a18)

jk_arr = orig_arr.copy()

# Turn houndstooth pattern into crisp Dark Navy (#1a243c)
# And on the front lapels / collar, give it pure white sailor collar trim!
# Houndstooth islands:
# Y < 300: jacket upper / shoulders
# 300 < Y < 650: skirt / waist
# Y > 650: skirt lower panels
# Let's see: all houndstooth is part of the uniform!
jk_arr[is_houndstooth, 0] = 26  # Navy R
jk_arr[is_houndstooth, 1] = 36  # Navy G
jk_arr[is_houndstooth, 2] = 60  # Navy B

# In Carla, the black areas are:
# 1) Inner black top under jacket (upper chest) -> convert to White Sailor Blouse with Red Tie!
# 2) Black stockings / tights on legs -> convert to Bare Legs + Dark Navy Socks!
# Let's inspect where black tights are:
# In the original UV map, the legs are the large black columns in middle/lower sections
# Let's map UV triangles directly to know EXACTLY which pixel belongs to legs vs torso!
