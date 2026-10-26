#!/usr/bin/env node
// Stop hook + 独立 worker：to_human 拦截（影子模式）。
// 层次：session（dsh 会话）→ turn（人一次输入 → dsh 完整回复）→ round 数据。
//
// 实测定论（2026-10-25，session-2f220dbf turn1/turn2 两次取证）：
//   1) dsh 要等 Stop hook 返回之后，才把本 turn 收尾事件（最终回复 + turn/end）
//      flush 进会话文件。在 Stop hook 里轮询等 turn/end = 死锁
//      （turn2 实测 hook 挂着 6 分钟，turn/end 一直不落盘，UI 一直转圈）。
//   2) Stop 触发瞬间，文件里可能连最终回复都还没有（turn1 实测：提取到的只有
//      流式中间态，最终长回复缺失，喂给把关的输入是错的）。
//   所以拆成两段：
//   - Stop hook（同步段）：只定位 session/turn，spawn 独立 worker，立即退出；
//   - worker（异步段）：hook 退出后 dsh 才 flush，轮询等 turn/end 出现（几十秒内），
//     再提取完整输出 → 写 round.md → 起把关（run_gatekeeper 自己负责产出并同步面板）。
//
// 数据结构：
//   work/discuss/<session-id>/turn-<N>/round.md        本 turn 人的输入 + dsh 输出原文（md 代码块包裹）+ 动过的文件
//   work/gatekeeper/<session-id>/turn-<N>/direction.md 本 turn 的把关意见
//   work/gatekeeper/<session-id>/index.json            面板列表索引（gate_index.mjs 重建）
// 失败不 deny/exit 2（T10 实测 Stop 回灌死循环 149 次），失败写 turn-<N>/error.md 后 exit 0。
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawn } from "node:child_process";
import { rebuildGateIndex } from "./gate_index.mjs";

const APP = "/Users/shijian/dev/open/geoleap/app";
const PROJECT = "/Users/shijian/dev/open/geoleap";
const SESSIONS_DIR = path.join(APP, "dsh-home/sessions");
const LOGS = path.join(APP, "logs");
const WORK = path.join(PROJECT, "work");
const TURN_WAIT_MS = 240_000; // worker 等本 turn 的 turn/end 落盘的上限（hook 退出后几十秒内应出现）
const TURN_POLL_MS = 3_000;

function readStdinJson() {
  try { return JSON.parse(fs.readFileSync(0, "utf8")); } catch { return {}; }
}

function log(msg) {
  try { fs.appendFileSync(path.join(LOGS, "gate_hook.log"), `${new Date().toISOString()} ${msg}\n`); } catch {}
}

// session.v4.jsonl.zstd 是多帧 zstd 拼接（每批事件一帧）；Node 的解压 API 只解第一帧，
// 必须按帧魔数 0x28B52FFD 切开逐帧解。末尾"写了一半的帧"解压失败就跳过。
function decompressSession(buf) {
  const MAG = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
  const parts = [];
  let pos = 0;
  for (;;) {
    const idx = buf.indexOf(MAG, pos);
    if (idx < 0) break;
    try {
      parts.push(zlib.zstdDecompressSync(buf.subarray(idx)).toString("utf8"));
      pos = idx + 4;
    } catch { pos = idx + 1; }
  }
  return parts.join("");
}

function parseEvents(raw) {
  const events = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try { events.push(JSON.parse(line)); } catch {}
  }
  return events;
}

function findSessionFile(sid) {
  if (!/^[A-Za-z0-9_-]+$/.test(sid)) return null;
  if (!fs.existsSync(SESSIONS_DIR)) return null;
  for (const slug of fs.readdirSync(SESSIONS_DIR)) {
    const f = path.join(SESSIONS_DIR, slug, sid, "session.v4.jsonl.zstd");
    if (fs.existsSync(f)) return f;
  }
  return null;
}

function pad(n) { return String(n).padStart(2, "0"); }

function failPanel(sid, turnNo, reason) {
  // 失败落成 turn-<N>/error.md，面板列表照常能看到这一轮（成功走 direction.md）
  try {
    const turnDir = path.join(WORK, "gatekeeper", sid, `turn-${turnNo}`);
    fs.mkdirSync(turnDir, { recursive: true });
    const now = new Date();
    const hhmmss = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    fs.writeFileSync(path.join(turnDir, "error.md"),
      `把关失败（turn ${turnNo}，${hhmmss}）：${reason} 本轮 dsh 输出已放行展示，请人工复核；` +
      `记录见 app/logs/gate_hook.log。\n`);
    rebuildGateIndex(PROJECT, sid);
  } catch {}
}

// ---------- 异步段：worker（hook 退出后 dsh 才 flush，所以由 worker 等待与提取） ----------
async function worker(sid, turnNo, sessionFile) {
  // 等 turn/end 落盘（本 turn 内容 flush 完毕的唯一可靠信号）
  let flushed = false;
  const started = Date.now();
  while (Date.now() - started < TURN_WAIT_MS) {
    try {
      const events = parseEvents(decompressSession(fs.readFileSync(sessionFile)));
      if (events.some((e) => e.type === "turn/end" && e.data && e.data.turn === turnNo)) { flushed = true; break; }
    } catch {}
    await new Promise((r) => setTimeout(r, TURN_POLL_MS));
  }
  if (!flushed) {
    log(`FAIL session=${sid} turn=${turnNo} turn/end not seen in ${TURN_WAIT_MS / 1000}s（hook 退出后），不提取、不把关`);
    failPanel(sid, turnNo, `等了 ${TURN_WAIT_MS / 1000} 秒仍没等到输出完成信号（turn/end）。`);
    return;
  }

  const events = parseEvents(decompressSession(fs.readFileSync(sessionFile)));
  // 提取本 turn 内容：turn/start 之后、turn/end 之前。
  // 人的输入（source.kind=user，注入的 system-reminder/runtime context 不算）也要写进
  // round.md——把关需要用它核对 dsh 是否答其所问（turn4 实测把关意见指出缺这个）。
  const userInputs = [];
  const texts = [];
  const tools = [];
  let inTurn = false;
  for (const e of events) {
    if (e.type === "turn/start" && e.data && e.data.turn === turnNo) { inTurn = true; continue; }
    if (e.type === "turn/end" && e.data && e.data.turn === turnNo) break;
    if (!inTurn) continue;
    if (e.type === "user/message" && e.data && e.data.source && e.data.source.kind === "user") {
      const t = (e.data.content || []).filter((b) => b && b.type === "text").map((b) => b.text || "").join("").trim();
      if (t) userInputs.push(t);
    }
    if (e.type === "assistant/message" && e.data && e.data.message) {
      for (const block of e.data.message.content || []) {
        if (block && block.type === "text" && block.text && block.text.trim()) texts.push(block.text.trim());
      }
    }
    if (e.type === "tool/call" && e.data) {
      const name = e.data.name || e.data.tool || "";
      if (name) tools.push(name);
    }
  }
  const text = texts.join("\n\n");
  if (!text.trim()) { log(`SKIP empty output sid=${sid} turn=${turnNo}`); return; }

  const turnDirName = `turn-${turnNo}`;
  const discussDir = path.join(WORK, "discuss", sid, turnDirName);
  const gateDir = path.join(WORK, "gatekeeper", sid, turnDirName);
  fs.mkdirSync(discussDir, { recursive: true });
  fs.mkdirSync(gateDir, { recursive: true });

  // 写 round.md：开头固定「人类输入 → dsh 输出」两段，内容用四反引号代码块包裹（输出里可能含代码块）
  const FENCE = "````";
  const userInput = userInputs.join("\n\n") || "（本轮没有记录到人的输入）";
  let round = `## 人类输入\n\n${FENCE}\n${userInput}\n${FENCE}\n\n## dsh 输出\n\n${FENCE}\n${text}\n${FENCE}\n`;
  const files = onToolFiles(sid);
  if (files.length) round += `\n## 本轮动过的文件\n${files.join("\n")}\n`;
  if (tools.length) round += `\n## 本轮用过的工具\n${[...new Set(tools)].join("、")}\n`;
  fs.writeFileSync(path.join(discussDir, "round.md"), round);

  // 起把关（完全独立进程，自己负责产出 direction.md 并重建面板索引）
  const gateLog = fs.openSync(path.join(LOGS, "gatekeeper_run.log"), "a");
  const child = spawn(
    process.execPath,
    [path.join(APP, "scripts/run_gatekeeper.mjs"),
      path.join(discussDir, "round.md"),
      path.join(gateDir, "direction.md")],
    {
      detached: true,
      stdio: ["ignore", gateLog, gateLog],
      env: {
        ...process.env,
        GATE_SESSION: sid,
        GATE_TURN: String(turnNo),
      },
    },
  );
  child.unref();
  log(`SPAWN session=${sid} turn=${turnNo} pid=${child.pid}`);
}

function onToolFiles(sid) {
  const f = path.join(LOGS, `tool_log_${sid.replace(/[^A-Za-z0-9_-]/g, "_")}.jsonl`);
  const seen = new Set();
  try {
    for (const line of fs.readFileSync(f, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        const e = JSON.parse(line);
        if (e.path) seen.add(`- [${e.tool || ""}] ${e.path}`);
      } catch {}
    }
    fs.unlinkSync(f);
  } catch {}
  return [...seen];
}

// ---------- 同步段：Stop hook ----------
async function hook() {
  const payload = readStdinJson();
  if (payload.stop_hook_active) return;              // 防回灌
  const sid = String(payload.session_id || "");
  if (!sid || !String(payload.cwd || "").startsWith(PROJECT)) return;

  const sessionFile = findSessionFile(sid);
  if (!sessionFile) { log(`WARN session file not found: sid=${sid}`); return; }

  const events = parseEvents(decompressSession(fs.readFileSync(sessionFile)));
  const lastTurnStart = [...events].reverse().find((e) => e.type === "turn/start" && e.data);
  const turnNo = lastTurnStart ? lastTurnStart.data.turn : null;
  if (turnNo == null) { log(`SKIP no turn/start sid=${sid}`); return; }

  // spawn 独立 worker 后立即退出（hook 不等——等turn/end会死锁，见文件头说明）
  const child = spawn(process.execPath, [path.join(APP, "scripts/gate_stop.mjs")], {
    detached: true,
    stdio: ["ignore", "ignore", "ignore"],
    env: { ...process.env, GATE_WORKER: "1", GATE_SESSION: sid, GATE_TURN: String(turnNo) },
  });
  child.unref();
  log(`HOOK session=${sid} turn=${turnNo} worker pid=${child.pid}`);
}

async function main() {
  if (process.env.GATE_WORKER === "1") {
    const sid = process.env.GATE_SESSION || "";
    const turnNo = Number(process.env.GATE_TURN);
    const sessionFile = findSessionFile(sid);
    if (!sessionFile || !turnNo) { log(`WORKER bad args sid=${sid} turn=${turnNo}`); return; }
    await worker(sid, turnNo, sessionFile);
  } else {
    await hook();
  }
}

process.on("uncaughtException", (e) => {
  try { log(`CRASH ${e && e.stack}`); } catch {}
  process.exit(0);
});

main().then(
  () => process.exit(0),
  (e) => { try { log(`CRASH ${e && e.stack}`); } catch {} process.exit(0); },
);
