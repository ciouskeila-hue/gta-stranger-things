# 3D 动作库与重定向管线 — 交接文档 (已全面升级为 Uthana 付费商业文生 3D 动作)

> 交接日期：2026-11-21  
> 核心目标：解决剧情对话「双手插兜、假动作、原地踏步滑步」问题，提供高质量真人级 3D 骨骼动作，剧情播放 BVH、播完平滑切回程序化。  
> **重大架构变更**：已**全面弃用**开源视频转动作管线（ExMR / Mixkit / ZeroGPU），升级为 **Uthana 商业闭源付费文生 3D 动作 API**，彻底解决配额熔断、代理封禁与长镜头走路滑步问题。

---

## 0. 一句话现状

1. **Uthana 文生 3D 动作全流程跑通并已实测**：Prompt 描述 → Uthana API → 原生 `.bvh`（带 `in_place=True` 原地约束）→ Godot 骨骼重定向。
2. **密钥与环境已配置完成**：
   - Uthana API Key 从项目根目录 `.env` 或本地 `tools/uthana_config.json` 读取。密钥不应写入文档、日志或提交记录。
   - 商业账号状态已验证：`Individual - Liu`，现存有效 PAYG 充值余额（\$4.90+），支持按秒计费的 Text-to-Motion 3.0 / Diffusion-v2 模型。
3. **之前卡住的 6 条任务片段已全部补齐生成**：
   - `girl_dance_park`、`girl_dance_energetic`、`girl_dance_flowers`、`yoga_stretch_neck`、`tibetan_bowl_meditation`、`girl_walk_flowers` 已由 Uthana 生成完毕并入库。
4. **Godot 审查探针实测 100% 满分**：
   - 骨骼重定向表 [`godot/scripts/bvh_retarget.gd`](file:///c:/Users/pc/gta-web/godot/scripts/bvh_retarget.gd) 已补充 Uthana / UE 骨骼命名规范（`pelvis`, `spine_01..05`, `clavicle_l/r`, `upperarm_l/r`, `hand_l/r` 等）。
   - 探针检测全部达到 **20/20 人形骨骼全满映射**，手部摆动行程达 0.12–1.25 米，全部 **CRITIQUE PASS**。
   - 根骨骼位移检测：`peak_m = 0.00m`, `net_m = 0.00m`，完全消除走路片跑步机滑步缺陷。
5. **剧情导演池已扩充入库**：[`godot/scripts/director.gd`](file:///c:/Users/pc/gta-web/godot/scripts/director.gd) 的 `BVH_PACES`（`beat`、`explain`、`listen`）已纳入新动作。

---

## 1. 核心相关文件（全部在 `C:\Users\pc\gta-web`）

| 文件 | 作用 |
|---|---|
| [`.env`](../.env) | API 密钥持久化，文件仅保存在本地且不得提交 |
| [`tools/uthana_config.json`](file:///c:/Users/pc/gta-web/tools/uthana_config.json) | Uthana 端点与服务配置 |
| [`tools/uthana_pipeline.py`](file:///c:/Users/pc/gta-web/tools/uthana_pipeline.py) | **Uthana 文生 3D 动作核心生成管线**。支持单条 prompt、批量批处理、原地动作控制及 BVH 自动导出 |
| [`tools/clips_uthana.txt`](file:///c:/Users/pc/gta-web/tools/clips_uthana.txt) | 批处理文生动作清单（`<文件名.bvh> <英文 prompt 描述>`） |
| [`godot/scripts/bvh_retarget.gd`](file:///c:/Users/pc/gta-web/godot/scripts/bvh_retarget.gd) | **世界空间偏差重定向核心**。已融合 CMU、SMPL-X 以及 Uthana/UE 人形骨骼映射 |
| [`godot/scripts/bvh_loader.gd`](file:///c:/Users/pc/gta-web/godot/scripts/bvh_loader.gd) | BVH 解析（多层通道解析、异常帧检测与平滑修复） |
| [`godot/scripts/rig.gd`](file:///c:/Users/pc/gta-web/godot/scripts/rig.gd) | `play_bvh(path, blend, loop)` / `stop_bvh()` 骨骼动画融合 |
| [`godot/scripts/director.gd`](file:///c:/Users/pc/gta-web/godot/scripts/director.gd) | 剧情台词对齐与表演节奏池：`BVH_PACES`、`bvh_clip_for()` |
| [`godot/probe_bvh_team_critique.gd`](file:///c:/Users/pc/gta-web/godot/probe_bvh_team_critique.gd) | 团队审查探针，无头启动 Godot 逐一校验骨骼映射数与双手位移行程 |
| [`tools/bvh_hips_travel.py`](file:///c:/Users/pc/gta-web/tools/bvh_hips_travel.py) | 根骨骼漂移测量脚本（计算峰值、净位移及 m/s 速度，阻断跑步机滑步） |
| [`godot/assets/anim/bvh/`](file:///c:/Users/pc/gta-web/godot/assets/anim/bvh/) | 正式 BVH 动作资源存放目录 |

### 解释器与命令运行

运行环境使用项目自带的虚拟环境（已安装 `uthana 0.9.0`）：

```powershell
$py = "C:\Users\pc\gta-web\toolchain\venv\Scripts\python.exe"

# 单条 prompt 生成 BVH (默认 in_place=True，根位移原地锁定)
& $py tools\uthana_pipeline.py --prompt "a person talking passionately with hands gesturing" --out godot\assets\anim\bvh\talk_passion.bvh --length 3.5

# 批处理清单生成
& $py tools\uthana_pipeline.py --batch tools\clips_uthana.txt --outdir godot\assets\anim\bvh --length 3.5

# 运行 Godot Headless 探针全量扫描
cd C:\Users\pc\gta-web\godot
& C:\Users\pc\gta-web\tools\Godot_v4.7.2-stable_win64_console.exe --headless -s "res://probe_bvh_team_critique.gd"
```

---

## 2. 为什么淘汰开源视频转动作方案，改用 Uthana

历史试错结论沉淀（切勿回退到旧路）：

### 2.1 开源视频转动作（ExMR / Mixkit）的致命痛点
1. **配额与网络硬墙**：
   - Hugging Face ZeroGPU 免费额度是按 runs limit 与申请时间强制截断的，匿名 IP 跑 10 条左右即报 `ZeroGPU runs limit exceeded`。
   - 依赖的 BrightData 轮换代理已于 2026-11-20 发生 `407 Account is suspended` 账号封禁，局域网直连或普通代理无法提供多 IP 轮换。
2. **素材源质量残缺**：
   - 免费视频库 Mixkit 存在大量缺档返回 111 字节的空白文件。
   - 即使视频下载成功，视频中人物经常坐着、手部出画或静止不动（如 `therapist_talking` 双手行程仅 0.004m），投入产出比极低。
3. **根骨骼位移丢失导致的“跑步机滑步”**：
   - 视频估算出的骨骼带有世界坐标推进（如前行 18 米）。
   - 但游戏内的剧情对话系统 [`rig.gd`](file:///c:/Users/pc/gta-web/godot/scripts/rig.gd) 只承载骨骼旋转、抛弃根位移，直接播放会导致双腿行走而身体被锁在原地，产生极度尴尬的冰面滑步。

### 2.2 Uthana 商业文生 3D 动作的决定性优势
1. **定向可控（Prompt Directing）**：
   - 想要“双手大幅挥舞辩论”、“颈部拉伸”、“冥想呼吸”，直接文本精准提示词生成，完全避免视频素材不可控的手部静止。
2. **原生原地骨骼锁定（`in_place=True`）**：
   - Uthana API 原生支持 `in_place: true` 参数，模型在空间中心表演，根骨骼净位移精确为 **0.00 m**，与 Godot 对话立足点 100% 契合。
3. **直接导出 `.bvh` 格式**：
   - 无需在 Blender 中二次中转 FBX 烘焙骨骼，直接下载高精度工业级 BVH。
4. **工业级 Humanoid 骨骼标准**：
   - 骨骼命名符合 Unreal / Humanoid 规范，包含完整脊柱链（`spine_01..05`）与完整手指链，重定向映射达到 20/20 满分。

---

## 3. 骨骼重定向适配与避坑规范

在 [`godot/scripts/bvh_retarget.gd`](file:///c:/Users/pc/gta-web/godot/scripts/bvh_retarget.gd) 中已实装的规则：

### 3.1 Uthana / UE 骨骼映射表
```gdscript
"pelvis": "Hips",
"spine_01": "Spine",
"spine_02": "Chest",
"spine_03": "UpperChest",
"spine_04": "UpperChest",
"spine_05": "UpperChest",
"neck_01": "Neck",
"neck_02": "Neck",
"head": "Head",
"clavicle_l": "LeftShoulder",
"upperarm_l": "LeftUpperArm",
"lowerarm_l": "LeftLowerArm",
"hand_l": "LeftHand",
"clavicle_r": "RightShoulder",
"upperarm_r": "RightUpperArm",
"lowerarm_r": "RightLowerArm",
"hand_r": "RightHand",
"thigh_l": "LeftUpperLeg",
"calf_l": "LeftLowerLeg",
"foot_l": "LeftFoot",
"ball_l": "LeftToes",
"thigh_r": "RightUpperLeg",
"calf_r": "RightLowerLeg",
"foot_r": "RightFoot",
"ball_r": "RightToes",
```

### 3.2 严禁修改的关键算法（避坑守则）
1. **世界空间偏差公式不可更改**：
   源骨骼与目标骨骼静态绑定姿态相差甚大（大腿往往相差 180°）。必须采用世界空间偏差矩阵运算：
   `deviation(t) = src_global(t) * src_global(rest)^-1`，绝不能改用局部旋转相乘。
2. **父骨骼拓扑优先级**：
   必须严格按父到子顺序计算全局 Transform。若逆序计算，会导致父子骨骼采样混帧，产生严重的关节剪切。
3. **`_spine_slots` 脊柱索引兼容**：
   已更新支持小写 `pelvis` 作为根节点。脊柱骨骼根据距骨盆拓扑深度分配槽位，避免多重骨骼重复覆盖。

---

## 4. 全库动作验证实测表（Godot 探针最新全量实跑）

运行 `probe_bvh_team_critique.gd` 扫描结果（含旧库保留片段与 Uthana 全新生成片段）：

| 动作文件名 | 来源 | 映射关节数 | 左/右手行程 (m) | 判定 | 适用场景 |
|---|---|---|---|---|---|
| `girl_dance_energetic.bvh` | **Uthana 文生** | **20** | **0.731 / 1.245** | **PASS** | 高能量肢体表达 |
| `girl_dance_park.bvh` | **Uthana 文生** | **20** | **0.236 / 0.448** | **PASS** | 舒展手势表达 |
| `girl_dance_flowers.bvh` | **Uthana 文生** | **20** | **0.124 / 0.220** | **PASS** | 柔和抒情解释 (`explain`) |
| `yoga_stretch_neck.bvh` | **Uthana 文生** | **20** | **0.343 / 0.386** | **PASS** | 身体拉伸 (`beat`) |
| `tibetan_bowl_meditation.bvh` | **Uthana 文生** | **20** | **0.199 / 0.311** | **PASS** | 静止倾听与平复 (`listen`) |
| `girl_walk_flowers.bvh` | **Uthana 文生** | **20** | **0.740 / 0.809** | **PASS** | 原地休闲互动 |
| `uthana_test_stretch.bvh` | **Uthana 文生** | **20** | **0.384 / 0.354** | **PASS** | 站立拉伸测试 |
| `argue_strong.bvh` | CMU 精选 | 20 | 0.101 / 0.036 | PASS | 激烈争吵 (`argue`) |
| `explain_a.bvh` / `explain_b.bvh` | CMU 精选 | 20 | 0.121 / 0.180 | PASS | 讲解沟通 (`explain`) |
| `idle_long.bvh` / `idle_shift.bvh` | CMU 精选 | 20 | 0.140 / 0.148 | PASS | 站立倾听 (`listen`) |
| `story_12.bvh` ~ `story_20.bvh` | CMU 精选 | 20 | 0.109 / 0.537 | PASS | 叙事重点 (`beat`) |
| `man_talking_chroma.bvh` | ExMR 精选 | 20 | 0.038 / 0.102 | PASS | 说话解释 |
| `person_stretch_beach.bvh` | ExMR 精选 | 20 | 0.396 / 0.481 | PASS | 停顿拉伸 |

---

## 5. 剧情导演系统池配置与扩容

在 [`godot/scripts/director.gd`](file:///c:/Users/pc/gta-web/godot/scripts/director.gd) 的 `BVH_PACES` 映射中，已更新包含经过验证的原地 Uthana 动作：

```gdscript
const BVH_PACES := {
	"argue": ["quarrel_a", "quarrel_a2", "quarrel_b", "quarrel_b2", "argue_strong"],
	"explain": ["explain_a", "explain_b", "teach", "man_talking_chroma", "girl_dance_flowers"],
	"beat": ["story_11", "story_12", "story_13", "story_14", "story_15",
		"story_16", "story_17", "story_18", "story_19", "story_20",
		"person_stretch_beach", "yoga_stretch_neck"],
	"point": ["point_a", "point_b"],
	"listen": ["stand_look", "idle_shift", "idle_calm", "idle_long", "idle_short", "tibetan_bowl_meditation"],
}
```

---

## 6. 后续扩充与维护工作流

若剧情需要更多特定演出动作（例如特定手势、抱胸、叹气、挥手）：

1. **构思英文 Prompt**：
   - 必须包含手势意图，如 `"a person talking calmly with clear hand gestures while standing in place"`。
2. **执行生成命令**：
   ```powershell
   & "C:\Users\pc\gta-web\toolchain\venv\Scripts\python.exe" tools\uthana_pipeline.py `
       --prompt "<你的提示词>" `
       --out godot\assets\anim\bvh\<动作名称>.bvh `
       --length 4.0
   ```
3. **执行验收探针**：
   ```powershell
   cd C:\Users\pc\gta-web\godot
   & C:\Users\pc\gta-web\tools\Godot_v4.7.2-stable_win64_console.exe --headless -s "res://probe_bvh_team_critique.gd"
   ```
4. **填入导演池**：
   在 `godot/scripts/director.gd` 对应的 `BVH_PACES` 分类中增加该动作名称即可。
