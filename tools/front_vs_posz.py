import os
import numpy as np
from PIL import Image

shots = r'C:\Users\pc\gta-web\godot\shots\models'
faces = r'C:\Users\pc\gta-web\godot\shots\model_faces'
out = r'C:\Users\pc\gta-web\godot\shots\models\_zoom'
os.makedirs(out, exist_ok=True)

def content(im):
    a = np.asarray(im.convert('RGB'), dtype=int)
    bg = a[2, 2]
    d = np.abs(a - bg).sum(axis=2)
    ys, xs = np.where(d > 26)
    if len(xs) == 0:
        return None
    pad = 4
    return (max(0, xs.min()-pad), max(0, ys.min()-pad),
            min(a.shape[1], xs.max()+pad), min(a.shape[0], ys.max()+pad))

names = ['shop_main_street', 'shop_grocery', 'shop_arcade', 'public_police_station']
for n in names:
    fp = os.path.join(shots, n + '_front.png')
    im = Image.open(fp)
    b = content(im)
    if not b:
        print(n, 'front blank'); continue
    f = im.convert('RGB').crop(b)
    z = 700 / max(f.width, f.height)
    f = f.resize((max(1,int(f.width*z)), max(1,int(f.height*z))), Image.LANCZOS)
    tiles = [f]
    labels = ['_front.png']
    for face in ['negZ', 'posZ']:
        p = os.path.join(faces, '%s_%s.png' % (n, face))
        if not os.path.exists(p):
            continue
        im2 = Image.open(p)
        b2 = content(im2)
        if not b2:
            continue
        c = im2.convert('RGB').crop(b2)
        z2 = 700 / max(c.width, c.height)
        c = c.resize((max(1,int(c.width*z2)), max(1,int(c.height*z2))), Image.LANCZOS)
        tiles.append(c)
        labels.append(face)
    W = sum(t.width for t in tiles) + 12*(len(tiles)-1)
    H = max(t.height for t in tiles) + 22
    sheet = Image.new('RGB', (W, H), (18,18,18))
    x = 0
    from PIL import ImageDraw
    dr = ImageDraw.Draw(sheet)
    for t, lb in zip(tiles, labels):
        sheet.paste(t, (x, (H-22-t.height)//2))
        dr.text((x+4, H-16), lb, fill=(255,215,110))
        x += t.width + 12
    p = os.path.join(out, 'cmp_%s.png' % n)
    sheet.save(p)
    print(p, sheet.size)