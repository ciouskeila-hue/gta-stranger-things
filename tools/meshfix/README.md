# 角色模型修复流程（AI 生成的 T 姿角色：Tripo / Uthana）

问题：T 姿下 AI 把宽袖子做成从手臂一直垂到腰侧的"蝙蝠袖"，手臂下面还连着一片皮肤蹼；
自动绑定的权重又把衣摆硬分给左右腿 —— 一抬手、一迈步就撕裂。

```
# 1) Blender：收袖子 + 皮肤蹼收回手臂 + 骨骼热度重算上半身权重（手、头、腰以下保留原权重）
toolchain/blender/blender-4.5.16-windows-x64/blender.exe -b --factory-startup ^
  --python tools/blender/fix_character.py -- <orig.glb> <blender.glb>
# 2) 把新网格装回原骨架（骨骼、绑定姿态、节点完全不变，只换网格）
node tools/meshfix/transplant.js <orig.glb> <blender.glb> <tp.glb>
# 3) 衣摆中间改成跟着骨盆走
set SHOULDER=0 & set SKIRT=1 & node tools/meshfix/weightsmooth.js <tp.glb> <out.glb>
# 检查
blender ... --python tools/blender/render_char.py -- <out.glb> <prefix>     # T 姿 / 放下 / 举起 三组渲染
node gta-pro.js <label> tools/meshfix/tear-scan.js   (HERO=eleven)          # 游戏里逐帧测拉伸
```
