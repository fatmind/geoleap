#!/usr/bin/env node
// SessionStart hook：新会话开启时把计划图和输出要求注入 dsh 上下文。
// 机制：打印 hookSpecificOutput.additionalContext，hook 桥把它注入为一条上下文消息
// （source.kind=hooks-claude-code，不会被 round 提取误认为人的输入）。
// 失败安全：单个文件读失败只跳过该文件，绝不拦截会话启动。
import fs from "node:fs";

const GRAPH = "/Users/shijian/dev/open/geoleap/plan/graph.json";
const REPLY_REQ = "/Users/shijian/dev/open/geoleap/app/auto/reply-requirements.md";

const sections = [];

try {
  const raw = fs.readFileSync(GRAPH, "utf8");
  JSON.parse(raw); // 确认是合法 JSON，坏文件不注入
  sections.push([
    `以下是项目当前计划图 plan/graph.json 的完整内容。`,
    "它是你工作的目标与验收标准的唯一来源：focus 是当前焦点节点。每个节点的 aim 含验收标准，status 为 open/doing/blocked/done/split/dropped。",
    "计划图是背景和验收标准的来源，本轮做什么以人的输入为准。不要因为 focus 指向某个节点就自行开始执行，人明确让你推进时才开工。",
    "你要理解整体目标 -> 过程中方向要不走偏 -> 尽量独立完成 -> 需要协助时，及时暂停找人类，不要死循环 -> 以`验收标准`判断自己是否完成",
    "节点详细结论在 plan/notes/<node-id>.md，实验过程在 lab/，按需去读。",
    "",
    raw,
  ].join("\n"));
} catch {
  // 读不到/解析失败就跳过这部分
}

try {
  const raw = fs.readFileSync(REPLY_REQ, "utf8");
  sections.push([
    "对你的输出要求（对话回复、文档、总结）：",
    "",
    raw,
  ].join("\n"));
} catch {
  // 同上
}

if (sections.length > 0) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: sections.join("\n\n") },
  }));
}
process.exit(0);
