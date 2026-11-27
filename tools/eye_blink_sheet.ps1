# tools/eye_blink_sheet.ps1 — 每个角色眼睛近景：睁 / 半闭 / 全闭（Blender 正交渲染），拼成一张
#   & .\tools\eye_blink_sheet.ps1 -Names claudia,eric,carla -Out C:\Users\pc\nancy-shots\_mouth\_blink.jpg
param([string[]]$Names, [string]$Out, [double]$Half = 0.11)
$B = 'toolchain\blender\blender-4.5.16-windows-x64\blender.exe'
$D = Split-Path $Out; $files = @(); $labs = @()
foreach ($n in $Names) {
  $glb = "web\assets\models\people\$n.glb"
  # 两只眼中间的位置：眼骨 / 眼球网格的平均
  $ec = & $B -b --factory-startup --python-expr "import bpy,mathutils as M
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=r'$glb')
P=[]
for a in [o for o in bpy.context.scene.objects if o.type=='ARMATURE']:
  P+=[a.matrix_world@b.head_local for b in a.data.bones if b.name.split(':')[-1] in ('LeftEye','RightEye','eye_l','eye_r') or b.name in ('EyeLeft_67','EyeRight_68')]
if not P:
  for o in bpy.context.scene.objects:
    if o.type=='MESH' and o.data.shape_keys and 'blinkL' in o.data.shape_keys.key_blocks:
      kb=o.data.shape_keys.key_blocks; mv=[o.matrix_world@kb['blinkL'].data[i].co for i in range(len(kb[0].data)) if (kb['blinkL'].data[i].co-kb[0].data[i].co).length>0.002]
      if mv: P.append(sum(mv,M.Vector())/len(mv))
      mv=[o.matrix_world@kb['blinkR'].data[i].co for i in range(len(kb[0].data)) if (kb['blinkR'].data[i].co-kb[0].data[i].co).length>0.002]
      if mv: P.append(sum(mv,M.Vector())/len(mv))
c=sum(P,M.Vector())/len(P); print('EC',c.x,c.z)
" 2>&1 | Select-String '^EC' | Select -First 1
  if (-not $ec) { "no eyes for $n"; continue }
  $xz = $ec.Line.Split(' '); $env:CAMX = $xz[1]; $env:EEVEE = '1'
  foreach ($v in @(@('open', ''), @('half', 'blinkL:0.5,blinkR:0.5'), @('shut', 'blinkL:1,blinkR:1'))) {
    $env:KEYS = $v[1]; & $B -b --factory-startup --python tools\blender\ortho_face.py -- $glb "$D\bl_$($n)_$($v[0])" $xz[2] $Half 360 2>&1 | Select-String 'Traceback|Error:' | % { $_.Line }
    $files += "$D\bl_$($n)_$($v[0])_front.png"; $labs += "$n $($v[0])"
  }
}
Remove-Item Env:CAMX, Env:EEVEE, Env:KEYS -ErrorAction SilentlyContinue
& .\tools\montage.ps1 -Out $Out -Cols 3 -W 300 -Files $files -Labels $labs
