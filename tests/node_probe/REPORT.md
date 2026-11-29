# 霍普 m04/m05「双脚悬空」「头颈反折」排查结论

## 结论先说

- **头颈反折**：有把握。不是重定向身高缩放 bug，是 `search_ground_v1`（跪地搜索）这条动作片段本身重定向到霍普骨架后，头相对胸口的角度本来就会跌到探测器阈值以下，而且只有霍普会触发——用同一套真实代码实测验证，证据确定。**没有改代码**，因为"修复"需要改动画素材配时或探测器阈值，超出本任务安全改动范围。
- **双脚悬空**：没有足够把握定位到单一代码路径。实测证明稳态行走时脚锁逻辑本身是对的（240 帧 0 次误判），问题应该出在转场/中断瞬间，但没能在无浏览器环境里复现出真实游戏里触发的那个确切时序。**没有改代码**。

## 1）链路分析（读代码部分）

### 霍普用的骨架 / profile
`game.js` 里 `createHeroMotion(mesh, src, scanned.mixamo ? 'mixamo' : 'scan', ...)`——用实测拿到的 `hopper.glb` 骨骼名（`mixamorigHips/mixamorigHead/...`）确认霍普走的是 **mixamo** 分支，不是最初怀疑的 `scan`。这点之前的结论里没提到，是本次实测新发现的。

### retargetClip() 的身高缩放到底缩放了什么
`web/hero-motion.js` L279-410：
- `ratio = T.hipH / S.hipH`（L317）**只缩放胯部的世界位移**（L347 `hipsPos.push(d)` 后面乘 `ratio`），不缩放任何骨骼的旋转角度。骨骼旋转是源骨世界旋转增量在两套坐标系间转换（L330-345），和 `ratio` 完全无关。
- 实测拿到霍普真实的 `ratio = 0.9397`（见下方"实测数值"），**小于 1**，也就是霍普按胯高算比源骨架（UE5 Manny）矮一点，不是偏高——直接推翻了"身高缩放把动作放大"的猜测方向。

### motion-life.js 脚部锁定 / liftT 链路
- `hipH`（L521）= `(hipY - toeY) * kS`，`kS` = `model.getWorldScale(_s).y`（L445，模型整体缩放，和 `retargetClip` 的 `ratio`是两个不同的量）。
- `hk = hipH / 0.95`（L522）是用胯高换算出来的"距离阈值缩放系数"，被摆动腿离地间隙 `liftT`（L612-618）、锁脚漂移阈值（L653/667/672/679/681）、下沉量（L707/710/711）等几十处共用。
- `liftT = rel * swing * 0.045 * hk`（L616）：`rel` 是"动画脚比身体快多少"，`swing` 是"没完全着地"的权重，`0.045` 是基准间隙（米），`hk` 按胯高缩放。**如果 `hk` 偏大，离地间隙会被同比放大**——但霍普的 `hk` 实测约 1.094（`hipH=1.0395/0.95`），比"身高缩放放大"假设需要的数值小得多，不足以单独解释日志里 6-19cm 的悬空量。
- `search` 这条动作明确不在 `PLANT_ACTS`（hero-motion.js L75，注释写明原因：锁了以后跪姿脚尖被钉在地面高度，会把"脚穿地"从 0.9s 恶化到 4s）。这是此前就有意识做的权衡，不是本次要修的东西。

### 头颈：两套系统分层叠加
- `motion-life.js` 的手势/站姿叠加层 `PoseLayer` 用 `UPPER` 过滤器（L273）**明确排除** `neck|head`（"手势不碰头颈，头交给看向"）。
- 但 `hero-motion.js` 的 `POWER_POSES`（含 `flashlight`）叠加轨道用的是 `LOWER_BODY` 过滤器（L95, L686）：`/hip|pelvis|leg|thigh|calf|knee|foot|ball|toe/i`——**没有排除 `neck|head`**。也就是说"手电"叠加动作本身带的头颈旋转，会和"看向"系统（`life.post()`，在它之后调用，L919）叠加在同一根骨骼上。
- 这个不一致确实存在，但实测（见 TEST C）显示它**不是**本案例的主因：开着手电叠加时头颈反折反而比不开手电时更轻一些，因为手电动作本身的头颈姿态是偏上扬的，部分抵消了 `search` 本身的低头幅度。

## 2）实测方式：拿到了确定性数值

**全程无浏览器、无游戏，纯 Node 跑通**：
- `web/vendor/three.module.min.js` 在 Node 下直接 `import` 可用（纯数学/数据类，没有依赖 DOM）。
- `GLTFLoader.js` 唯一的硬依赖是裸导入 `'three'`（import map 问题）和纹理加载用到 `self`/`createImageBitmap`/`Image`（浏览器 API）。都通过很薄的 polyfill/自定义 ESM resolve hook 绕过（纹理本身不需要，只报 warning 不报错）。
- `loadHeroMotions()` 内部用 `fetch(new Request(url))` 读相对路径的 `.glb`，Node 的 `Request`/`URL` 不认相对路径——补了一个 base URL + `fetch` shim，直接从磁盘读 `web/motions/**/motion-only.glb`。
- 之后**直接 `import` 真实的** `web/hero-motion.js`（`createHeroMotion`、`loadHeroMotions`）和它内部真实调用的 `web/motion-life.js`（`createLife`、`solveLeg`），没有重写/简化任何重定向或 IK 逻辑。
- 用真实 `GLTFLoader` 解析真实 `web/assets/models/people/hopper.glb`（54 根骨骼），用真实 `SkeletonUtils.clone()` 克隆出可摆姿势的实例，和真实的 `search_ground_v1`、`flashlight_search_v1` 动作片段一起跑。

脚本：`tests/node_probe/measure_hopper.mjs`（新建，未提交）。

## 3）具体实测数值

### retarget 基本信息（直接读 `motion.info`）
```
profile: mixamo, hipH: 1.0395, ratio: 0.9397（<1，比源骨架矮，不是放大）
groundLift: idle -0.0159, walk -0.011, run 0.0991
posture(idle): lean 9.5°, gaze -13.7°, neck 21.9°
```

### 头颈反折（`up = (head.y - chest.y) / |head-chest|`，探测器阈值 `< 0.25` 才算反折，公式与 `tests/anim_probe.js` L119 完全一致）
| 场景 | 最低 up 值 | 跌破阈值的时长 |
|---|---|---|
| 待机 idle（基线） | 0.97 | 0 |
| **search 单独播放**（不开手电叠加） | **0.06–0.14** | 约 3.0–3.5 秒（clip 总长约 6.67s） |
| **search + flashlight 叠加**（m04/m05 实际代码路径） | **0.11–0.19** | 约 1.4–2.1 秒 |
| 对照：`pickup`（另一个弯腰动作） | **0.29**（始终没跌破阈值） | 0 |

**关键证据**：`search` 单独播放就已经跌破阈值，开手电叠加反而比不开更轻微——说明头颈反折的根因是 `search_ground_v1` 这条动作片段重定向到霍普骨架后头部低头幅度本身就很深，不是叠加层冲突放大的。而 `pickup` 这种同样是弯腰拾取的动作并不会跌破阈值，证明问题是 `search` 这条素材特有的，不是"任何跪姿动作在霍普身上都会反折"的通用现象。

真实出现场景：`act1.js` 里 `act(x, z, 'search', 2.6)` 只锁 2.6 秒 `canMove`，但动作片段本身长约 6.67 秒；2.6 秒时头部 up 值实测约 0.27-0.29，正处在阈值边缘的深跪姿态，之后仍按自己的节奏继续播放、继续下探到 0.13-0.18，直到约第 5 秒才回正——这段时间如果角色保持站立不动（游戏里霍普确实在原地跪着记录鞋印），探测器就会在 `clip: search` 下持续记录头颈反折，与日志里 `t0≈81-117s` 几十次记录完全吻合。

日志里另有 27 次 `clip: idle` 的头颈反折记录（m04-3/m05-1/m05-4 相位附近，`max` 集中在 0.22-0.25，正好卡在阈值边缘）：实测复现了这个机制——`search` 动作的淡出权重 `aw` 掉到探测阈值以下时，`anim_probe.js` 自己的 clip 判定逻辑（`(pl && ...) || (speed>0.2 ? 'loco' : 'idle')`）会把仍处在低头姿态但 `motion.playing` 已经变成 `null` 的那几帧误标成 `idle`，不是真的待机动作出了问题。

### 骨骼跳帧（shinL, ov=flashlight, reach=0.00/0.00）
实测"待机→开手电叠加稳定→播放 search"这条路径，`shinL`（`mixamorigLeftLeg`）单帧旋转增量最大 24.4°，远低于判定阈值 55°，**没能复现**。日志里 `max≈70-71°` 的真实触发条件应该更复杂（很可能牵涉走→跪转换瞬间的朝向突变，或大帧耗时 stall——两份探针日志里都记录了 `stalls: 8/17`），受限于时间没有继续深挖，列为未确认项。

### 双脚悬空（`lo > 0.06` 米，脚底网格离地高度，排除 `speed<2.4` 以外场景）
- 实测用骨骼位置近似（脚踝骨相对站立基线的抬升量），稳态行走 1.6 m/s、240 帧（10 秒）里，游戏自己的锁脚状态（`life.debug.feet[i].lock`）判定"应该着地"的帧，抬升量 **0 次**超过 6cm 阈值——锁脚/离地间隙逻辑在稳态行走下是对的。
- 跑去检验"face() 瞬间转身触发 jumped 重置双脚锁定"和"act() 2.6 秒后玩家立刻走开被迫快速淡出"两个转场假说：前者 `face()` 是平滑插值不是瞬间转向，命中 `jumped`（单帧转向 >1.3 rad）概率低；后者实测显示走开反而让角色更快地淡回站立姿势，不会加重悬空。两个转场假说都没能在实测里坐实。
- 结论：双脚悬空应该也是转场类问题（日志里的时间点都卡在关卡阶段切换附近），但没能在无浏览器环境里精确复现出真实触发路径，**没有定位到确定的单一代码行**。

## 4）是否改了代码

**没有改动** `web/hero-motion.js`、`web/motion-life.js` 或任何游戏代码。

理由：
- 头颈反折证据链完整、可重复，但"修复"意味着要改动画素材本身的截取范围/配时，或者放宽探测器阈值——两者都不是"明确限定、不影响其他角色"的安全小改动（改探测器阈值会影响所有角色的判定基准；改 `search` 素材配时需要确认不会影响其他用到同素材/同 `act()` 模式的关卡，本次没有逐一排查）。
- 双脚悬空没有定位到确定的单一代码路径，按任务要求不能硬改。

新增的唯一文件是测试脚本（未提交 git，按要求）：
- `tests/node_probe/measure_hopper.mjs`（头/脚数值采样主脚本）
- `tests/node_probe/three_loader.mjs`（Node 自定义 resolve hook，把 `'three'` 裸导入指到本地 `three.module.min.js`）
- `tests/node_probe/test_import.mjs`、`tests/node_probe/test_import2.mjs`（调试过程中的最小复现脚本，可删可留，不影响其他代码）

## 5）复测

本次没有改动任何游戏逻辑代码，因此没有"改前/改后对比"的复测——上面第 3 节的数字就是对真实代码路径的首次且唯一一次测量，可以直接当作现状基线。

## 后续想证实可以怎么做
1. 头颈反折：如果想修，最小改动方向是把 `act(printPts[ix].x, printPts[ix].z, 'search', 2.6)` 的等待时长对齐到动作片段实际抬头回正的时间点（实测约 5 秒），或者在 `anim_probe.js` 里把 `search`/`kneel` 类动作单独放宽阈值——这两条路线本次都没有动，需要先确认改时长不会影响 m04/m05 的节奏手感。
2. 双脚悬空：建议在真实浏览器/游戏里加一次临时 console 打点（在 `motion-life.js` L683 `l.locked=false` 分支和 `jumped` 判定处打印时间戳+状态），对照探针日志的 `t0` 精确到 0.1 秒级，才能真正锁定触发瞬间；本次 Node 环境没有游戏的完整关卡状态机（`L.canMove`/`act()`/摄像机切换时序），无法在不接入关卡脚本的情况下精确复现。

## 6）改动后复测（本次新增，2025 节点时间顺序：先滤镜一致性修复，再头颈反折专项夹紧）

本节是对上面第 4）节结论的更新：**这次确实改了代码**，分两处，范围都严格限定，用 `measure_hopper.mjs`（未改动其测试逻辑本身）在改前/改后分别跑出数值对比，另外新增 `measure_other_poses.mjs` 做跨角色/跨姿态回归，全程仍然无浏览器、无渲染、纯 Node。

### 改动 1：`hero-motion.js` POWER_POSES 叠加过滤器与 `motion-life.js` 的 `UPPER` 对齐

**背景**：`motion-life.js` L273 的手势/站姿叠加层 `UPPER` 过滤器排除 `hip|pelvis|leg|thigh|calf|knee|foot|ball|toe|neck|head`（头颈交给“看向”系统）；但 `hero-motion.js` L95/L686 的 `POWER_POSES`（含 `flashlight`）叠加过滤器 `LOWER_BODY` 只排除下半身，没排除 `neck|head`，两套叠加系统不一致。

**改动**：新增 `OVERLAY_EXCLUDE = /hip|pelvis|leg|thigh|calf|knee|foot|ball|toe|neck|head/i`，只用在 `POWER_POSES` 叠加轨道构建处（原 L686，现调用处），`LOWER_BODY` 原定义保留不删（避免影响任何引用它的地方——实测确认目前只有这一处引用，改动后已无其他引用）。这一步**不影响** `search` 单独播放（那条路径根本不走叠加层），只影响同时开着 `flashlight`/`tk_hold`/`wave_up`/`aim_pistol` 叠加时头颈轨道是否被叠加动作本身的旋转污染。

**量化（霍普 hopper.glb，mixamo 分支）**：

| 场景 | 改前 min up | 改前跌破 0.25 时长 | 改后（仅改动1）min up | 改后跌破时长 |
|---|---|---|---|---|
| search 单独播放 | 0.079 | 3.38 s (81/160帧) | 0.076 | 3.33 s (80/160帧，基本不变，符合预期——该路径不经过叠加层) |
| search + flashlight 叠加（m04/m05 实际路径） | 0.124 | 1.79 s (43/160帧) | **0.190** | **0.58 s (14/160帧)，变轻但仍未达标** |
| 对照 pickup（无叠加） | 0.316 | 0 | 0.293 | 0（无回归，在跑间噪声范围内） |

结论：改动 1 单独做，方向正确（手电叠加头颈污染确实加重了反折），但**不足以让 search+flashlight 稳定 ≥0.25**，因为 `search` 这条底层动作数据本身低头幅度就很深，不开叠加也已经跌到 0.076。所以还需要改动 2。

**跨角色/跨姿态回归（`measure_other_poses.mjs`，改动 1 落地后立即跑的）**：对霍普和 `brenner.glb` 两个角色分别测了 `aim_pistol`/`tk_hold`/`wave_up`/`flashlight` 四种叠加姿态 + `pickup`/`wave` 两条独立 clip，全部结果都在 idle 附近正常范围（0.85–0.99），无 NaN、无姿态崩塌，和改动前数值一致（差异在跑间噪声内）——确认过滤器统一化没有破坏其他叠加姿态或其他角色。

### 改动 2：`search` 专用头颈夹紧（只影响 `search_ground_v1`，不改动画素材本身）

**方案选择依据**：按任务要求，只考虑“改动范围小且只影响 `search_ground_v1`”的方案。排除了：
- 直接改 `retargetClip()` 里逐帧烘焙的本地旋转数组——会牵涉未经充分验证的 FK 积分/swing-twist 分解，且作用在素材烘焙阶段，出错时无法在 Node 里用现成的 `postureOf` 公式交叉验证姿态是否合理。
- 放宽探针阈值 0.25——会影响所有角色/所有动作的判定基准，不符合“只影响 search_ground_v1”的要求。
- 改 `act(..., 'search', 2.6)` 的等待时长——探针显示低头远在 2.6 秒窗口之外也会发生（TEST B/E 显示单独播放、不受 2.6 秒窗口影响时也跌破），改等待时长治标不治本，而且会动 `act1.js` 关卡节奏，范围不算“小”。

**采用方案**：复用 `hero-motion.js` 里已有的、逐帧在**世界空间**对头/颈做闭环校正的机制（`applyPosture`/`applyFixTo`/`rotWorld`，createHeroMotion 内部闭包，和 `postureOf` 用的是同一套世界空间测量口径）。在 `update(dt, speed)` 的 `applyPosture(...)` 调用之后、`life.post(...)` 之前，新增一段严格用 `curId === 'search'` 门控的迭代夹紧：每帧最多迭代 18 次，每次用和探针完全一致的公式测 `(head.y - chest.y) / |head-chest|`，若低于安全线 `SAFE_UP = 0.30`（比探针阈值 0.25 留出余量），绕世界 lateral 轴把 `neck`/`head` 各转一半角度顶回去，单次迭代限幅 10°，直到达标或迭代上限。只读 `RR.head`/`RR.neck`/`RR.spine`（角色无关的角色 role，不是硬编码骨名），不改变 `search` 以外任何 `curId`，不写回动画片段数据本身。

**量化（霍普，改动 1 + 改动 2 都生效后）**：

| 场景 | 改前（无任何改动）min up / 跌破时长 | 改动1+2 后 min up / 跌破时长 |
|---|---|---|
| search 单独播放 | 0.079 / 3.38 s | **0.285 / 0.00 s** |
| search + flashlight 叠加（m04/m05 实际路径） | 0.124 / 1.79 s | **0.285 / 0.00 s** |
| search 在 `act()` 2.6s canMove 释放瞬间（TEST E） | 跌破窗口 36/60 帧 | **0/60 帧** |
| search→走动 立即淡出（TEST G，player 2.6s 后立刻走开） | 0/48（这个场景改前也没问题） | 0/48（不变） |
| 对照 pickup（未被 `curId==='search'` 门控覆盖） | 0.316 | 0.305（无回归，跑间噪声内） |

**跨角色/跨姿态二次回归**：`measure_other_poses.mjs` 在改动 2 落地后重跑，霍普与 `brenner.glb` 的 `aim_pistol`/`tk_hold`/`wave_up`/`flashlight` 叠加 + `pickup`/`wave` 独立 clip 数值与改动前几乎一致（0.85–0.99 / pickup 0.30 左右 / wave 0.91–0.93），因为这些路径的 `curId` 都不等于 `'search'`，新增代码对它们是死代码，不会执行。

**结论**：霍普 m04/m05 的头颈反折在 Node 实测里已验证可稳定修复（两种触发场景 min up 都 ≥ 0.25，且有余量），跨角色/跨 clip 回归无异常。**仍未在真实浏览器/游戏里用渲染画面肉眼确认头部转动是否自然不突兀**——本任务禁止渲染和启动游戏，这一步留给后续人工在游戏里过一遍 m04/m05 的 search 段确认视觉效果（迭代夹紧每帧限幅 10°、总迭代上限 18 次，理论上不会有肉眼可见的瞬间甩头，但没有画面验证过）。

### 新增文件

- `tests/node_probe/measure_other_poses.mjs`（跨角色/跨姿态回归探针，复用 `measure_hopper.mjs` 同一套 fetch/Request shim）。
- 本次运行产生的若干 `*_output.txt` 日志文件（`baseline_run_output.txt`、`after_filterfix_output.txt`、`after_clamp_output.txt`、`after_clamp_final_output.txt`、`other_poses_output.txt`、`other_poses_after_output.txt`）留在 `tests/node_probe/` 目录下作为原始运行记录，不提交 git（按任务要求只提交 `hero-motion.js`、本报告、新增的 node_probe 脚本）。

