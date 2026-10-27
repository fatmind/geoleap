# app/ — dsh 运行时（第一版：dsh + 把关影子）

四角色先跑两个：dsh 干活，把关在输出交给人之前独立判断（影子模式：只落盘，不干预）。打分未接。

## 设计思路

**目标**：用 `n-4 / n-3-1` 验证方案的有效。详细方案见 `goal/plan_graph_design_v3.md`

**原则**：

- 分层：session（dsh 会话）→ turn（人一次输入 → dsh 完整回复），产物按这两层归档。
- 会话注入：每次新会话开启时把 `plan/graph.json` 全文和输出要求（`auto/reply-requirements.md`）注入 dsh 上下文（SessionStart hook），图是目标与验收标准的唯一来源。
- 隔离：把关意见不进 dsh 会话（面板读文件展示）；把关是独立模型进程，干净环境启动。
- 失败安全：等不到完整输出就不喂把关；hook 失败只记录、不拦截 dsh。

### 架构图

```mermaid
flowchart TD
    human["人"] -- "① 对话框输入" --> dsh["dsh（deepseek-v4-flash）"]
    dsh -- "② 写 plan/ lab/ 等文件" --> toollog["on_tool.mjs 记录修过文件"]
    dsh -- "③ 停止输出 → Stop hook 立即放行" --> worker["worker 等输出落盘"]
    worker -- "④ 提取完整回复 + 人的输入" --> round["round.md"]
    worker -- "⑤ spawn" --> gate["把关（kimi-k3，影子模式）"]
    gate -- "⑥ 意见落盘 + 重建索引" --> direction["direction.md / index.json"]
    direction -- "⑦ 轮询展示，最新在顶" --> panel["「把关意见」面板"]
    panel --> human
    human -- "⑧ 分流发送：裁判段扣留，其余发回 dsh" --> dsh
```

> 技术栈：全部用 Node 写（`.mjs`），不依赖 shell 脚本

### 目录结构

```
app/
├── README.md                 本文件
├── hooks.json                hook 事件配置
├── start.mjs                 启动入口（人敲的唯一命令）
├── gatekeeper/
│   └── prompt.md             把关提示词（定位：人的分身，判断锚定验收标准）
├── scripts/                  hook 与进程脚本
│   ├── gate_stop.mjs         Stop 拦截（两段式）
│   ├── on_session_start.mjs  新会话开启时注入计划图 + 输出要求
│   ├── gate_index.mjs        把关面板索引重建
│   ├── on_tool.mjs           登记 dsh 写过的文件
│   └── run_gatekeeper.mjs    把关 headless 启动器（kimi-k3）
├── plugins/                  web 界面插件（把关面板 + 分流发送）
├── auto/                     自动化操作经验 + 给 dsh 的约定（输出要求）
├── logs/                     hook 运行时产物（gitignore）
└── dsh-home/                 dsh 的 HOME（profiles/web 干活、profiles/gate 把关；凭证与自产数据 gitignore）
```

分工：声明性配置在顶层（hooks.json、README；把关提示词在 gatekeeper/），可执行逻辑进 scripts/，plugins/ 只放界面插件，dsh-home/ 只放 dsh 相关。

### 一轮流程

1. dsh 干活，写 `plan/`、`lab/` 等文件。
2. dsh 停止输出 → Stop hook 两段式：
- hook 定位本轮后立即放行（dsh 要等 hook 返回才落盘，在 hook 里等输出 = 死锁）；
- worker 等输出落盘后写 `work/discuss/<session>/turn-N/round.md`，再起把关；
- 等不到完整输出就不喂把关，失败原因进列表。
3. 把关读 round.md 和计划图，按节点验收标准判断，意见写 `work/gatekeeper/<session>/turn-N/direction.md` 并更新面板索引。
4. 人在「把关意见」面板看意见；回复时点「分流发送」，`=== 裁判` 段扣留，其余发回 dsh。

## 启动

首次安装（一次性）：

```sh
# 凭证：app/dsh-home/.credentials.yaml 写一行 ZIJIE_TOKENPLAN_API_KEY: <key>（chmod 600，不进 git）
# 依赖：app/dsh-home/profiles/web 和 profiles/gate 各跑一次 pnpm install
```

启动（在自己的终端跑，脚本自身保证环境干净）：

```sh
node /Users/shijian/dev/open/geoleap/app/start.mjs
```

停止：kill 掉该进程即可。会话数据在 dsh-home/sessions/ 持久化，重启不丢；重启后页面需刷新重新拉插件。

## 自动化自测

用浏览器自动化驱动 dsh web 界面做端到端测试，操作手册见 [`auto/dsh-web-driving.md`](auto/dsh-web-driving.md)。验收三点：round.md 完整落盘、direction.md 落盘并进索引、面板出现新条目。

## 待完成

- 把关输出质量优化：prompt 已按「人的分身」定位改写，效果待真实轮次验证。
- 裁判段回写：分流按钮剪下的 `=== 裁判` 段还没写回 direction.md 末尾。
- 打分角色未接（glm-5.3-flash，scorer profile 待建）。
