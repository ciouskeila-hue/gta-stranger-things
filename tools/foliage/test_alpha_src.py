import os
from PIL import Image

RAW = r"C:\Users\pc\gta-web\trees_raw\_commons"
for name in ["elm_aurea.png", "acer_saccharum_cc0.png", "budding_tree.png"]:
    im = Image.open(os.path.join(RAW, name))
    a = im.convert("RGBA").getchannel("A")
    hist = a.histogram()
    tot = a.width * a.height
    print(name, im.size,
          "transparent=%d%%" % (100 * hist[0] // tot),
          "opaque=%d%%" % (100 * sum(hist[200:]) // tot),
          "partial=%d%%" % (100 * sum(hist[1:200]) // tot),
          "bbox=", a.getbbox())