#!/usr/bin/env node
// PostToolUse hook：登记 dsh 每次写过的文件，供 Stop 时汇总进 round.md。
// 只记录，不拦截、不回灌，永远 exit 0。
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const APP = "/Users/shijian/dev/open/geoleap/app";
const LOGS = path.join(APP, "logs");

try {
  const raw = fs.readFileSync(0, "utf8");
  const p = JSON.parse(raw);
  const sid = String(p.session_id || "nosid").replace(/[^A-Za-z0-9_-]/g, "_");
  const tool = String(p.tool_name || "");
  let ti = p.tool_input || {};
  if (typeof ti === "string") {
    try { ti = JSON.parse(ti); } catch { ti = {}; }
  }
  let target = "";
  for (const k of ["file_path", "path", "filePath", "notebook_path", "command"]) {
    const v = ti[k];
    if (typeof v === "string" && v.trim()) { target = v.trim(); break; }
  }
  if (target) {
    if (target.length > 200) target = target.slice(0, 200);
    fs.mkdirSync(LOGS, { recursive: true });
    const line = JSON.stringify({ ts: Math.floor(Date.now() / 1000), sid, tool, path: target });
    fs.appendFileSync(path.join(LOGS, `tool_log_${sid}.jsonl`), line + "\n");
  }
} catch {
  // 记录失败不影响 dsh，静默放行
  process.exitCode = 0;
}
