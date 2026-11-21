import os, sys
from PIL import Image, ImageDraw
import numpy as np

src = r'C:\Users\pc\gta-web\godot\shots\models'
out = r'C:\Users\pc\gta-web\godot\shots\models\_zoom'

def crop_content(im, pad=8):
    a = np.asarray(im.convert('RGB'), dtype=int)
    bg = a[2, 2]
    d = np.abs(a - bg).sum(axis=2)
    ys, xs = np.where(d > 26)
    if len(xs) == 0:
        return im
    return im.crop((max(0, xs.min()-pad), max(0, ys.min()-pad),
                    min(a.shape[1], xs.max()+pad), min(a.shape[0], ys.max()+pad)))

name = sys.argv[1]
suffix = sys.argv[2] if len(sys.argv) > 2 else '_34'
W = int(sys.argv[3]) if len(sys.argv) > 3 else 1400
im = crop_content(Image.open(os.path.join(src, name + suffix + '.png')).convert('RGB'))
f = W / im.width
im = im.resize((W, int(im.height*f)), Image.LANCZOS)
canvas = Image.new('RGB', (W, im.height+24), (18,18,18))
canvas.paste(im, (0,0))
ImageDraw.Draw(canvas).text((8, im.height+6), name+suffix, fill=(255,215,110))
p = os.path.join(out, 'BIG_%s%s.png' % (name, suffix))
canvas.save(p)
print(p, canvas.size)