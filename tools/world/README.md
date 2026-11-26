# tools/world — 地图扩充（world-expand 分支）

第一批：**远景**（地图边界外的山丘、树林、玉米地、铁路、水塔、电台塔）。只改 `buildTown` 场景（m01、m04 / m05，以及复用它的 m10、m11 / m12、m40–m42）。
地下室 / 拜尔斯家 / 警局这些烘好光照贴图的室内不动；地图本体 R（地面 x[−30, 230] × z[−250, 60]）里面也不动。

## 数据来源（底子）

| 用途 | 来源 | 许可 | 文件 |
|---|---|---|---|
| 高程 | USGS 3D Elevation Program (3DEP)，The National Map Elevation ImageServer `exportImage`，bbox −83.995, 33.270, −83.935, 33.320，300×250（约 19×22 m 一格） | 美国联邦政府作品，公有领域 | `usgs_dem.tif` |
| 铁路 / 溪流 / 塔 / 道路 | OpenStreetMap，Overpass 抽取（查询见 `overpass_query.txt`） | © OpenStreetMap contributors，ODbL 1.0（需署名；派生数据库同协议） | `osm_jackson.json` |

锚点：游戏里惠勒家 (0, 0) ↔ 佐治亚州杰克逊镇（Jackson, GA，霍金斯的主要取景地）Lummus St 一带 **33.2982 N, 83.9577 W**，正北 = 游戏 −z。
用到的真实要素：NS Atlanta South District 铁路（Norfolk Southern）、WJGA-FM (Jackson) 电台塔、两座通信塔、溪流（推断林地）、高程（山脊线）。
OSM 在这一片没有标林地 / 农田 / 水塔：林地按「溪流两侧 90 m + 坡度 > 7 %」推断，北 / 东侧接游戏里的米尔克伍德林子；玉米地放在推断为开阔、平坦、离镇子最近的一块；
水塔放在开阔地最高处（造型是美国小镇常见的四腿球罐，不对应某座真实水塔）。
谷歌地图 / 街景**没有**下载、缓存或导入任何东西。

## 映射

地图本体 R 外一点到 R 的最近边界点距离 d（真实米）压缩成 `d' = 105·(1 − e^(−d/105))`（近处约 1:1，远处几百米到几公里压进 105 m 环带，镜头远裁剪面 260 m 以内看得到）；高程相对边界点、×2 夸张（夜里雾中才读得出山脊线），离边 14 m 内渐变到 0，和地图本体的地面无缝接上。

## 流程（每一步都能单独重跑）

1. `node tools/world/zones_static.js` — 从 `web/act1.js`（levelM01 / levelM04）、`web/levelkit.js`、`web/act1-set.js`（TOWN）抠 walkTo / place / 骑车路线 / shot 机位坐标 → `zones_static.json`
2. `tests/world_trace.js` — 把 m01、m04（含 m05）从头「看」一遍（过场**不跳过**），每帧（≥ 50 ms）+ 每 0.1 s 兜底记录摄像机位姿和所有角色 / 单车 / 汽车位置 → `traces/<关卡>-watch.json`
3. `node tools/world/zones.js` — 静态坐标 + 轨迹（相邻采样连线）外扩 5 m（过场机位外扩 3 m）→ `zones.json`（1 m 栅格禁区）
4. `node tools/world/build_far.js` — 生成远景数据 → `web/world-far-data.js`（禁区压到的物体直接不生成）
5. `tests/world_probe.js`（URL 带 `&worldprobe=1`）— 分析：从每个过场机位渲染 id 缓冲（2.4:1 超宽 + fov 多 4°，角色 / 雨 / 半透明不当遮挡物，逐层剥离迭代），统计「远景不藏的话过场会拍到哪些物体」→ `probe-<关卡>.json`。
   结论是很多（树与树之间一层层透出来，m01 剥了 8 层还没收敛），按物体剔除会在可玩时留下大片空洞，所以**运行时在过场期间（`L.inCine` / `L.skipping`）把远景整组隐藏**（`world-far.js`，在 `scene.onBeforeRender` 里切，渲染列表建之前），可操作时才显示。
   这样连没录到的机位（别的屏幕比例 / 时序）、复用 buildTown 的后续关卡（m10、m11 / m12、m40–m42）的过场也一并保住。
6. `tests/world_probe.js`（`PROBE_VERIFY=1`，不带 worldprobe）— 校验：每个过场机位按真实运行时渲染 A，再把远景组从场景里拿掉渲染 B，逐像素比，期望 A = B；同机位「非过场」渲染 C ≠ B 的机位数说明这些机位本来拍得到远景（测试有效）→ `probe-<关卡>-verify.json`
7. `node tools/world/make_mask.js` — 汇总各关探测（只做统计）
8. `node tools/world/zonemap.js` → `zonemap.svg`（禁区图）
9. `tools/world/regress.ps1` — m01–m05 自动通关；`tests/world_shots.js` — 同机位改前（`&world=0`）/ 改后截图 + 帧率

`?world=0`：整个远景不建（= 改动前的代码路径），对比截图和出问题时回退都用它。

## 第一批的修正（看过第一版截图之后）

- **地面亮度对齐**：远景地面改用地图本体同一个材质（`S.groundMat`：落叶贴图 × 顶点色，MeshStandard）、同一套顶点色公式和世界坐标 UV。第一版用不带贴图的 Lambert 手调亮度，sRGB 贴图转线性后对不上，远景地面比镇子亮一截、俯瞰是一圈亮边。
- **补位面片树**：地图本体里的真树按 12 m 一格、70 m（雨天 44 m）外整格隐藏（`S.cullD`），镇子和远景树之间空出一圈。现在用同一批树位（`S.treeSpots`）生成面片树，真树那一格隐藏时才画（顶点着色器按格中心距离判断，和 `S.update` 的判断一致）。`?worldfill=0` 关掉。
- **外围地面**：环带外缘再往外铺到 1.4 km（约 2000 个三角形），内圈塞在环带外缘下面，高处 / 俯瞰机位不再看到「桌面模型」的边和下面的黑。
- **地平线雾光 + 远景的雾变薄**：天空背景是近黑色，雾色更亮，所以雾里的远景是「比天空亮的灰蓝剪影」，像贴的纸片。现在
  - 跟着镜头的雾光球只画在天空像素上，地平线 = 当前雾色，往上约 17° 淡到背景（`?worldsky=0` 关掉）；
  - 远景材质的雾深度扣掉 0.5 × 出界距离（R 边界上和镇子完全一样，接缝连得上），山脊、树线读得出来。
- **雾外不画**：每帧按雾的可见距离（FogExp2 的 2.15 / density）把整块方位、外围地面藏掉；面片树 / 玉米 / 补位树在顶点着色器里逐棵塌掉，省填充率（雨夜的 m04 林子里远景基本整圈都在雾外）。
- 以上全在远景组里，过场期间整组隐藏的机制不变，过场画面不受影响。
