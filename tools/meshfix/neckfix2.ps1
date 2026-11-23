# 十一脖子接缝修复流水线 第二版（从修复前的模型开始；骨架不动，只有头部下沿 2.5 cm 的权重向身体同一处过渡）：
#   1 neck_paint2.py：头部下沿 2.2 cm 的底色 → 头部自己干净的皮肤色（3.6 cm 处回到原贴图）；同一条带的 ORM → 身体材质的粗糙度 / 金属度；
#     法线贴图压平；UV 岛外全部 push-pull 填满（mip 不再把病号服的灰白、暗色渗进来）；写出身体按方位要调的倍率 neck_factors.json。
#     贴图直接出 2048 / 1024（游戏里本来就缩到这个大小）
#   2 neck_swapimg.js：三张贴图换进 GLB
#   3 neck_rim.js：下沿锯齿切成平滑曲线、头部边藏进身体皮肤下 0.6 mm 再在 2.5 mm 处交叉出来、身体脖子往里收、
#     下沿法线 / 权重跟身体一致、身体顶点色按方位调到头部外观、两种材质高光统一
param([string]$Src = 'C:\Users\pc\gta-model-backup\eleven.before-neckseam.glb', [string]$Out = 'C:\Users\pc\mpfb-work\eleven_neckfix2.glb', [string]$Work = 'C:\Users\pc\mpfb-work\nf2', [switch]$SkipPaint)
$ErrorActionPreference = 'Stop'
Set-Location C:\Users\pc\gta-stranger-things
$n = 'C:\Users\pc\.workbuddy\binaries\node\versions\22.22.2-6\node.exe'
$B = '.\toolchain\blender\blender-4.5.16-windows-x64\blender.exe'
New-Item -ItemType Directory -Force $Work | Out-Null
if (-not $SkipPaint) { & $B -b --factory-startup --python tools\blender\neck_paint2.py -- $Src $Work 2>&1 | Select-String 'images|vertex colors|tris|ref|painted|factors|saved|DONE|Error|Traceback' | % { $_.Line } }
& $n tools\meshfix\neck_swapimg.js $Src "$Work\eleven_nf2a.glb" eleven_head "base=$Work\base.jpg" "normal=$Work\normal.png" "orm=$Work\orm.jpg"
& $n tools\meshfix\neck_rim.js "$Work\eleven_nf2a.glb" $Out
