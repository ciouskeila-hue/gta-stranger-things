import os, sys
from PIL import Image
from collections import Counter

d = r'C:\Users\pc\gta-web\godot\shots\models'
names = ['house01','house_motel_row','house_ranch_garage','house_small_gable','house_two_storey',
         'industrial_gas_station','industrial_water_tower','public_library','public_police_station',
         'public_school_wing','shop_arcade','shop_corner_diner','shop_grocery','shop_hardware',
         'shop_main_street','storefronts']

for n in names:
    p = os.path.join(d, n + '_34.png')
    im = Image.open(p).convert('RGB')
    w, h = im.size
    px = im.load()
    bg = px[2,2]
    # collect all non-background pixels
    vals = []
    roof_vals = []
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            c = px[x,y]
            if abs(c[0]-bg[0])+abs(c[1]-bg[1])+abs(c[2]-bg[2]) > 26:
                vals.append(c)
    if not vals:
        print(n, 'blank'); continue
    # distinct colours, coarse quantised to 16
    q = Counter((c[0]//16*16, c[1]//16*16, c[2]//16*16) for c in vals)
    top = q.most_common(4)
    ys = [c for c in vals]
    # brightest pixels = likely roof
    lum = sorted(vals, key=lambda c: -(c[0]+c[1]+c[2]))
    brightest = lum[:max(1,len(lum)//60)]
    avg_b = tuple(sum(c[i] for c in brightest)//len(brightest) for i in range(3))
    print('%-24s npix=%-6d top=%s bright_avg=%s' % (n, len(vals), top, avg_b))