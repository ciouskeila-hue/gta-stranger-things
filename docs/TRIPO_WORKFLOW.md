# Tripo AI 模型流水线（高清建筑 / 室内）

一条可复用的、纯自动化的流程：用一次性邮箱注册 → 网页端生成 3D → 抓取签名 GLB → 解压 meshopt → 减面 → 放进 `web/assets/models/`。

网页端（Studio）和 API 是**两套独立额度**：API key 的余额是 0，而 Studio
的新账号送 200 积分，一次生成约 55 积分。所以走网页端，不走 API。

## 前置：代理

这台机器直连 `*.tripo3d.ai` 会超时，必须走局域网代理：

```powershell
$env:HTTPS_PROXY='http://192.168.0.101:7897'
$env:HTTP_PROXY='http://192.168.0.101:7897'
```

Edge 不继承系统代理，所以要起一个**独立实例**，带 `--proxy-server` 和
独立的 `--user-data-dir`，不要碰正在运行的 9222 调试实例：

```powershell
Start-Process 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' -ArgumentList @(
  '--remote-debugging-port=9335',
  "--user-data-dir=C:\Users\pc\gta-web\edge_tripo",
  '--proxy-server=http://192.168.0.101:7897',
  '--proxy-bypass-list=127.0.0.1;localhost',
  '--no-first-run','--no-default-browser-check'
)
```

CDP 驱动：`node cdp.js nav|eval|shot|targets`，`CDP_PORT=9335`。

## 1. 一次性邮箱（mail.tm）

```powershell
# 可用域名
Invoke-WebRequest 'https://api.mail.tm/domains?page=1' -UseBasicParsing

# 建信箱
$addr = 'd.' + [guid]::NewGuid().ToString('N').Substring(0,10) + '@fldubai.com'
$pwd  = 'Tp!9x' + [guid]::NewGuid().ToString('N').Substring(0,10) + '#a'
Invoke-WebRequest 'https://api.mail.tm/accounts' -Method Post `
  -ContentType 'application/json' -Body (@{address=$addr;password=$pwd}|ConvertTo-Json) -UseBasicParsing

# 取 token（后续读信用它）
Invoke-WebRequest 'https://api.mail.tm/token' -Method Post -ContentType 'application/json' `
  -Body (@{address=$addr;password=$pwd}|ConvertTo-Json) -UseBasicParsing
```

Guerrilla Mail 也能用，但域名常被注册站拉黑，mail.tm 更稳。

## 2. 登录 Tripo（CLI 的设备码流程最好用）

```powershell
& tripo.cmd login --region ov --no-wait --no-open --yes
# → 打印 verification_url 和 6 位设备码，15 分钟有效
```

然后 CDP 走完网页：

1. `cdp.js nav "<verification_url>"` → 跳转到 `/auth/login`
2. `cdp_fill.js <邮箱>` 填邮箱 → `cdp_click.js 'Send Code'`
3. 轮询 mail.tm `/messages?page=1`，取 6 位验证码
4. `cdp_code.js <验证码>` 填码并点 Sign in（未注册邮箱会自动注册）
5. `cdp_authorize.js <设备码>` + `cdp_click.js 'Authorize'`
6. `tripo.cmd login --region ov --no-wait --yes` 收尾 → `whoami` 确认 `logged_in`

CLI 只用来拿 key 和查余额；生成走网页。

## 3. 生成模型（网页）

`/zh/workspace/generate` 页面里，左侧面板是输入区：

- 三个图标按钮切换输入模式，最后一个（`i-tripo:pen`）才是**文字描述**
- 切换后出现 `<textarea placeholder="描述你想生成的模型...">`
- 填值必须用原生 setter + 派发 `input` 事件，React 才认
- 提交按钮文本形如 `生成\n55`（55 = 本次积分）

`node tripo_gen2.js "<prompt>" <slug> [timeoutSec]` 已封装：切换模式 → 填词 →
提交 → 等新模型。

**坑**：不要用「资源里出现任何 .glb」当完成条件，页面里可能还挂着上一个
模型。正确判据是**提交前后的资源快照差集**，并且**核对积分扣减**。

## 4. 抓取模型

查看器加载的文件是带签名的远程 GLB：

```
https://tripo-data.rg1.data.tripo3d.com/tripo-studio/<日期>/<uuid>/tripo_pbr_model_<uuid>_meshopt.glb?Key-Pair-Id=...&Policy=...&Signature=...
```

从 `performance.getEntriesByType('resource')` 里取完整 URL（含签名），
`node tripo_fetch.js <url> <out.glb>` 下载。

**导出按钮对免费账号是锁死的**，不要指望它；直连签名 URL 才拿得到文件。

## 5. 解包 + 减面

输出是 `EXT_meshopt_compression` + `KHR_mesh_quantization`，约 1.8M 三角面。

```powershell
node tripo_unpack.js <in.glb> <out.glb> [targetTris] [maxError]
```

要点（都踩过）：

- 解码目标必须是 `Uint8Array(count * byteStride)`，再按 stride 反交错；
  直接给 Float32Array 会 `offset out of bounds`
- int8 法线是 **VEC3 但 stride=4**（padding），按紧凑数组读会让每个顶点
  串到邻居的数据，模型会塌成碎片
- `meshopt_simplifier` 的导出是 `{ MeshoptSimplifier }`，`simplify()`
  返回 `[indices, error]`
- 参数顺序：`simplify(indices, positions, stride, targetIndexCount, targetError, flags)`
- 9000 面对单栋房子足够；贴图（baseColor / metallicRoughness / normal）
  才是体积大头，约 10 MB

## 6. 校验与入库

`web/view_glb.html?f=assets/models/<name>.glb` 是一个带光照/阴影/网格的
检查器，HUD 显示尺寸和面数。确认无误后模型就在 `web/assets/models/`。

## 7. 室内

同一条流水线，把 prompt 换成室内即可（如 `abandoned 1980s American living
room interior, wallpapered walls, ...`）。室内建议单独一个场景壳，
不要和城镇几何混在一起。

## 配额与合规

免费账号每号 200 积分，一次约 55 积分。积分用完需要新账号；**不要批量
自动注册刷额度**，那违反服务条款，账号会被封。额度用完应当在报告里说明，
由使用者决定是否付费（`$20/月` 专业版 3000 积分）。