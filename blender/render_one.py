"""render_one.py -- render hero + front for one named building."""
import bpy
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import render_shops as RS

name = sys.argv[sys.argv.index('--') + 1]
p = os.path.join(RS.GLB, name + '.glb')
RS.bake(p, os.path.join(RS.OUT, name + '_hero.png'), (-1.05, -1.55, 0.30))
RS.bake(p, os.path.join(RS.OUT, name + '_front.png'), (0.0, -1.0, 0.13))
print('done', name)