import numpy as np
from PIL import Image

# In Carla's original diffuse texture:
# Top row:
# - (X: 0..200, Y: 0..150): Left shoulder & back of neck skin
# - (X: 180..380, Y: 120..290): Hair back / bun
# - (X: 380..580, Y: 70..210): RIGHT HAND (Palm & Fingers)
# - (X: 580..750, Y: 10..220): Neck & Chin skin
# - (X: 740..850, Y: 0..120): Face front (eyes, nose, forehead)
# - (X: 830..980, Y: 40..210): LEFT HAND (Palm & Fingers)
#
# Bottom/middle rows:
# - Houndstooth jacket, Houndstooth skirt
# - Black stockings on legs, black high-heeled pumps
#
# So the hands are:
# Hand 1: Box(370, 60, 590, 220)
# Hand 2: Box(820, 30, 990, 220)
#
# And look at the texture: Hand 1 and Hand 2 were accidentally painted white because their vertices had cz > 0.85!
# In the rest pose, hands hang down at Z ~ 0.70..0.85, so cz of hands was near 0.8!
# Let us verify this!
orig = Image.open(r"C:\Users\pc\gta-web\tools\carla_orig_extracted.png").convert("RGBA")
W, H = orig.size
arr = np.array(orig)

# Let us check the color of hand regions in orig:
hand1_crop = arr[70:210, 380:580]
print("Hand 1 mean RGB:", np.mean(hand1_crop[:, :, :3], axis=(0,1)))
