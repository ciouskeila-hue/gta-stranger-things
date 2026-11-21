import json, struct, os
GLB=r"C:\Users\pc\gta-web\godot\assets\buildings"
for n in ['shop_main_street','shop_corner_diner','shop_grocery','shop_arcade','public_police_station']:
    p=os.path.join(GLB,n+'.glb')
    d=open(p,'rb').read()
    ln=struct.unpack('<I',d[12:16])[0]
    j=json.loads(d[20:20+ln].decode())
    mats=j.get('materials',[])
    alphas=[(m['name'], m.get('alphaMode')) for m in mats if m.get('alphaMode')]
    emis=[m['name'] for m in mats if m.get('emissiveFactor') and any(v>0 for v in m['emissiveFactor'])]
    imgs=[i.get('name') for i in j.get('images',[])]
    print('%-24s mats=%2d imgs=%d alpha=%s emissive=%s' % (n,len(mats),len(imgs),alphas,emis))
