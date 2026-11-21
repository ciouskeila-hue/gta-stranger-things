import os
from PIL import Image, ImageDraw
import numpy as np

src = r'C:\Users\pc\gta-web\godot\shots\models'
out = r'C:\Users\pc\gta-web\godot\shots\models\_zoom'

# Correct 1600x900 boxes, chosen on the front elevation (windows are frontal there)
JOBS = [
    ('shop_grocery_front.png',      (700, 350, 1000, 520), 'grocery  upper'),
    ('shop_main_street_front.png',  (700, 300, 1000, 500), 'main_street upper'),
    ('shop_hardware_front.png',     (700, 350, 1000, 520), 'hardware upper'),
    ('shop_arcade_front.png',       (560, 300, 900, 460), 'arcade upper'),
    ('public_police_station_front.png', (500, 230, 860, 430), 'police upper'),
    ('public_library_front.png',    (520, 300, 880, 500), 'library upper'),
    ('public_school_wing_front.png',(560, 340, 940, 520), 'school upper'),
    ('shop_corner_diner_front.png', (520, 280, 900, 470), 'diner upper'),
]

tile = 460
cards = []
for fn, box, label in JOBS:
    im = Image.open(os.path.join(src, fn)).convert('RGB').crop(box)
    f = tile / max(im.width, im.height)
    im = im.resize((int(im.width*f), int(im.height*f)), Image.LANCZOS)
    canvas = Image.new('RGB', (tile, tile+24), (25,25,25))
    canvas.paste(im, ((tile-im.width)//2, (tile-im.height)//2))
    ImageDraw.Draw(canvas).text((8, tile+7), label, fill=(255,215,110))
    cards.append(canvas)

cols = 4
rowsn = (len(cards)+cols-1)//cols
sheet = Image.new('RGB', (tile*cols, (tile+24)*rowsn), (15,15,15))
for i, c in enumerate(cards):
    sheet.paste(c, ((i%cols)*tile, (i//cols)*(tile+24)))
p = os.path.join(out, 'windows_compare2.png')
sheet.save(p)
print(p, sheet.size)