# dsh-loop-guard：模型空转退化苗头检测

升级 dsh 现有的 repeat-tool-reminder 插件。

## 设计思路

模型「空转、没进展」有三种形态：

1. 同一个工具调用带同样的参数反复发（现有插件已覆盖）。
2. 正文复读同一段话，不调工具，一直烧 token（本次事故的直接原因）。
3. 思考标记 `<think>` 漏进正文，说明输出格式已经开始异常（事故前 17 步的预警信号）。

现有插件只抓第 1 种。本次升级把 2、3 也抓进来，判定全用纯文本统计（固定窗口哈希、字面量匹配、计数阈值），**不做语义判断**。

抓到苗头后的动作分两档：

- 软信号（泄漏、复读苗头）：在下个 step 边界注入一条提醒消息，让模型换动作或收尾。
- 强信号（复读占比爆表 + 零工具调用）：直接掐断本次输出（`agent.cancel()`，走框架现成的 interrupted 路径）。不设开关、不做提醒，掐断就是强信号的固定动作。
- 烧到 max_tokens 的框架兜底保持原样，不动。

### 架构图

```
dsh agent loop（框架，不改）
│
│  ① 模型流式吐字
▼
┌─────────────────────────────────────┐
│ agent/assistant-stream（chunk 级）    │
│ 边吐边数，只攒不吭声：                │
│  · text 里出现 <think> 字面量？       │
│  · 固定窗口哈希重复占比超标？          │
│  · 长篇文本却零工具调用？              │
└──────────────┬──────────────────────┘
               │ 攒下「退化苗头」
               ▼
┌─────────────────────────────────────┐
│ agent/pre-step（step 边界）           │
│ 把苗头包成 notice 消息插进上下文：     │
│ "你在复读/泄漏，换动作或收尾"          │
└──────────────┬──────────────────────┘
               ▼
        模型下一请求看到提醒 → 拉回正轨
               │ 拉不回，持续恶化
               ▼
┌─────────────────────────────────────┐
│ 强信号（复读爆表 + 零工具调用）        │
│ 直接 agent.cancel() 掐断本次输出      │
│（走框架现成的 interrupted 路径）       │
└─────────────────────────────────────┘

工具重复计数（现有能力，保留）：
tools/post-execute → 同工具+同参数连续 N 次 → 同样注入提醒
```

### 目录结构

本插件目录只放设计文档和配置说明。代码本体改在官方仓库 checkout 上（`~/dev/open/deepseek-harness/packages/guard/repeat-tool-reminder/`），构建产物同步进 geoleap 使用。

```
app/plugins/dsh-loop-guard/
├── DESIGN.md          # 本文档
└── sync.mjs           # 从官方 checkout 构建产物同步到 app/dsh-home 的脚本（node sync.mjs 一键完成）

官方仓库侧（改动落点，不在本目录）：
packages/guard/repeat-tool-reminder/
├── src/index.ts       # 约 240 行 → 450 行：新增流式检测 + step 边界注入
├── tests/             # 现有用例全保留，新增复读/泄漏/误报/开关四组
├── README.md          # scope 扩写为「loop-hygiene guard」
└── locale/en.json
```

### 一轮流程

以一次正常的模型响应为例：

1. 模型开始吐字 → `agent/assistant-stream` 收到 start 帧，初始化本 attempt 的计数器（重复窗口哈希表、泄漏标记、已吐字符数）。
2. 每来一个 text chunk → 统计更新：切固定窗口算哈希计数；检查是否出现 `<think>`；累计可见文本长度；记录有没有出现过工具调用块。
3. 流结束（end 帧）→ 把本 attempt 的统计和阈值比一次，命中软信号就把苗头挂在 agent 状态上；清掉 attempt 级计数器。
4. 下一个 step 边界（`agent/pre-step`）→ 有攒着的苗头就包成 notice 消息，插进本次请求的上下文最前面。
5. 模型看到提醒 → 正常情况下换动作或收尾，本 turn 正常走完。
6. 如果没拉回、继续恶化 → 复读占比和零工具调用同时爆表 = 强信号，直接 cancel 掐断本次输出。
7. 用户发新消息 → 现有逻辑清零全部计数，新一轮干净开始。

对照事故（session ee9231d6）：step 90 泄漏 → 本流程第 4 步在 step 91 就会注入提醒；step 111 复读烧 32k → 强信号在开烧几秒内命中，掐断。

## 实现状态（2026-10-27）

代码已在本机官方仓库 checkout 上完成（`~/dev/open/deepseek-harness`，分支 master，未提交）：

- `packages/guard/repeat-tool-reminder/src/index.ts`：240 → 约 570 行。新增 `AttemptWatch`（per-attempt 计数器：泄漏标记 / 重复窗口哈希 / 纯文本长度）、`agent/assistant-stream` 监听（`{ global: true }`，agent 范围分发要求）、流中 256 字符检查点强信号判定（cancel）、`end` 帧软信号暂存、`agent/pre-step` 投递与重置。
- 新配置：`leakMarkers`、`repetitionWindowChars`、`repetitionRatio`、`minRepetitionChars`、`maxTextOnlyChars`，全部 fail-loud 校验。无 `abortOnStrongSignal` 开关——强信号直接掐断。
- 测试：29 个全绿（原 20 个未动 + 新增 9 个：泄漏注入、软复读注入、强信号流中掐断、interrupted 保留前缀、长报告不误报、用户消息清 pending、5 个配置校验）。oxlint 0 error，tsc 无输出（通过）。
- 文档：README.md / README.zh.md 双语同步（verify-translation-pairing 通过）、Agent Note `2026-10-27-degenerate-output-watch.md`（en + zh + 配对 yaml）。

开发中修掉的两个真实 bug：① 哈希函数引用写成 `AttemptWatch.hashString`（不存在），运行时抛错被 emit 的 try/catch 静默吞掉——诊断靠给 judge/record/pre-step 加环境变量探针逐级定位；② 泄漏检查用有界尾窗，流式早期出现、随后滑出窗口的标记会漏检——改为每增量与前尾种子（64 字符）拼接检查一次。

## 挂载实测状态（2026-10-27 17:15）

- 构建链路：官方仓库先 `tsc -b packages/guard/repeat-tool-reminder/tsconfig.json` 产出 `lib/types/`，再 `npx tsdown` bundle 成 `lib/index.js`（104 KB）。直接跑 tsdown 会拿 tsc 的旧缓存产物——必须先 tsc 再 tsdown。
- 产物已同步到 `app/dsh-home/profiles/web/node_modules/@deepseek-ai/dsh-repeat-tool-reminder/lib/`（index.js + types/index.d.ts，与仓库产物 diff 一致）。
- 验证做过三件事：① 直接以 cordis 加载 geoleap 依赖树里的新包，默认配置挂载成功、非法配置（repetitionRatio 1.5）被 fail-loud 拒绝；② dsh 真实启动链路（干净环境 + `dsh --profile web --port 0`）起服务无任何插件报错；③ 用 geoleap 依赖树 emit 一次退化文本墙帧序列，强信号当场触发 `agent.cancel({kind:'hook'})`，reason 带复读占比与字符数。
- 常驻的 dsh web（3080）进程还跑着旧模块，需要重启才加载新代码：在用户自己的终端杀掉重启 `node app/start.mjs`。WorkBuddy 里不动它。

## 历史问题

### 1. https://github.com/deepseek-ai/deepseek-harness/discussions/1802

别人先踩过同一个坑：用浏览器自动化反复抓整页语义树验证 UI，每次几 KB、低于工具输出截断阈值，几十次雷同内容累积把上下文塞满，模型复读几百次、dsh 中断。结论：框架的截断防「单次超大」，防不住「多次雷同累积」；靠人每次记得少抓点守不住，需要结构性的防护。本插件就是把「结构性防护」做进框架层。

### 2. 今天这次（2026-10-27 凌晨，session ee9231d6）

dsh 整夜自动跑 n-4 复测（豆包/元宝召回采样），turn 跑了 111 步、33 分钟。尾部模型输出退化：step 90 起 `<think>` 泄漏进正文，step 111 复读「查看元宝记录。」几百次，一把烧满单次 32k 输出上限，API 返回 max_tokens，整个 turn 静默终止，界面上只留一句「已达到输出 token 上限」。量化：全 turn 输出 87,551 token，最后一步占 37%；19 条页面抽取结果累计 6.6 万字符进上下文，全部低于 64KB 截断阈值。现有 repeat-tool-reminder 防不住：轮询每次参数都不同（不算精确重复），最后那步根本没有工具调用（不在它的检测范围）。
