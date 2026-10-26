#!/usr/bin/env node
// dsh web profile 启动器：白名单环境变量（剥离宿主注入的 CODEBUDDY_*/QODER_*/NODE_OPTIONS 等），
// 从 dsh-home/.credentials.yaml 注入 key，起 web 界面。
// 用法：node start_dsh.mjs   （在用户自己的终端跑即可，脚本自身保证环境干净）
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const APP = "/Users/shijian/dev/open/geoleap/app";
const DSH_HOME = path.join(APP, "dsh-home");
const BIN = path.join(DSH_HOME, "profiles/web/node_modules/@deepseek-ai/dsh/lib/bin.js");

if (!fs.existsSync(BIN)) {
  console.error(`dsh bin not found: ${BIN}（先在 profiles/web 里 pnpm install）`);
  process.exit(1);
}

let key = "";
try {
  const raw = fs.readFileSync(path.join(DSH_HOME, ".credentials.yaml"), "utf8");
  // 兼容三种写法：顶层键、dsh 重写后 refs: 下的缩进键、纯裸 key
  const m = raw.match(/^\s*ZIJIE_TOKENPLAN_API_KEY:\s*(.+)$/m);
  if (m) key = m[1].trim();
  else if (!raw.includes(":") && raw.trim()) key = raw.trim();
} catch {}
if (!key) {
  console.error(`no ZIJIE_TOKENPLAN_API_KEY in ${DSH_HOME}/.credentials.yaml`);
  process.exit(1);
}

// 干净环境白名单：只保留无害变量，宿主注入（CODEBUDDY_*/QODER_*/MCP/NODE_OPTIONS）全部剥掉
const ALLOW = ["HOME", "PATH", "USER", "LOGNAME", "SHELL", "TERM", "TERM_PROGRAM", "LANG", "LC_ALL", "TMPDIR", "SSH_AUTH_SOCK", "DISPLAY"];
const env = {};
for (const k of ALLOW) if (process.env[k] !== undefined) env[k] = process.env[k];
env.DSH_HOME = DSH_HOME;
env.DSH_PERMISSION_MODE = "danger-full-access";
env.ZIJIE_TOKENPLAN_API_KEY = key;

const child = spawn(process.execPath, [BIN, "--profile", "web"], {
  env,
  stdio: "inherit",
});
child.on("exit", (code) => process.exit(code ?? 1));
