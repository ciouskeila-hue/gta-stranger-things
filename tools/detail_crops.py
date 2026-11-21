import sys, os
from PIL import Image

src_dir = r'C:\Users\pc\gta-web\godot\shots\models'
out_dir = r'C:\Users\pc\gta-web\godot\shots\models\_zoom'
os.makedirs(out_dir, exist_ok=True)

# name : (fx0, fy0, fx1, fy1) in fractions of the content bbox
JOBS = [
    ('shop_corner_diner_34',   (0.25, 0.05, 0.85, 0.60)),
    ('industrial_gas_station_34', (0.20, 0.25, 0.95, 0.85)),
    ('house_motel_row_front',  (0.0, 0.0, 1.0, 1.0)),
    ('public_school_wing_34',  (0.10, 0.30, 1.0, 0.95)),
    ('industrial_water_tower_34', (0.0, 0.40, 1.0, 1.0)),
    ('shop_main_street_34',    (0.15, 0.25, 0.95, 0.95)),
    ('shop_grocery_34',        (0.15, 0.30, 0.95, 0.95)),
    ('shop_hardware_34',       (0.05, 0.25, 0.95, 0.95)),
]

def content_box(im):
    im = im.convert('RGB')
    w, h = im.size
    px = im.load()
    bg = px[2, 2]
    def diff(a, b):
        return abs(a[0]-b[0]) + abs(a[1]-b[1]) + abs(a[2]-b[2])
    minx, miny, maxx, maxy = w, h, -1, -1
    for y in range(0, h, 1):
        for x in range(0, w, 1):
            if diff(px[x, y], bg) > 26:
                if x < minx: minx = x
                if x > maxx: maxx = x
                if y < miny: miny = y
                if y > maxy: maxy = y
    return (minx, miny, maxx+1, maxy+1)

for name, f in JOBS:
    p = os.path.join(src_dir, name + '.png')
    im = Image.open(p)
    bx = content_box(im)
    w = bx[2]-bx[0]; h = bx[3]-bx[1]
    x0 = bx[0] + f[0]*w; y0 = bx[1] + f[1]*h
    x1 = bx[0] + f[2]*w; y1 = bx[1] + f[3]*h
    c = im.convert('RGB').crop((int(x0), int(y0), int(x1), int(y1)))
    z = 5
    while c.width*z > 1400 or c.height*z > 1000:
        z -= 0.5
        if z < 1:
            z = 1; break
    c = c.resize((int(c.width*z), int(c.height*z)), Image.LANCZOS)
    out = os.path.join(out_dir, 'detail_' + name.split('_34')[0].split('_front')[0] +
                       ('_front' if name.endswith('front') else '') + '.png')
    c.save(out)
    print(out, c.size)