import os
from PIL import Image, ImageDraw

src = r'C:\Users\pc\gta-web\godot\shots\models'
out = r'C:\Users\pc\gta-web\godot\shots\models\_zoom'

# (file, box, label)
JOBS = [
    ('shop_grocery_34.png',   (470, 150, 620, 260), 'grocery upper win'),
    ('shop_main_street_34.png', (520, 150, 660, 290), 'main_street upper win'),
    ('shop_hardware_34.png',  (520, 190, 660, 300), 'hardware upper win'),
    ('shop_arcade_34.png',    (380, 150, 520, 250), 'arcade upper win'),
    ('public_police_station_34.png', (330, 120, 470, 230), 'police upper win'),
    ('public_library_34.png', (300, 200, 470, 320), 'library upper win'),
    ('shop_corner_diner_34.png', (400, 150, 560, 280), 'diner upper win'),
    ('house_small_gable_34.png', (300, 200, 460, 320), 'gable upper win'),
]

tile = 420
rows = []
for fn, box, label in JOBS:
    im = Image.open(os.path.join(src, fn)).convert('RGB').crop(box)
    f = tile / max(im.width, im.height)
    im = im.resize((int(im.width*f), int(im.height*f)), Image.LANCZOS)
    canvas = Image.new('RGB', (tile, tile+22), (30,30,30))
    canvas.paste(im, ((tile-im.width)//2, (tile-im.height)//2))
    d = ImageDraw.Draw(canvas)
    d.text((6, tile+6), label, fill=(255,220,120))
    rows.append(canvas)

cols = 4
rowsn = (len(rows)+cols-1)//cols
sheet = Image.new('RGB', (tile*cols, (tile+22)*rowsn), (20,20,20))
for i, r in enumerate(rows):
    sheet.paste(r, ((i%cols)*tile, (i//cols)*(tile+22)))
p = os.path.join(out, 'windows_compare.png')
sheet.save(p)
print(p, sheet.size)