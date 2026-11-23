# 十一脖子接缝修复流水线（从修复前的模型开始）：
#   1 头部贴图下沿重画（去掉原模型画在脖子上的病号服领口）  2 换进 GLB
#   3 量脖子一圈两种材质的颜色  4 身体皮肤按方位调色 + 脖子往里收 + 头部下沿法线过渡
param([string]$Src = 'C:\Users\pc\gta-model-backup\eleven.before-neckseam.glb', [string]$Out = 'C:\Users\pc\mpfb-work\eleven_neckfix.glb')
$ErrorActionPreference = 'Stop'
Set-Location C:\Users\pc\gta-stranger-things
$n = 'C:\Users\pc\.workbuddy\binaries\node\versions\22.22.2-6\node.exe'
$B = '.\toolchain\blender\blender-4.5.16-windows-x64\blender.exe'
$W = 'C:\Users\pc\mpfb-work'
& $B -b --factory-startup --python tools\blender\neck_paint.py -- $Src "$W\head_neckfix.jpg" 2>&1 | Select-String 'reference|painted|NECK_PAINT|Error|Traceback' | % { $_.Line }
& $n tools\meshfix\glb_swapimg.js $Src eleven_head "$W\head_neckfix.jpg" "$W\eleven_nf1.glb"
& $B -b --factory-startup --python tools\blender\neck_profile.py -- "$W\eleven_nf1.glb" "$W\neck_profile_nf.json" 2>&1 | Select-String 'DONE|Error|Traceback' | % { $_.Line }
& $n tools\meshfix\neckseam.js "$W\eleven_nf1.glb" "$W\neck_profile_nf.json" $Out
