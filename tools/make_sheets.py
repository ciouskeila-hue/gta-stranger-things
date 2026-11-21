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

def content_crop(im, pad=8):
    a = np.asarray(im.convert('RGB'), dtype=int)
    bg = a[2, 2]
    d = np.abs(a - bg).sum(axis=2)
    ys, xs = np.where(d > 26)
    if len(xs) == 0:
        return im
    return im.crop((max(0, xs.min()-pad), max(0, ys.min()-pad),
                    min(a.shape[1], xs.max()+pad), min(a.shape[0], ys.max()+pad)))

def build(suffix, cell_w, cell_h, outname):
    cards = []
    for n in NAMES:
        p = os.path.join(src, n + suffix + '.png')
        im = content_crop(Image.open(p).convert('RGB'))
        f = min(cell_w / im.width, cell_h / im.height)
        im = im.resize((max(1,int(im.width*f)), max(1,int(im.height*f))), Image.LANCZOS)
        card = Image.new('RGB', (cell_w, cell_h+20), (22,22,22))
        card.paste(im, ((cell_w-im.width)//2, (cell_h-im.height)//2))
        ImageDraw.Draw(card).text((6, cell_h+5), n, fill=(255,220,120))
        cards.append(card)
    cols = 4
    rows = (len(cards)+cols-1)//cols
    sheet = Image.new('RGB', (cell_w*cols, (cell_h+20)*rows), (12,12,12))
    for i, c in enumerate(cards):
        sheet.paste(c, ((i % cols)*cell_w, (i//cols)*(cell_h+20)))
    p = os.path.join(out, outname)
    sheet.save(p)
    print(p, sheet.size)

build('_34', 480, 360, 'CONTACT_34.png')
build('_front', 480, 300, 'CONTACT_FRONT.png')