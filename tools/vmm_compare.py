"""Compare the two MultiMesh instance-colour probe renders.

The probe printed wall pixels at guessed coordinates and most of them landed on
the background, so the number it reported was meaningless. This slices each of
the three instances out of BOTH renders and reports the mean colour of the
non-background pixels in each slot, which is what the question actually is:
does the instance colour reach the albedo with the vertex-colour flag off, with
it on, and do the three instances differ from each other?

Usage: python -I tools/vmm_compare.py
"""
import os

import numpy as np
from PIL import Image

ROOT = 'C:/Users/pc/gta-web/godot/shots'
PAIR = [('probe_vmm_off.png', 'vertex_color_use_as_albedo OFF'),
        ('probe_vmm_on.png', 'vertex_color_use_as_albedo ON')]

for fname, label in PAIR:
    im = Image.open(os.path.join(ROOT, fname)).convert('RGB')
    a = np.asarray(im).astype(np.float32)
    h, w, _ = a.shape
    third = w // 3
    print('%s  (%s)  %dx%d' % (fname, label, w, h))
    means = []
    for i in range(3):
        box = a[:, i * third:(i + 1) * third]
        lum = box.mean(axis=2)
        # Background is (5,5,8): anything brighter is the house.
        mask = lum > 20.0
        if not mask.any():
            print('  instance %d: nothing found' % i)
            means.append(None)
            continue
        m = box[mask].mean(axis=0)
        means.append(m)
        print('  instance %d  wall mean rgb (%3.0f, %3.0f, %3.0f)  pixels %d'
              % (i, m[0], m[1], m[2], int(mask.sum())))
    print()