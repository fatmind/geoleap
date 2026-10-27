---
name: auto-chat-db-yb
description: >-
  车丽友 n-4 复测采样：脚本化驱动豆包/元宝（doubao.com / yuanbao.tencent.com）设置模式、发送问题、抓取回答与引用字段。
  当需要给豆包或元宝发消息做召回复测、抓取「是否搜索/搜索词/引用列表/正文」样本字段时使用。
  触发关键词：复测、采样、发送问题到豆包、发送问题到元宝、召回样本、轮次复测。
  只在本机自用（CDP 驱动用户已登录 Chrome，走 cdp-proxy :3456）。
---

# auto-chat-db-yb

车丽友 n-4 复测采样：脚本化驱动豆包/元宝发送问题并抓取召回结果。**只在本机自用，不上架 ClawHub/SkillHub**（品牌词 + 平台自动化敏感）。

源码目录：`geoleap/app/auto/auto-chat-db-yb/`，软链安装到两处：`~/.workbuddy/skills/auto-chat-db-yb`（WorkBuddy）、`~/.agents/skills/auto-chat-db-yb`（dsh，user-agents 根 `$DSH_AGENTS_HOME/skills` 默认 `~/.agents/skills`）。排查与链路记录见同目录 `2026-10-27_豆包元宝_轮3发送卡死排查与链路打通.md`（lab 原件在 `geoleap/lab/cheliyou/4/`）。

## 定位

n-4 验收标准要求同一问题分时间/变问法积累 >=100 条样本。人工每轮拼 CDP 调用不可持续，本 skill 把「设模式 → 输入 → 发送 → 等回复 → 抓样本字段」固化成命令。召回判断和结论仍由 dsh/人做，本 skill 只做操作和取数。

## 前置条件

1. cdp-proxy 运行在 `:3456`（`webclaw3 cdp-start`），Chrome 带远程调试端口。
2. **豆包/元宝 tab 必须已登录**；首次使用先用 doctor 确认两个 tab 都在。
3. 发送类操作前脚本会自动 `/activate` 把 tab 激活到前台——**后台 tab rAF 冻结会导致 React 状态不刷新、发送按钮永远 disabled（轮3 卡死根因）**，这是硬前置。
4. curl 环境注入 HTTP_PROXY 时必须 `--noproxy '*'`（脚本已内置）。

## 结构（豆包/元宝完全分开）

```
scripts/
  common.mjs          共享底层：HTTP 调 cdp-proxy（activate/eval/aria/clickAt）
  doubao/
    send.mjs          设模式 → 输入 → 发送 → 等会话建立
    extract.mjs       抓搜索词/引用列表/正文文本 → JSON
    doctor.mjs        tab 在位、登录态、编辑器结构自检
  yuanbao/
    send.mjs / extract.mjs / doctor.mjs   同上，元宝侧实现
```

两家页面结构差异大（tiptap ProseMirror vs Quill；按钮 data-testid vs #yuanbao-send-btn；模式菜单机制不同），不做统一抽象，各自直接写。

## 用法

```bash
# 自检（两平台各跑一次）
node scripts/doubao/doctor.mjs
node scripts/yuanbao/doctor.mjs

# 发送（默认新建会话；--mode 豆包: quick|expert，元宝: quick|deep）
node scripts/doubao/send.mjs --text "Q3 文本" --mode expert
node scripts/yuanbao/send.mjs --text "Q3 文本" --mode deep

# 抓取当前会话最后一轮回答 → stdout JSON
node scripts/doubao/extract.mjs
node scripts/yuanbao/extract.mjs
```

send 输出 JSON：`{ok, url, mode, sentAt}`；发送失败非 0 退出并给 reason（按钮 disabled 超时/会话未建立/重复发送风险）。

## 关键约定（实测踩坑，见 geoleap lab/cheliyou/4/2026-10-27 记录）

1. **每轮发送前必须 activate**，否则输入不同步、按钮常 disabled。
2. **发送前查重**：豆包检查 URL 是否已是会话页且编辑器为空；元宝检查会话列表顶部标题是否等于待发文本。已存在说明上轮已发出，跳过避免重复。
3. 发送成功判定：编辑器清空 + 豆包 URL 变 `/chat/<id>`（元宝：会话列表顶部新增）。回复生成要 10~120s，等待循环里轮询，不固定 sleep。
4. 豆包模式按钮文本就是当前模式（快速/專家）；元宝模式按钮文本为「深度思考/快速回答」，激活背景 rgba(0,178,89,0.05)。发送前校验实际模式，不符则切换并复核。
5. 豆包專家回复会搜索（等待时间 1~3 分钟）；样本字段「是否搜索/搜索词/引用列表」从 `已搜尋 N 個關鍵字` 展开区抓取。
6. 抓取用 `document.body.innerText` 或 main 区域文本，不要用 `textContent`（含 script 内容会误判）。
