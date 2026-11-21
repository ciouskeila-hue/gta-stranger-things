import os
import numpy as np
from PIL import Image

shots = r'C:\Users\pc\gta-web\godot\shots\models'
faces = r'C:\Users\pc\gta-web\godot\shots\model_faces'

def norm(path, size=(240,135)):
    im = Image.open(path).convert('L').resize(size, Image.LANCZOS)
    a = np.asarray(im, dtype=float)
    a = (a - a.mean()) / (a.std() + 1e-6)
    return a

def corr(a, b):
    return float((a*b).mean())

models = ['shop_arcade','shop_corner_diner','shop_grocery','shop_main_street','public_police_station']
for m in models:
    f = os.path.join(shots, m + '_front.png')
    if not os.path.exists(f):
        continue
    a = norm(f)
    row = []
    for face in ['negX','posX','negZ','posZ']:
        p = os.path.join(faces, '%s_%s.png' % (m, face))
        if os.path.exists(p):
            row.append((face, round(corr(a, norm(p)), 3)))
    best = max(row, key=lambda t: t[1]) if row else None
    print('%-22s %s  -> best %s' % (m, row, best))