---
name: auto-chat-db-yb
description: >-
  车丽友 n-4 复测采样：脚本化驱动豆包/元宝（doubao.com / yuanbao.tencent.com）设置模式、发送问题、抓取回答与引用字段。
  当需要给豆包或元宝发消息做召回复测、抓取「是否搜索/搜索词/引用列表/正文」样本字段时使用。
  触发关键词：复测、采样、发送问题到豆包、发送问题到元宝、召回样本、轮次复测。
  只在本机自用（chrome 扩展 relay 驱动用户已登录 Chrome，走 :3459，全程 JS）。
---

# auto-chat-db-yb

车丽友 n-4 复测采样：脚本化驱动豆包/元宝发送问题并抓取召回结果。**只在本机自用，不上架 ClawHub/SkillHub**（品牌词 + 平台自动化敏感）。

源码目录：`geoleap/app/auto/auto-chat-db-yb/`，软链安装到两处：`~/.workbuddy/skills/auto-chat-db-yb`（WorkBuddy）、`~/.agents/skills/auto-chat-db-yb`（dsh，user-agents 根 `$DSH_AGENTS_HOME/skills` 默认 `~/.agents/skills`）。排查与链路记录见同目录 `2026-10-27_豆包元宝_轮3发送卡死排查与链路打通.md`（lab 原件在 `geoleap/lab/cheliyou/4/`）。

## 定位

n-4 验收标准要求同一问题分时间/变问法积累 >=100 条样本。人工每轮拼调用不可持续，本 skill 把「设模式 → 输入 → 发送 → 等回复 → 抓样本字段」固化成命令。召回判断和结论仍由 dsh/人做，本 skill 只做操作和取数。

## 通道与架构（2026-10-27 晚定稿）

**通道：chrome 扩展 relay（`:3459`），全程 JS，不走 CDP。** 用户拍板：CDP 稳定性差（多窗口下 activateTarget 带不动窗口、Chrome 焦点状态耦合）。relay 的 page.eval 是 JS executeScript，以下链路已实测两家全通：

- 输入：`execCommand('insertText')` + 补发 `input` 事件（Quill/ProseMirror 都同步）。
- 豆包模式菜单：必须 **pointer 事件序列**（pointerdown/mousedown/pointerup/mouseup/click），纯 click 不响应；元宝下拉纯 click 即可。
- 发送：JS click（按钮解锁后有效）。

**架构：每轮新 tab。** `ensureActiveTab` 优先复用当前 active tab（校验 visible+编辑器在位），不可用就 `tab.create({active: true})` 新建前台 tab。新 tab 天然 visible，避开「后台 tab rAF 冻结」「多窗口激活不动」两类故障；闲置重跑时自动换新 tab，不用人守着 Chrome 前台。

## 前置条件

1. relay 运行在 `:3459` 且扩展已连（`curl :3459/api/status` → `extensionConnected:true`）。
2. 豆包/元宝已登录（登录态在 Chrome profile 里，新 tab 直接继承）。
3. 没有豆包/元宝 tab 也能跑——send 会自动新建。

## 结构（豆包/元宝完全分开）

```
scripts/
  common.mjs          共享底层：relay op 封装 + ensureActiveTab + pointer 序列
  doubao/
    send.mjs          设模式 → 输入 → 发送 → 等会话建立
    extract.mjs       抓搜索数/正文文本 → JSON
    doctor.mjs        relay 连接、tab 结构自检
  yuanbao/
    send.mjs / extract.mjs / doctor.mjs   同上，元宝侧实现
```

两家页面结构差异大（tiptap ProseMirror vs Quill；按钮 data-testid vs #yuanbao-send-btn；模式菜单机制不同），不做统一抽象，各自直接写。

## 用法

```bash
# 自检（两平台各跑一次）
node scripts/doubao/doctor.mjs
node scripts/yuanbao/doctor.mjs

# 发送（--mode 豆包: quick|expert，元宝: quick|deep）
node scripts/doubao/send.mjs --text "Q3 文本" --mode expert
node scripts/yuanbao/send.mjs --text "Q3 文本" --mode deep

# 抓取最近会话最后一轮回答 → stdout JSON（--tabId 指定，--question 对齐最后一轮起点）
node scripts/doubao/extract.mjs --question "Q3 文本"
node scripts/yuanbao/extract.mjs --question "Q3 文本"
```

send 输出 JSON：`{ok, tabId, fresh, url, mode, sentAt}`；失败非 0 退出并给 reason。

## 关键约定（实测踩坑，见 geoleap lab/cheliyou/4/2026-10-27 记录）

1. **每轮新 tab**：send 内部 ensureActiveTab；外部循环不需要管 Chrome 前台状态（tab.create 的 active tab 天然 visible）。
2. **发送前查重**：复用旧 tab 时检查会话列表顶部标题是否等于待发文本（元宝）/是否已在会话页（豆包）；新建 tab 无此风险（编辑器必空）。
3. 发送成功判定：编辑器清空 + 豆包 URL 变 `/chat/<id>`。回复生成要 10~120s，extract 里轮询等待，不固定 sleep。
4. 豆包模式按钮文本就是当前模式（快速/專家）；元宝为「深度思考/快速回答」。发送前校验实际模式，不符则切换并复核。**豆包菜单要 pointer 事件序列**。
5. 豆包專家回复会搜索（等待 1~3 分钟）；搜索词/引用列表从 `已搜尋 N 個關鍵字` 展开区抓取。
6. 抓取用 `innerText`，不要用 `textContent`（元宝 body 以 script 字符串开头，会误判）。
