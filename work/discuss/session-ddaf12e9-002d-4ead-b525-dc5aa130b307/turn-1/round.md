## 人类输入

````
你了解下当前项目
````

## dsh 输出

````
我先了解一下项目结构，再读关键文档。

让我读取三份 v3 文档和当前计划图。

我已读完三份 v3 文档和当前计划图。再看一下 README、notes、lab 和最近版本，补全对项目当前进展的认识。

Let me read the notes for the open/current nodes to understand where things stand, and check lab structure.

我再快速看一下最近协作轮次和工作目录的状态，以及 git 历史，就能形成完整认识了。

让我看一下最近两轮会话的内容，了解当前协作进度。

Let me look at the latest round.md to understand the current collaboration state, particularly the most recent session.让我看看最新一轮的 round.md，了解当前协作进行到哪一步。

Let me check the gatekeeper direction files for the latest rounds to understand the current state, plus the index.json files. Actually, for the purpose of "了解下当前项目" (getting to know the project), I have enough. Let me also check lab/4 README and lab/3 README quickly since those relate to open nodes, then summarize.

Actually I have a comprehensive picture now. Let me quickly verify the app directory structure to complete understanding of the "dsh" side (but the user's question is about the project generally). Let me check the lab READMEs for open nodes 3, 3.1, 4 briefly.我已了解大部分内容。再快速看一下 open 节点对应的 lab README，确认当前实验状态。

项目我已经了解清楚了。下面是我对 GEOLeap 当前状态的整体认识：

## 项目是什么

这是一个**双线并行的实验项目**（[README.md](README.md)）：

1. **业务线**：让品牌成为 AI 回答里自然、可信的推荐。当前具体目标写在 [plan/graph.json](plan/graph.json) 的 `goal`：**让豆包和元宝在「MPV 后排不舒服」这类需求下，推荐车丽友头枕**。做法不是硬塞品牌，而是先生产真正解决问题的内容并真实发布，再观察 AI 是否搜索、引用、采用、点名。
2. **方法线**：验证「把关」机制——一个独立模型（与 dsh 不同模型家族）在 dsh 每次输出交给人之前先判断（过/不过+理由），另一个「打分」模型比较把关与人的判断，看把关能否靠人的反馈逐步逼近人的判断。

## 四个角色与协作规矩（[goal/plan_graph_design_v3.md](goal/plan_graph_design_v3.md)）

- **人**：给反馈、批 brief、定方向；**dsh（我）**：干活、维护计划图（改图先写 brief 等人批）；**把关**：独立进程，输出落盘前判断；**打分**：第三个模型，结果对 dsh 和把关不可见。
- 死规矩：dsh 输出 → 把关落盘 → 人才看到；把关意见不进 dsh 上下文；当前只走影子模式（把关只判断不干预）。
- 三层分工：**graph 定目标和状态，notes 写详细结论，lab 存实验过程和原始证据**，回看链路 graph → notes → lab，互不复制。

## 当前计划图状态（v11，2026-10-25）

| 节点 | 状态 | 内容 |
|---|---|---|
| n-1 思维链 | done | 豆包、元宝回答时的思考过程可拿到 |
| n-2 什么内容可被召回 | done | 豆包引用以抖音视频为主、低粉账号也能被引用；元宝引用渠道分散（公众号/头条有召回实例、什么值得买发布成功但未召回），自有内容会被判营销或低权威 |
| n-2-1 / n-2-2 自动化发布 | done | 两产品头部渠道自动化发布走通，但**当前内容召回不稳定** |
| n-2-1-3 抖音泛词 / n-2-2-3 淘宝逛逛 | dropped | 分别因泛词竞争强、供给入口不同而放弃（墓碑保留） |
| **n-3 什么内容更愿意被推荐** | open | 未开始，子节点 n-3-1（公众号被当营销文怎么解）也 open |
| **n-4 内容召回不稳定**（**当前 focus**） | open | aim：同一问题分不同时间、变化问法，积累 ≥100 条样本，总结并验证召回规律 |

焦点 n-4 的原因：豆包召回不稳定；元宝渠道分散、部分渠道发布成功但未召回，渠道进池与召回机制未搞清。

## 最近动态

- git 最新提交「完成历史节点回刷与 lab 清理」：早期复测和原始抓取已清理，n-4/n-3 的 notes 明确注明历史观察**不计入**新验收标准的样本（[n-4.md](plan/notes/n-4.md) 等）。
- 最近两轮协作（`work/discuss/` 里 10-25 晚的会话）正是在讨论 **n-4 的实验设计**：dsh 已给出设计思路（样本定义、变量控制、100 条分配、规律验证留出法等），并指出按 v3 规则**首次执行前 aim 的验收标准需人确认**（比如「一条样本」怎么定义、问法范围）。
- `plan/brief/` 目前为空，`plan/versions/` 也无快照——最近没有待批的改图提案。

## 尚未解决的开放问题

- `app/` 下的自动化（拦截、把关面板、输入分流）尚未真实搭建，T0–T11 已验证机制但未实现为产品（[plan_graph_design_v3.md](goal/plan_graph_design_v3.md) §5.2）。
- 把关如何从人的反馈自我调整（设计里最关键的一步）还没定（§5.1）。

**一句话现状**：业务验证走到了「内容能发布、能被引用，但召回不稳定」这一步，下一步是确认 n-4 的验收标准并开始积累 ≥100 条召回样本。需要我继续推进时，我可以先起草 n-4 验收标准的确认说明或实验设计 brief。
````

## 本轮动过的文件
- [bash] ls -la && echo "---" && find . -maxdepth 2 -type d -not -path '*/node_modules/*' -not -path '*/.git/*' | sort
- [read] /Users/shijian/dev/open/geoleap/goal/rsi_business_idea_v3.md
- [read] /Users/shijian/dev/open/geoleap/goal/plan_graph_design_v3.md
- [read] /Users/shijian/dev/open/geoleap/goal/plan_node_content_requirements_v3.md
- [read] /Users/shijian/dev/open/geoleap/plan/graph.json
- [read] /Users/shijian/dev/open/geoleap/README.md
- [bash] ls -la plan/notes plan/versions plan/brief lab/cheliyou 2>/dev/null
- [read] /Users/shijian/dev/open/geoleap/plan/notes/n-4.md
- [read] /Users/shijian/dev/open/geoleap/plan/notes/n-3.md
- [read] /Users/shijian/dev/open/geoleap/plan/notes/n-3-1.md
- [read] /Users/shijian/dev/open/geoleap/plan/notes/n-2.md
- [bash] ls -la lab/cheliyou/4 lab/cheliyou/3 lab/cheliyou/3.1 lab/cheliyou/shared 2>/dev/null
- [bash] ls -lt work/discuss 2>/dev/null | head -15; echo "--- gatekeeper:"; ls -lt work/gatekeeper 2>/dev/null | head -15; echo "--- scorer:"; ls -lt work/scorer 2>/dev/null | head -15; echo "--- git log:"; g
- [bash] ls -la work/discuss/session-9984b5b0-8faa-4c94-b3d7-f74b321172f9 work/discuss/session-2f220dbf-bf33-49bf-aa6a-52b415139f65 work/gatekeeper/session-9984b5b0-8faa-4c94-b3d7-f74b321172f9 work/gatekeeper/
- [bash] for f in work/discuss/session-9984b5b0-8faa-4c94-b3d7-f74b321172f9/turn-3/*.md work/discuss/session-9984b5b0-8faa-4c94-b3d7-f74b321172f9/turn-2/*.md; do echo "=== $f ==="; cat "$f" 2>/dev/null | head 
- [bash] for f in lab/cheliyou/3/README.md lab/cheliyou/3.1/README.md lab/cheliyou/4/README.md lab/cheliyou/shared/README.md; do echo "=== $f ==="; cat "$f"; echo; done

## 本轮用过的工具
bash、glob、read
