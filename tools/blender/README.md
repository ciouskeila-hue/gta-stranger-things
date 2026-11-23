
## Eleven on the MakeHuman child template
1. `blender -b --python tools/blender/build_eleven.py -- eleven.orig.glb eleven_mh.glb <workdir>` (MPFB child body + mixamo rig, gown/flats, Eleven's head joined by overlap wrap, skin colour matched)
2. `SINGLE=eleven_head node tools/meshfix/glb_addmaps.js eleven_mh.glb eleven.orig.glb eleven_head eleven.glb` ¡ª gives the head back the original normal + ORM maps and makes it single-sided (no shadow self-acne).

