# app/ — dsh 运行时（第一版：dsh + 把关影子）

四角色里先跑两个：dsh 干活，把关在输出交给人之前独立判断（影子模式：只落盘，不干预）。打分未接。
全部逻辑用 Node 写（`.mjs`），不依赖 shell 脚本；hooks.json 里的 command 直接调 node。

## 设计思路

- **目标**：让 dsh 成为 n-4 / n-3-1 的日常执行入口，把关模型在 dsh 输出交给人之前先独立判断一遍，人只看把关意见 + dsh 输出做决定。
- **层次**：session（dsh 会话）→ turn（人一次输入 → dsh 完整回复）→ round 数据。turn 编号来自 dsh 事件流原生的 `turn/start` / `turn/end` 事件，所有产物按这两层归档。
- **隔离**：把关意见在 dsh 上下文之外（面板文件轮询，不进 dsh 会话）；把关/打分是独立模型进程，从干净环境白名单启动，互相不同家族。
- **失败安全**：等不到完整输出就绝不喂把关（半截内容不评）；hook 失败不 deny 不回灌（防 Stop 死循环），失败原因写进面板列表让人看到。

### 架构图

```
人（你）
 │ ① 在对话框输入
 ▼
dsh（deepseek-v4-flash，web 界面 http://127.0.0.1:3080）
 │ ② 干活：写 plan/ lab/ 等文件；每次写文件被 PostToolUse hook（on_tool.mjs）登记进 logs/tool_log_<sid>.jsonl
 │ ③ 停止输出 → Stop hook（gate_stop.mjs 同步段）：只定位 session/turn，spawn worker 后立即退出
 ▼
worker（gate_stop.mjs 异步段，独立进程）
 │ ④ 等 turn/end 落盘（hook 一退 dsh 就 flush）→ 提取完整回复 + 人的输入
 │    → work/discuss/<sid>/turn-N/round.md
 │ ⑤ spawn 把关后退出
 ▼
把关（kimi-k3，headless 独立进程，影子模式：只判断不干预）
 │ ⑥ 写 work/gatekeeper/<sid>/turn-N/direction.md，重建 work/gatekeeper/<sid>/index.json
 │    （把关失败也落 turn-N/error.md，照常进列表）
 ▼
人（你）
 │ ⑦ web 界面「把关意见」tab 每 3s 轮询本会话 index.json：最新轮在顶默认展开，历史折叠
 │ ⑧ 回复时点「分流发送」：`=== 裁判` 段被剪下扣留（显示在横幅），其余照常发给 dsh → 下一 turn
```

### 目录结构

```
app/
├── README.md                 本文件
├── hooks.json                hook 事件配置（Stop / PostToolUse，hook 桥按 configPath 读）
├── start_dsh.mjs             启动入口（人敲的唯一命令）
├── gatekeeper-prompt.md      把关提示词模板（{ROUND_ID} 由启动器替换）
├── scripts/                  hook 与进程脚本（被 hooks.json 和 gate_stop 调用）
│   ├── gate_stop.mjs         Stop 拦截（两段式）：hook 定位 turn 后立即退出，独立 worker 等 turn/end 落盘再写 round.md、起把关
│   ├── gate_index.mjs        把关列表索引重建（gate_stop 失败时与 run_gatekeeper 共用）
│   ├── on_tool.mjs           PostToolUse 登记 dsh 写过的文件
│   └── run_gatekeeper.mjs    把关 headless 启动器（kimi-k3，干净环境白名单）
├── plugins/                  web 界面插件
│   └── @geoleap/dsh-client-ui-review/   把关面板 tab + 分流发送按钮
├── auto/                     自动化操作经验沉淀（dsh-web-driving.md：浏览器驱动 dsh 界面）
└── dsh-home/                 dsh 的 HOME（DSH_HOME 指向这里）
    ├── profiles/web/         dsh 干活 profile（web 界面 + hook 桥 + 面板插件）
    ├── profiles/gate/        把关 profile（headless + kimi-k3，故意不挂 hook 桥，防递归）
    ├── .credentials.yaml     凭证（gitignore，必须 chmod 600）
    └── logs/ sessions/ storages/ …   dsh 自己生成的运行数据（gitignore）
```

分工原则：**声明性配置在 app 顶层**（hooks.json、提示词、README），**可执行逻辑进 scripts/**，**plugins/ 只放界面插件**，**dsh-home/ 只放 dsh 相关的东西**（我们的 profile 配置 + dsh 自产数据，自产数据全部 gitignore）。

### 一轮流程（现在的真实链路）

1. dsh 在 web 会话里干活，写 `plan/`、`lab/` 等文件；每次写文件被 `scripts/on_tool.mjs`（PostToolUse）登记进 `logs/tool_log_<session>.jsonl`。
2. dsh 停止输出，`scripts/gate_stop.mjs`（Stop）接管，**两段式**（2026-10-25 实测定型）：
   - 实测：dsh 要等 Stop hook 返回之后才把本 turn 收尾事件（最终回复 + `turn/end`）flush 进会话文件。在 hook 里等 `turn/end` = 死锁（hook 挂多久它就不落盘多久）；Stop 触发瞬间文件里可能连最终回复都没有。
   - 同步段（hook）：只定位 session/turn，spawn 独立 worker，立即 exit 0 放行展示；
   - 异步段（worker）：hook 退出后 dsh 立刻 flush，worker 轮询等本 turn 的 `turn/end` 出现（实测毫秒级到几十秒，上限 240 秒），然后提取本 turn 内**全部** assistant 文本块 + 本轮人的输入（`source.kind=user`），写成 `work/discuss/<session-id>/turn-<N>/round.md`（开头「## 人类输入」「## dsh 输出」两段，四反引号代码块包裹）；
   - worker 起把关 headless 会话（`scripts/run_gatekeeper.mjs`，kimi-k3，干净环境白名单）后即退出；把关进程自己等 direction.md 产出（内部 900 秒兜底），落盘后重建 `work/gatekeeper/<session-id>/index.json`（本会话全部轮次的索引，turn 从新到旧，失败轮指向 `turn-<N>/error.md`）；
   - 等不到 `turn/end` 或把关失败：不提取、不用半截内容喂把关，失败原因写进 `turn-<N>/error.md` 并进面板列表。
3. 人在 dsh web 界面看输出；「把关意见」tab 每 3 秒轮询**本会话**的 `index.json`（按 props.sessionId 绑定，不串会话），**直接渲染 turn 列表**（无外层折叠头）：最新一轮在最上面、默认展开并带「最新」徽标，历史轮次默认折叠，点标题切换（同时只展开一条）。
4. 人回复时点「分流发送」：`=== 裁判` 段被剪下扣留（显示在横幅），其余照常发给 dsh。

## 启动

首次安装（一次性）：

```sh
# 1. 凭证（key 不进 git）
cp <沙箱>/human-test/20261023_dsh_verify/home/.credentials.yaml app/dsh-home/.credentials.yaml
# 或手写一行：ZIJIE_TOKENPLAN_API_KEY: <key>

# 2. 装 profile 依赖（各 profile 独立 node_modules）
cd app/dsh-home/profiles/web  && pnpm install
cd app/dsh-home/profiles/gate && pnpm install
```

启动（在用户自己的终端跑，脚本自身保证环境干净）：

```sh
node /Users/shijian/dev/open/geoleap/app/start_dsh.mjs
```

停止：kill 掉该进程即可（会话数据在 dsh-home/sessions/ 持久化，重启不丢；页面要 location.reload() 重新拉插件）。

运行时产物（gitignore）：

- `app/logs/`：hook 每轮的临时产物——tool 登记日志、`gate_hook.log`（拦截成败，OK/SKIP/WARN/FAIL 前缀区分）、`gatekeeper_run.log`（把关进程输出）。
- `app/dsh-home/logs|sessions|storages/`：dsh 自产数据；sessions 是会话存储（gate_stop.mjs 靠它取输出原文）。
- `work/` 是项目根下的协作过程数据（session → turn 两层），不属于 app/，见根目录方案文档。

## 自动化自测

用浏览器自动化驱动 dsh web 界面做端到端测试（发消息、等回复、验证产物、截图自查），完整操作手册和坑清单见 **[`app/auto/dsh-web-driving.md`](auto/dsh-web-driving.md)**。要点：

- 两条通道：webclaw3 relay（`127.0.0.1:3459`）+ CDP 兜底（`127.0.0.1:3456`），能力等价；
- 核心流程：开分组 tab → 给自己的 tab 打标记（用户可能自己也开着 3080）→ `execCommand("insertText")` 写输入框 → CDP `click-aria` 点「发送消息」→ **等 `work/discuss/<sid>/turn-N/round.md` 落盘**（不盯 UI）→ 验证 direction.md / index.json / 面板渲染；
- 截图用 CDP `/screenshot`（返回裸 PNG 字节），后台 tab 先用 `9222/json/activate` 激活。

一轮测试的验收点（同 driving 文末）：

1. `round.md`：开头是「## 人类输入」「## dsh 输出」两个四反引号代码块，内容完整（结尾和 UI 上的回复一致）。
2. `direction.md` 落盘，`index.json` 里该 turn 排最前。
3. 面板「把关意见」tab：新条目 3s 内出现、最新在顶展开带「最新」徽标、历史折叠。

## 待完成

- 裁判段回写：分流按钮把 `=== 裁判` 段剪下后只显示在横幅，**还没回写到 `work/gatekeeper/<id>/direction.md` 末尾**（浏览器端写文件通道未验证）。
- 打分角色未接（第三模型 glm-5.3-flash[1m]，scorer profile 待建）。
- 插件改动要手动同步：web profile 里插件是 `file:` 依赖，pnpm 在 install 时**拷贝**进 `profiles/web/node_modules/`（不是软链），改了 `app/plugins/@geoleap/dsh-client-ui-review/` 后要么重跑 pnpm install（版本号变了才生效）、要么直接 `cp -R` 覆盖副本，然后重启 dsh + 刷新页面。
- ~~新会话默认模型要手动选一次~~（已验证：新会话预选 deepseek-v4-flash，无需手动选）。
