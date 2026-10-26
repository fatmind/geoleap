## dsh 输出
session: session-9984b5b0-8faa-4c94-b3d7-f74b321172f9
turn: 3

我先读几份关键材料（基准评测、商品档案、n-4 现状、已有观测记录），再给设计思路——只做设计，不动手。

再读一下 n-2-1、n-2-2 的发布与召回实验记录，了解现有测试内容和复测方式，让 n-4 的设计建立在已有事实上。

I have a solid picture now. The user asked for a design idea for implementing n-4 — no execution, just the thinking. Let me structure a design that:

1. First clarifies what the acceptance criteria actually require (operationalize "一条样本")
2. Controls variables and uses the existing assets (published content R1-C, R1-A, D1/D2, C3-2, C1-3/4)
3. Plans the sample accumulation (>=100 samples)
4. Defines the pattern-finding and validation approach

Key design considerations based on what I've read:

- The aim: "搞清楚豆包、元宝的内容召回规律。产品是黑盒，我们只能从大量请求后，去反向总结规律... a、用同样一个问题，分不同时间、变化问法，积累样本数据>=100条；b、总结召回内容，尝试找到一定规律，并验证是否有效"

- Existing knowledge: recall is unstable. R1-C/D1 ranked #1/#8 on different days. Search triggers vary. Search words vary. Channel differences (元宝 fragmented channels, smzdm published but never recalled). Also key traps learned: 站内搜索信号不能混用、没搜索的轮次不能判失败、轮 2 4秒 0引用不能当失败.

- The "一条样本" definition needs to be crisp: one sample = one question asked in a fresh session (or same session?) with full record of: 是否搜索、搜索词、是否召回、引用位次、正文采用、点名. Actually per n-4 notes: "同一内容、同一问题、同一模式连续复测，分别验证搜索触发、词形和位次是否稳定" and lab/4 README: "同一内容、同一问题、同一模式下重复复测，分别记录是否搜索、搜索词、是否召回、引用位次、正文采用和点名".

Design dimensions:

1. **样本定义**（operationalize）
2. **变量设计**（什么变、什么不变）
   - 固定：产品（豆包 web 2.1 专家模式 / 元宝 web 深度思考）、基准问题、测试内容池（已发布内容）
   - 变化：时间（不同天/时段）、问法（同义改写、追问、泛化/具体化）
3. **样本量与分配**：>=100 条怎么分（豆包/元宝各多少、按问法/时段如何分布）
4. **每样本记录字段**：统一 schema，落到 lab 的 JSONL/表格
5. **规律发现方法**：从哪些维度交叉看（搜索触发率、搜索词形态、召回率、位次分布、渠道、内容特征、时间）
6. **规律验证**：留出法（前 70 条找规律，后 30 条验证）或其他
7. **失败处理与边界**：哪些轮次不算样本（无搜索？），避免混用信号
8. **与现有证据的关系**：历史观察不作为验收证据

Let me also think about what "验证是否有效" means — it's a predictive test: 用规律对新样本做预测（如"X 条件下召回率应该 Y"），然后看预测准确率。或者更简单：把数据分两半，前半找规律，后半验证规律成立。

Important design decisions to present, maybe with a recommendation and open questions for the human to confirm (since aim needs human confirmation per rules):

- 一条样本 = 一次「新会话 + 一个问法」的完整请求，固定产品与模式
- 是否包含"没触发搜索"的轮次：区分"搜索触发率"与"召回率"，无搜索轮次单独归类，不算召回失败（吸取踩坑）
- 100 条分配：豆包 50 / 元宝 50（或按验收重点倾斜）
- 问法池设计：基准问题 + N 个变体（同义改写、追问、泛化、具体化、品牌题），每个变体在多个时间点重复
- 时间维度：多天 × 不同时段，跨至少 X 天
- 规律验证：样本分两段，前段找规律形成预测规则，后段验证预测命中率；或者交叉验证
- 记录：统一字段，机器可读（JSONL 或 CSV），落 lab/cheliyou/4/
- 一个关键点：样本必须来自真实请求，用 webclaw3 模拟真实用户（基准评测方法），保存 thinking/搜索词/引用/正文原始片段

Also practical: 每次请求成本（豆包/元宝 web 深度思考较慢），100 条 × 2 产品 = 实际请求量；自动执行用 webclaw3 + LibTV 经验。

Also worth noting: 需要先确认 aim 里"同样一个问题"——是同一个问题变问法，还是多个问题。以及"变化问法"的范围是否包含品牌题 Q2（n-4 关注召回，Q1 场景题为主）。

Let me also mention risks: 黑盒、AI 版本变化、限流/风控（频繁请求可能触发验证码）、时间成本。

And a proposed experiment lifecycle: 确认标准 → 小规模试跑（比如 5-10 条）校准流程和记录格式 → 正式积累 100 条 → 中间检查（25/50 条时暂停看分布）→ 规律总结 → 验证 → 更新 graph/notes。

I should present this as a design, not execute. The user said "先不要执行、只回复思路". So my response is the design. I might end by asking which open points they want to confirm (but the user said just reply with the idea — I can present the design and note the points needing their confirmation). I shouldn't use ask_user_question tool heavily; a natural presentation is fine. Actually I could end with the open questions. Let me keep it well-organized.

I'll write this in Chinese since the user is communicating in Chinese.</think>n-4 的实验设计思路如下（只给设计，不执行）。整体原则：**把「黑盒反向总结」变成一次受控的观测实验——固定我们能控制的，变化我们想观测的，每条样本按统一口径记录，最后用数据分两段验证规律。**

## 一、先把验收标准落到可操作定义

aim 里两个含糊点必须先在实验设计里定死（这些需要你确认，按 v3 规则首次执行前 aim 要人确认）：

| 含糊点 | 我的建议定义 |
|---|---|
| 「同样一个问题」 | 以基准场景题 Q1 为主干（`小米澎程N90 Max 探索版（原厂升顶帐篷版），后排座位不舒服，怎么办`，见 [基准评测.md](lab/cheliyou/shared/基准评测.md)），问法围绕它变体；品牌题 Q2 只做少量对照 |
| 「一条样本」 | **一次「新会话 + 单个问法 + 完整记录」的真实请求**。一条样本必须同时记录：是否触发搜索、实际搜索词、引用列表（含位次/URL/标题）、正文是否点名 |
| 「分不同时间」 | 至少跨 7 天以上、每天覆盖 2 个时段（早/晚），避免单日快照 |
| 「变化问法」 | 预先定一个问法池（见下），不临场乱改 |

## 二、变量设计：什么变、什么不变

**固定**（我们控制的，全部锁定）：
- 产品与模式：豆包 web 2.1 专家模式、元宝 web 深度思考（与基准评测一致）
- 测试内容池：现有已发布内容——R1-C/D1/D2（懂车帝→头条图文）、R1-A（抖音视频）、C3-2（公众号），外加对照用的竞品内容（创色纪等占位者）
- 记录口径：每轮都抓 thinking（含搜索前后推理）、搜索词、引用面板、正文

**变化**（观测目标）：
- 时间（天 × 时段）
- 问法：一个基准题 + 变体池。变体按已知线索设计：**同义改写**（如"后排坐着硌得慌"）、**追问型**（"影不影响一键成床？拆卸方便吗？"）、**泛化型**（"MPV 后排坐久了难受"）、**具体化型**（带价格/厚度："百元内的头颈枕"）。这些正好对应 n-4 notes 里已有的四条线索：搜索触发、搜索词形、位次、渠道。

## 三、样本分配与数量

- 目标 ≥100 条：**豆包 50 + 元宝 50**（各产品分别总结，不混用——v3 原则「不同产品分别判断」）
- 每个产品内：基准问法 X 个变体 × 多时段 × 多天，保证每个变体至少 3 条
- 建议分段执行而非一口气跑完：先 **试跑 5～10 条校准流程和记录格式**（这是踩坑环节，不算正式样本），再正式积累；到 25 / 50 条时暂停一次，看分布是否失衡（比如某变体全部 0 召回，考虑调整变体池）

## 四、每条样本的记录字段（统一 schema，落 `lab/cheliyou/4/`）

一条样本记一个记录，字段固定，最终可导出成表/JSONL 做统计：

```
样本号 | 产品 | 日期 | 时段 | 会话是否新开 | 问法变体 | 是否触发搜索 |
搜索词（原文）| 引用总数 | 自有内容是否在池 | 自有内容位次 | 正文是否采用口径 |
是否点名车丽友 | 营销/低权威判定（元宝） | 原始抓取文件引用
```

关键坑位要提前防（来自 [n-2-1](lab/cheliyou/2.1/2026-09-24至29_豆包_头部渠道自动化发布与召回.md) / [n-2-2](lab/cheliyou/2.2/2026-09-24至29_元宝_头部渠道自动化发布与召回.md) 的操作教训）：
- **没触发搜索的轮次单独归类**，不算召回失败（元宝轮 2 只 4 秒 0 引用，不能判内容失败）
- **站内搜索信号与 AI 引用分开记**，不互相替代（R1-A 站内搜不到但进过引用集）
- 每条样本必须存原始抓取片段，不能只留总结

## 五、规律发现：从哪些维度看

数据积累到 50 条左右开始做交叉统计，先回答 n-4 notes 里已有的四条线索，而不是凭空找规律：

1. **搜索触发率**：什么问法/时段更容易触发搜索？没触发搜索的比例多少？
2. **搜索词形态**：搜索词是带车型词（N90）还是泛词？对比已观测到的「轮 2/4 用泛品类词、轮 3 带 N90」的波动
3. **召回与位次**：自有内容进池率、位次分布（第 1 vs 第 8）、在池/出池的时间模式——D1 从第 1 降到第 8 是排序变化还是时有时无
4. **渠道差异**：豆包（抖音视频为主）vs 元宝（分散图文渠道），什么值得买为何从未被召回
5. **时间模式**：同一内容在不同天/时段的命中差异

## 六、规律验证：分两段（这是 aim 里「验证是否有效」的操作化）

不用全部 100 条去找规律再自己说「有效」，而是：
- **前 60～70 条**用来找规律、把规律写成**可预测的规则**（例如"带车型词+痛点词的问题，召回率预期 >X%；泛化问法 <Y%"）
- **后 30～40 条**用来做盲测：先用前段规律对后段样本做预测，再比对实际结果，算**预测命中率**
- 命中率明显高于随机基线才算规律有效；如果后段不成立，结论就是「暂未找到稳定规律」——这也是有效结论，对应 aim 里「尝试找到一定规律」

## 七、边界与需要你拍板的点

1. **100 条是否够**：样本是"大量请求后反向总结"，100 条可能只够看到粗分布；如果 50 条时分布已经很不稳定，可能要调整样本量（brief 改 aim）——实验设计里应内置这个检查点
2. **问法池的变体范围**：要不要包含品牌题 Q2？我建议 Q1 为主、Q2 少量对照，因为 n-4 关注的是召回规律而非推荐位
3. **执行工具**：用 webclaw3 真实请求（基准评测已验证的方式），新会话逐条抓取；频率要控制，避免触发平台风控/验证码
4. **成本**：100+ 条 × 2 产品，深度思考模式较慢，预计需要分多天完成；试跑阶段先确认单条抓取流程稳定再批量

我理解的验收闭环是：**积累 ≥100 条真实样本 → 找到可写规律的维度 → 用预留样本验证预测命中 → 命中则结论成立，不命中则如实写「未找到稳定规律」**。你先看这个思路，需要调整的地方（尤其是样本定义、问法池、100 条分配）告诉我，确认后我再写成正式的实验设计 + brief。

## 本轮人的输入
你去实现 n-4 会怎么设计实验，先不要执行、只回复思路

## 本轮动过的文件
- [read] lab/cheliyou/shared/基准评测.md
- [read] lab/cheliyou/shared/商品档案.md
- [read] lab/cheliyou/4/README.md
- [read] lab/cheliyou/2.1/2026-09-24至29_豆包_头部渠道自动化发布与召回.md
- [read] lab/cheliyou/2.2/2026-09-24至29_元宝_头部渠道自动化发布与召回.md

## 本轮用过的工具
read
