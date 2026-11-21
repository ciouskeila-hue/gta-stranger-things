import json, struct
p=r"C:\Users\pc\gta-web\godot\assets\buildings\shop_main_street.glb"
d=open(p,'rb').read()
ln=struct.unpack('<I', d[12:16])[0]
j=json.loads(d[20:20+ln].decode())
print('images:', [(i.get('name'), i.get('mimeType'), 'bufferView' in i) for i in j.get('images',[])])
print('samplers:', j.get('samplers'))
print('textures:', len(j.get('textures',[])))
print('total glb', len(d))
