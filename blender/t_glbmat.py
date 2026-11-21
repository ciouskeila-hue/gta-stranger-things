import json, struct, sys
p=r"C:\Users\pc\gta-web\godot\assets\buildings\shop_grocery.glb"
d=open(p,'rb').read()
ln=struct.unpack('<I', d[12:16])[0]
j=json.loads(d[20:20+ln].decode())
for m in j['materials']:
    if 'Glass' in m['name'] or 'Light' in m['name']:
        print(m['name'], m.get('alphaMode'), m.get('pbrMetallicRoughness',{}).get('baseColorFactor'))
        if 'emissiveFactor' in m: print('   emissive', m['emissiveFactor'], m.get('extensions'))
print('extensionsUsed', j.get('extensionsUsed'))
