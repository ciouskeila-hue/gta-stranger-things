# 真人角色资产方案（替代“程序建模的小方块人”）

用户要求：真实人物纹理与细节、帅哥美女。规则上不能用 GTA3 资产
（`docs/GAME_ASSETS.md` 明令禁止），RE4 是 C++ 反编译、不含模型资源。
所以走“真人摄影测量扫描”这条路——五官、皮肤、衣服褶皱都是相机拍出来的
真实纹理，不是程序画的。

## 主源：RenderPeople 免费扫描包

`https://renderpeople.com/free-3d-people/` 提供免费的：
- Posed（静态姿势）
- **Rigged（带骨骼，可直接做动画）**
- Animated（带动画）

格式齐全（MAX / Maya / C4D / **FBX** / OBJ / Unreal / Unity）。

已验证可下载：
```
https://renderpeople.com/sample/free/renderpeople_free_rigged_people_FBX.zip   (377 MB, 200)
https://renderpeople.com/sample/free/renderpeople_free_posed_people_FBX.zip    (404 on 2026-11-21; use the current free-download page to select a posed model)
```

The rigged FBX URL returned HTTP 200 with a 395,419,456-byte response on
2026-11-21. The posed FBX URL above returned HTTP 404 on the same date. The
official free-download page lists posed models and current format options:
https://renderpeople.com/free-3d-people/

## 转换流水线（不需要手工操作）

机器上已装 Blender 4.5.15（`toolchain/blender/blender-4.5.15-windows-x64/blender.exe`）：
FBX → GLB，材质/贴图（baseColor / normal / roughness）一并导出。

```
& $blender -b --python convert_fbx_to_glb.py -- in.fbx out.glb
```

要点：
1. 导入后检查 `armature` 是否存在；有骨骼的保留，静态的直接合并。
2. 导出参数 `export_format='GLB'`、`export_skins=True`、`export_yup=True`。
3. 贴图先降到 1024 或 2048 再打包，否则单个人物 30 MB+ 拖垮加载。
4. 面数降到 8k–15k（Blender 的 Decimate 或导出后 `tripo_unpack.js` 的思路）。

## 掉落进游戏

`web/assets/models/people/*.glb`，用 `GLTFLoader` 加载，然后用
`SkeletonUtils.clone()` 复制多个实例共享几何与贴图。

**关键**：RenderPeople 的骨骼名是 mixamo 风格（`mixamorigHips` 等），
而 `web/game.js` 里的程序化 rig 用的是自己的一套名字。两者不能混用，
所以游戏里要按骨骼名做一次映射表：

```js
const MAP = {
  hips: /Hips/i, spine: /Spine$/i, chest: /Spine1|Chest/i,
  head: /Head$/i, armR: /RightArm$/i, forearmR: /RightForeArm/i,
  thighL: /LeftUpLeg/i, shinL: /LeftLeg/i, ...
};
```

找不到的骨骼就跳过，`poseRig()` 改成只驱动存在的那些。

## 动作驱动源（Motion Source）

- **Uthana 付费商业文生 3D 动作**（已接入并作为主方案，详见 [`docs/BVH_MOCAP_HANDOFF.md`](file:///c:/Users/pc/gta-web/docs/BVH_MOCAP_HANDOFF.md)）：
  通过商业 API 提示词直接生成 3D 骨骼动作，支持原生原地根骨骼锁定（`in_place=True`，彻底杜绝原地踏步滑步）。直接导出 Humanoid 标准 BVH 驱动角色。

## 备选源（都验证过可达）

- **Quaternius**（`https://quaternius.com/`）：CC0 低多边形人物，卡通风格，
  适合远景人群，纹理不如 RenderPeople 真实。
- **Poly Haven**（`https://polyhaven.com/models`）：CC0，有人物但较少。
- **Tripo 文生 3D**：能生成“帅气的年轻女性”这类描述，但文生 3D 的人脸
  普遍偏软，近看不如扫描。额度消耗 55/次。

## 许可

RenderPeople 免费包用于个人/商业项目需遵循其 Free Downloads 许可：
允许用于可视化与游戏，**不允许转售原始模型本身**。项目里要保留
`web/assets/models/people/LICENSE.txt` 记录来源与日期。

## 工程注意

- 别把整个 377 MB 包塞进仓库；只取出需要的 4–6 个角色。
- 每人一个 GLB（~4-8 MB）是上限；超过就把贴图降到 1024。
- 加载是异步的：`buildActor()` 要改成 async，或者先用程序化 rig 顶上，
  模型就绪后替换 `actor.mesh`，这样启动不会卡住。

## 接入 `game.js` 时的三个必踩的坑

### 1. `bindScanned()` 返回的是 `{ model, bones }`，不是 `{ mesh, bones }`

glTF 里人物是一棵场景图（`Group` → `rig` → 网格），不是单个 `SkinnedMesh`，
所以绑定函数把它叫 `model`。曾经把玩家写成：

```js
const { mesh, bones } = scanned || makeRig(...);   // ← mesh 恒为 undefined
```

three.js 的 `Object3D.add(undefined)` **不报错、不抛异常、静默跳过**，
于是玩家只剩阴影 blob，而 NPC 都正常（NPC 那侧写对了
`{ mesh: scanned.model, bones }`）。排查这类“只差一个角色”的问题时，
先查 `root.children.length`，别猜渲染。

### 2. 扫描模型没有 `userData.baseColors`，也没有单一 `material`

`poseRig` 之外，受击闪红走的是顶点色：
`this.mesh.geometry.attributes.color.array`。对 `Group` 来说
`geometry` 是 `undefined`，一受击就 `TypeError` 把整个帧循环打断。
同理死亡淡出写 `this.mesh.material.opacity` 也不行。

正确做法：`baseColors` 存在才走顶点色分支，否则遍历
`mesh.traverse(o => o.material.emissive.setRGB(...))` 做自发光脉冲；
淡出同样要 `traverse` 逐材质改 `opacity`，并且补 `transparent = true`。

### 3. 死亡朝向必须用 `rotation.order = 'YXZ'`

倒地时同时设置 `root.rotation.x`（前倾 90°）和 `root.rotation.y`（朝向）。
three.js 的 Euler 默认是 `XYZ`——**先转 X 再转 Y**，于是偏航是绕着已经
倒下的身体的世界 Y 轴转，人不是“躺平”而是“侧躺并悬空”，看起来像飘着。

```js
this.root.rotation.order = 'YXZ';   // 先偏航、再前倾，才是平躺
```

判定是否真的躺平不要看包围盒：`Box3.setFromObject` 对蒙皮网格
**不考虑骨骼形变**，量出来的是绑定姿势的盒子。要读骨骼世界坐标：

```js
head.getWorldPosition(v);  // 头应在 0.25–0.35，脚在 0.10–0.15
```

尸体必须跳过 `move(dt)` 的重力步，否则 `root.position.y` 每帧被
拽回 0、又被斜躺公式抬起，尸体原地上下弹跳。横向速度单独衰减即可。

## CDP 验证陷阱（浪费了大量时间，务必记住）

用 `node xxx.js` 通过 CDP 打开 127.0.0.1:8080 做验证时，**标签页是
`document.hidden === true`**（Edge 在后台标签），浏览器把
`requestAnimationFrame` 节流到几乎不跑。此时 `n.deadT` 永远停在某个值、
“帧数 0”，会让人误以为游戏逻辑坏了。

症状与结论：

- `await new Promise(r => setTimeout(r, 2500))` 写在 `Runtime.evaluate`
  **内部**时，整个 evaluate 阻塞页面事件循环，rAF 一帧都不跑，测什么都是假的。
- 正确做法：在**同一个 WebSocket 会话**里先发

  ```js
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  ```

  （会立刻让 `document.hidden` 变 `false`），再把等待放在 Node 侧、
  用多次独立的 `Runtime.evaluate` 轮询状态。

会话关闭后焦点模拟失效；每次测试脚本都要自己重新 enable 一次。
