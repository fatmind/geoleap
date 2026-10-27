#!/usr/bin/env node
// 把关 headless 启动器：起一个 kimi-k3 的独立 dsh 会话，只判断、写 direction.md，不干预。
// 用法：node run_gatekeeper.mjs <round.md 路径> <direction.md 输出路径>
// 环境变量（gate_stop.mjs 传入）：GATE_SESSION=<sid> GATE_TURN=<N>
// 由 gate_stop.mjs 调起（spawn 后 hook 立即退出，本进程完全独立），也可手动单独跑。
// 职责：跑把关 dsh 会话 → direction.md 产出后重建面板索引（gate_index.mjs）；失败/超时写 turn-<N>/error.md。
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { rebuildGateIndex } from "./gate_index.mjs";

const APP = "/Users/shijian/dev/open/geoleap/app";
const PROJECT = "/Users/shijian/dev/open/geoleap";
const DSH_HOME = path.join(APP, "dsh-home");
const ROUND_PATH = process.argv[2];
const DIRECTION_PATH = process.argv[3];
const SESSION = process.env.GATE_SESSION || "";
const TURN = process.env.GATE_TURN || "";
const DSH_DEADLINE_MS = 900_000; // 把关会话兜底超时，防挂死
if (!ROUND_PATH || !DIRECTION_PATH) {
  console.error("usage: node run_gatekeeper.mjs <round.md path> <direction.md out path>");
  process.exit(1);
}

function log(msg) {
  // stderr 已被 gate_stop 重定向到 logs/gatekeeper_run.log；手动跑时落终端
  console.error(`${new Date().toISOString()} run_gatekeeper: ${msg}`);
}

function pad(n) { return String(n).padStart(2, "0"); }

function failLatest(reason) {
  const now = new Date();
  const hhmmss = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  // 失败也落成 error.md，让面板列表能看到这一轮（success 走 direction.md）
  try {
    const errPath = path.join(path.dirname(DIRECTION_PATH), "error.md");
    fs.mkdirSync(path.dirname(errPath), { recursive: true });
    fs.writeFileSync(errPath, `把关失败（turn ${TURN}，${hhmmss}）：${reason}\n本轮 dsh 输出已放行展示，请人工复核；记录见 app/logs/gatekeeper_run.log。\n`);
  } catch {}
}

// 凭证：从 dsh-home/.credentials.yaml 读；兼容顶层键 / dsh 重写后的 refs 缩进键 / 裸 key
const credPath = path.join(DSH_HOME, ".credentials.yaml");
let key = "";
try {
  const raw = fs.readFileSync(credPath, "utf8");
  const m = raw.match(/^\s*ZIJIE_TOKENPLAN_API_KEY:\s*(.+)$/m);
  if (m) key = m[1].trim();
  else if (!raw.includes(":") && raw.trim()) key = raw.trim();
} catch {}
if (!key) {
  log(`no ZIJIE_TOKENPLAN_API_KEY in ${credPath}`);
  failLatest(`读不到 ZIJIE_TOKENPLAN_API_KEY`);
  rebuildGateIndex(PROJECT, SESSION);
  process.exit(1);
}

const BIN = path.join(DSH_HOME, "profiles/gate/node_modules/@deepseek-ai/dsh/lib/bin.js");
if (!fs.existsSync(BIN)) {
  log(`dsh bin not found: ${BIN}（先在 profiles/gate 里 pnpm install）`);
  process.exit(1);
}

// 提示词：模板 + round/direction 路径
const template = fs.readFileSync(path.join(APP, "gatekeeper", "prompt.md"), "utf8");
const prompt = template
  .replaceAll("{ROUND_PATH}", path.relative(PROJECT, ROUND_PATH))
  .replaceAll("{DIRECTION_PATH}", path.relative(PROJECT, DIRECTION_PATH));

// 干净环境白名单：剥离宿主注入（CODEBUDDY_*/QODER_*/NODE_OPTIONS 等）
const ALLOW = ["HOME", "PATH", "USER", "LOGNAME", "SHELL", "TERM", "LANG", "LC_ALL", "TMPDIR", "SSH_AUTH_SOCK"];
const env = {};
for (const k of ALLOW) if (process.env[k] !== undefined) env[k] = process.env[k];
env.DSH_HOME = DSH_HOME;
env.DSH_PERMISSION_MODE = "danger-full-access";
env.ZIJIE_TOKENPLAN_API_KEY = key;

// headless 用法：dsh --profile gate "任务文本"（task 是位置参数，不是 -p）
const startedAt = Date.now();
const child = spawn(process.execPath, [BIN, "--profile", "gate", prompt], {
  cwd: PROJECT,
  env,
  stdio: ["ignore", "inherit", "inherit"],
});

let killed = false;
const timer = setTimeout(() => {
  killed = true;
  try { child.kill("SIGKILL"); } catch {}
}, DSH_DEADLINE_MS);

child.on("exit", () => {
  clearTimeout(timer);
  const elapsed = Math.round((Date.now() - startedAt) / 1000);
  let body = "";
  try {
    if (fs.existsSync(DIRECTION_PATH)) body = fs.readFileSync(DIRECTION_PATH, "utf8");
  } catch {}
  if (killed) {
    log(`FAIL deadline ${DSH_DEADLINE_MS / 1000}s killed`);
    failLatest(`把关会话超过 ${DSH_DEADLINE_MS / 1000} 秒被强杀`);
  } else if (body.trim()) {
    log(`OK elapsed=${elapsed}s`);
  } else {
    log(`FAIL exit without direction.md elapsed=${elapsed}s`);
    failLatest(`把关会话退出但没有产出意见`);
  }
  rebuildGateIndex(PROJECT, SESSION);
  process.exit(0);
});
