import sys, os
from PIL import Image

src_dir = r'C:\Users\pc\gta-web\godot\shots\models'
out_dir = r'C:\Users\pc\gta-web\godot\shots\models\_zoom'
os.makedirs(out_dir, exist_ok=True)

def crop_content(im):
    im = im.convert('RGB')
    w, h = im.size
    px = im.load()
    # background is the corner colour
    bg = px[2, 2]
    def diff(a, b):
        return abs(a[0]-b[0]) + abs(a[1]-b[1]) + abs(a[2]-b[2])
    minx, miny, maxx, maxy = w, h, -1, -1
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            if diff(px[x, y], bg) > 26:
                if x < minx: minx = x
                if x > maxx: maxx = x
                if y < miny: miny = y
                if y > maxy: maxy = y
    if maxx < 0:
        return None
    pad = 6
    box = (max(0, minx-pad), max(0, miny-pad), min(w, maxx+pad), min(h, maxy+pad))
    return im.crop(box)

names = sys.argv[1:] or []
zoom = 3
for n in names:
    for suf in ('_34', '_front'):
        p = os.path.join(src_dir, n + suf + '.png')
        if not os.path.exists(p):
            print('MISSING', p); continue
        im = Image.open(p)
        c = crop_content(im)
        if c is None:
            print('BLANK', p); continue
        # upscale by integer factor, cap output size
        f = zoom
        while c.width*f > 1500 or c.height*f > 1000:
            f -= 0.5
            if f < 1:
                f = 1; break
        c = c.resize((int(c.width*f), int(c.height*f)), Image.LANCZOS)
        out = os.path.join(out_dir, n + suf + '_zoom.png')
        c.save(out)
        print(out, c.size, 'aspect %.2f h/w' % (c.height/c.width))