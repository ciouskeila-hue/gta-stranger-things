import os
from PIL import Image, ImageDraw
import numpy as np

src = r'C:\Users\pc\gta-web\godot\shots\models'
out = r'C:\Users\pc\gta-web\godot\shots\models\_zoom'

NAMES = ['house01','house_motel_row','house_ranch_garage','house_small_gable',
         'house_two_storey','industrial_gas_station','industrial_water_tower',
         'public_library','public_police_station','public_school_wing',
         'shop_arcade','shop_corner_diner','shop_grocery','shop_hardware',
         'shop_main_street','storefronts']

def crop_content(im, pad=6):
    a = np.asarray(im.convert('RGB'), dtype=int)
    bg = a[2, 2]
    d = np.abs(a - bg).sum(axis=2)
    ys, xs = np.where(d > 26)
    if len(xs) == 0:
        return im
    return im.crop((max(0, xs.min()-pad), max(0, ys.min()-pad),
                    min(a.shape[1], xs.max()+pad), min(a.shape[0], ys.max()+pad)))

suffix = '_34'
CH = 520
per = 2
for gi in range(0, len(NAMES), per):
    group = NAMES[gi:gi+per]
    tiles = []
    for n in group:
        im = crop_content(Image.open(os.path.join(src, n + suffix + '.png')).convert('RGB'))
        f = min(950 / im.width, CH / im.height)
        im = im.resize((max(1,int(im.width*f)), max(1,int(im.height*f))), Image.LANCZOS)
        card = Image.new('RGB', (960, CH+22), (20,20,20))
        card.paste(im, ((960-im.width)//2, (CH-im.height)//2))
        ImageDraw.Draw(card).text((8, CH+6), n, fill=(255,215,110))
        tiles.append(card)
    W = 960*len(tiles)
    sheet = Image.new('RGB', (W, CH+22), (10,10,10))
    for i, t in enumerate(tiles):
        sheet.paste(t, (i*960, 0))
    p = os.path.join(out, 'ROW_%d.png' % (gi//per))
    sheet.save(p)
    print(p, sheet.size, group)