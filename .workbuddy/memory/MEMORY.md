# geoleap 项目长期约定

## 方案现状（2026-10-24）

- 三份定稿：`goal/rsi_business_idea_v3.md`（业务假设）、`goal/plan_graph_design_v3.md`（协作与计划图）、`goal/plan_node_content_requirements_v3.md`（graph/notes/lab 内容要求）。旧方案均作废。
- 目标：围绕 RSI 探索的三个问题（缺全局观、不能自我推翻、不能快速学习），验证把关模型能否靠人的反馈逼近人的判断。

## 四角色与一轮流程

- 人 → dsh（干活+维护计划图，改图先写 brief）→ 把关（独立进程，dsh 输出交给人之前判断）→ 打分（第三模型，与把关不同家族，人回复后触发）。
- 一轮：dsh 输出 → to_human 拦截生成 id、写 `work/discuss/<id>/round.md` → 把关写 `work/gatekeeper/<id>/direction.md` → 把关落盘后才展示给人（把关意见折叠显示，不进 dsh 会话）→ 人回复 → 分流 → 打分写 `work/scorer/<id>/score.md` + `metrics.md`。
- **人回复三段格式（必填）**：第一段反馈（看裁判之前写）→ `=== 裁判`（对/错/部分+一句原因，只给把关，不给 dsh，追加到 direction.md 末尾）→ `=== 图`（brief 批/驳/改）。
- 影子模式：把关只判断不干预；打分结果对 dsh 和把关不可见。
- **把关怎么自我调整（方案 5.1）未定**——整个设计最关键的一步。

## 目录与权限

- `plan/`：graph.json（只存最新版）、graph.html（可视化给人看）、notes/<node-id>.md（详细结论，dsh 直接写不走 brief）、versions/、brief/（dsh 改图提案等人批；人可直接改图，dsh 不覆盖）。
- 三层分工：graph 定目标/验收/状态；notes 按「结论→支撑实例→延展→lab 入口」写；lab 按真实轮次保存过程与原始证据。aim 的目标和验收标准首次执行及调整均需人确认；done 必须有按当前标准执行的 lab，notes 逐项回应。调整后 notes 只能依据新实验，旧实验仅供新实验设计和避坑。
- `lab/cheliyou/<seq>/` 与计划节点编号一一对应并平铺；新实验按「日期_平台_实验问题」命名，每轮写输入问题、thinking（搜索词/引用/推理原文）、正文回答，缺失须标明。公共资料在 shared，跨节点证据只存一份并互相链接。旧 r1/r2 已迁移清理。
- 发布、后台核对、复测等执行由 dsh 自己完成；人只看实验结论并判断下一步，不把复测操作交回给人。
- `work/`：discuss/、gatekeeper/（dsh 不可读）、scorer/（dsh、把关都不可读）。
- `sys/`：plugins/、hooks.json、watcher.ts。当前只有 hooks.json（Stop→gate_stop.sh、PostToolUse→on_tool.sh），脚本还没写。
- 可见性约束靠各角色 system prompt 实现（T6 验证：AGENTS.md 注入有效）。

## 计划图结构（v3 第四节）

- 三段：goal / focus / nodes。seq 是层级小数编号，同时表达父子位置；字段为 seq/title/aim/status/summary/feedback/notes/drill/grow。
- status：open / doing / blocked / done / split / dropped；split 表示已执行一部分并继续拆解，dropped 保留放弃原因。
- 边只有 drill（下钻拆解，棕实线）和 grow（推进中由结果延展，绿虚线）；延展从属靠编号，不补棕线。没有依赖即可并行，图上不标。
- dsh 改图走 brief，批准后 version+1、旧版进 versions/ 并过 4.7 校验；人可直接改图，以人的版本为准。

## 落地路线：web 插件（T0–T11 已验证）

- 验证证据全在 `human-test/20261023_dsh_verify/`（两轮：t0–t10 hook/CLI 机制 + web-plugin/ 前端路线）。
- **T2/T3 hook 做不到，由 dsh web 前端插件解决**：把关意见面板 = `conversation.view` slot 注册 tab，3s 轮询，可折叠，内容在 dsh 上下文之外；分流发送 = `conversation.input.right` 加按钮，剪掉 `=== 裁判` 段后走第一方提交链。验证插件在 `human-test/20261023_dsh_verify/web-plugin/pkg/@geoleap/dsh-client-ui-review/`。
- 模型可用：kimi-k3、glm-5.3-flash（用 Claude Code 那把字节 plan key；原 key 订阅过期）。
- hook 坑（实测）：hooks.json 必须绝对路径；timeout 单位是秒；hook 超时=静默放行，deadline 要 hook 内自控 + exit 2 fail-loud；exit 2/deny 回灌会死循环（实测 149 次），要 verdict 去重+次数上限；Stop 时 transcript_path 恒空，用 payload session_id 定位 session.v4.jsonl.zstd；`=== 裁判` 多行分隔符原样保留。
- web 插件坑：jsx 第三参是 key；远程结果包 {ok,value|error}；web 会话 read 要用绝对路径；激活失败只有一句报错，二分排查；composer.bar 整条接管会炸 boot，弃用，slot 全走 additive。

## 待办

- T0–T11 已验证通过；真实 sys/ 尚未搭建。
- 当前重点：按 n-1 样板重构其他节点，统一 graph、notes、lab；之后再定 5.1（把关自我调整）。

## 纪律（不变）

- 写作红线：禁止"机制成立/闭环/落盘/真源/拓扑不变量/矩阵"这类包装词。只写：谁做了什么 → 看到什么 → 结果 → 文件在哪。
- 顺序不可反：把关没落盘，输出不能给人看；把关原文原样贴出。
- 把关与打分不同模型家族；把关最好用最强模型。
