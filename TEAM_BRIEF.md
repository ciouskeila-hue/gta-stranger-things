# 团队开发说明：《霍金斯 · 第一季》m11–m42

目标：按剧本把剩下的全部任务做成能从头玩到尾的关卡（任务、演出、动画、对白、失败与回接）。
剧本：仓库根目录 `docs_script.md`（原件 `C:\Program Files\Netease\GameViewer\Download\霍金斯第一季_AAA游戏完整制作剧本.md`，只读，不要改）。
先读剧本开头的「全季推进」「两界规则与场地」「演出与操作约定」「警方追逐与实验室追捕」，再读你那一批的任务，最后读「关键段落镜头表」「制作与验收」里和你相关的行。

## 分批（一批一个代理，各写各的文件）

| 批次 | 任务 | 你能新建 / 修改的文件 |
|---|---|---|
| A | m11–m14（第三幕后半） | `web/lv-m11m14.js` `web/set-m11m14.js` `tests/m11m14/*` |
| B | m15–m20（第四幕） | `web/lv-m15m20.js` `web/set-m15m20.js` `tests/m15m20/*` |
| C | m21–m27（第五幕前段） | `web/lv-m21m27.js` `web/set-m21m27.js` `tests/m21m27/*` |
| D | m28–m33 | `web/lv-m28m33.js` `web/set-m28m33.js` `tests/m28m33/*` |
| E | m33a–m33e、m34 | `web/lv-m33a-m34.js` `web/set-m33a-m34.js` `tests/m33a-m34/*` |
| F | m35–m39（终局） | `web/lv-m35m39.js` `web/set-m35m39.js` `tests/m35m39/*` |
| G | m40–m42（尾声） | `web/lv-m40m42.js` `web/set-m40m42.js` `tests/m40m42/*` |

`web/level-registry.js` 已经登记好全部任务和顺序，**不要改**。

## 不许动的共享文件

`web/game.js` `web/levelkit.js` `web/level-registry.js` `web/prologue*.js` `web/act1*.js` `web/lv-m06m07.js` `web/lv-m08m09.js` `web/lv-m10.js` `web/set-m0*.js` `web/set-m10.js` `web/touch.js` `web/hero-motion.js` `web/assets/**`（模型、贴图、动作）。
确实需要改共享文件时：不要改，在最终报告里写清楚改哪里、为什么、改成什么，由主代理统一改。
不要 git commit / push，主代理审完统一提交。

## 怎么写一关（照抄现有关卡的结构）

参考 `web/lv-m10.js` + `web/set-m10.js`（最新、最完整），以及 `web/lv-m08m09.js`（一个文件里放两关的写法）。
- 模块导出 `createMission(api)`，里面 `const L = createLevel(api, cfg)`（`web/levelkit.js`），最后 `L.start(api.from || '<第一个检查点>')` 并 `return L`。
- `api.mission` 是当前任务 id（一个文件管多关，按它分支）。关卡结束调 `L.finish({ completed: true, next: '<下一关 id>' })`，`next` 按 CHAIN 顺序，最后一关 m42 不给 next。
- 剧本每个节拍标了【可玩】【演出】【混合】：演出用 `cine` + `shot({pos, look, mm, dur…})`，台词用 `say(谁, 原句)`；可玩段用 `L.canMove`、`L.addInteract`、目标文字和任务标记。**对白照剧本原句**，不要自己改写。
- 每关按剧本的检查点分段，`&from=<检查点>` 能直接从中间进。
- 布景放在 `set-<批次>.js`，叠在已有场景上（`act1-set.js` 的 `buildTown` 是霍金斯镇；实验室内景参考 `prologue-set.js`），坐标和已有地图对得上，剧本里写到的地点要有可辨认的布景。

## 动画

- 演员：`L.actor('<模型>', opts)`。可用模型在 `web/assets/models/people/`：`eleven` `eleven_coat` `mike` `mike_real` `nancy` `brenner` `carla` `eric` `claudia`（后三个是通用人物，换名字用，已有关卡就是这么做的，比如 `carla` 当乔伊斯）。
- 动作：`web/motions/` 下的现成动作（`ls web/motions` 看全表，比如 `hug_comfort_v1` `grief_kneel_v2` `flashlight_search_v1` `drive_car_v1` `aim_pistol_v1` `carry_person_v1` `crawl_fence_v1` `knock_pattern_v1` `look_up_fear_v1` …），用法看现有关卡里的 `actor.play(...)`。
- 没有现成动作的（递东西、握手、指向、摸墙等）：用 `lv-m10.js` 里的 `armIK` / `turnBone` 这类骨骼 IK 叠加做，不要加新的模型或动作文件。
- 怪物等没有模型的：用现有几何体拼，参考已有关卡怎么做的，宁可用剪影 + 光影藏起来，也不要露出明显的假东西。

## 必须做到（验收标准）

1. 每关从开头一路玩到 `finish`，控制台 0 报错。
2. 剧本里每关的「失败／回接」都要实现：做错时**明确报任务失败**（屏幕写清原因）并回到最近的检查点；**任何情况下都不能卡死**（序章维修门就出过这个问题：玩家没按预期做，流程一直等，任务卡住）。
3. 操作和已有关卡一致：WASD 移动、Shift 跑、E 互动、左键念力（十一）、退格 / Enter 跳过过场、空格翻台词。
4. MX250 级别的显卡上 ≥ 30 fps（测试时记录帧率）。
5. 剧本「关键试玩用例」「剧情查漏」里和你的任务有关的条目都要过。

## 测试

- 本地服务已经开在 `http://127.0.0.1:8080/`，直接进某一关：`?act1=<任务id>`，从检查点进：`&from=<检查点>`。
- **用你自己的无界面浏览器测**：`node C:\Users\pc\gta-pro.js <标签> <步骤脚本.js>`（自己开一个无界面 Edge、临时配置，跑完关掉；步骤脚本导出 `async T => {...}`，`T` 里有 `ev / tap / down / up / mouse / click / shot / sleep / waitFor / note`，看 `C:\Users\pc\gta-pro.js` 和 `tools/meshfix/tear-scan.js` 的写法）。截图在 `C:\Users\pc\nancy-shots\`。
  - 环境变量 `URL=http://127.0.0.1:8080/?act1=m11` 指定入口。
  - **不要碰 9341 端口那个 Edge 标签页**（主代理在用），也不要另开有界面的浏览器窗口。
- 每关至少：一次从头到尾的自动通关、一次失败路径（确认报失败并回到检查点）、关键节拍截图。截图要自己打开看，确认画面对、镜头没被墙挡、人物没穿模。
- 测试脚本放在 `tests/<批次>/`。

## 最终报告（交回主代理）

按任务逐个写：做了哪些节拍、检查点列表、通关测试和失败测试的结果、帧率、关键截图路径、已知问题。另外列出：需要改的共享文件（改哪里、改成什么）、新建的全部文件。没做完的要老实写没做完，不要写成已完成。
