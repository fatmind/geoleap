#!/usr/bin/env node
// 从官方 checkout 构建 repeat-tool-reminder 产物并同步到 geoleap dsh-home。
// 用法：node sync.mjs
// 前置：~/dev/open/deepseek-harness 已 pnpm install。
// 顺序不能反：tsdown 打包的是 tsc 产出的 lib/types/ 中间产物，
// 直接跑 tsdown 会拿旧缓存（2026-10-27 踩过）。
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const REPO = "/Users/shijian/dev/open/deepseek-harness";
const PKG = path.join(REPO, "packages/guard/repeat-tool-reminder");
const DEST = "/Users/shijian/dev/open/geoleap/app/dsh-home/profiles/web/node_modules/@deepseek-ai/dsh-repeat-tool-reminder";

function run(cmd, cwd) {
  console.log(`$ ${cmd}`);
  execSync(cmd, { cwd, stdio: "inherit" });
}

// 1. 前置检查
if (!fs.existsSync(path.join(REPO, "package.json"))) {
  console.error(`官方 checkout 不存在: ${REPO}`);
  process.exit(1);
}
if (!fs.existsSync(path.join(DEST, "package.json"))) {
  console.error(`geoleap 侧目标包不存在: ${DEST}`);
  process.exit(1);
}
const src = path.join(PKG, "src/index.ts");
if (!fs.existsSync(src)) {
  console.error(`源码不存在: ${src}`);
  process.exit(1);
}

// 2. 构建：先 tsc 再 tsdown（顺序是坑）
run("npx tsc -b packages/guard/repeat-tool-reminder/tsconfig.json", REPO);
run("npx tsdown", REPO);

// 3. 校验构建产物包含新代码（防止又打到旧缓存）
const built = fs.readFileSync(path.join(PKG, "lib/index.js"), "utf8");
for (const marker of ["AttemptWatch", "Degenerate output detected"]) {
  if (!built.includes(marker)) {
    console.error(`构建产物缺少新代码标记 "${marker}"——tsdown 可能拿了旧缓存，检查 tsc 是否真的重编了`);
    process.exit(1);
  }
}
console.log("构建产物校验通过（含 AttemptWatch / Degenerate output detected）");

// 4. 同步：只拷运行时需要的文件，多余产物清掉
fs.copyFileSync(path.join(PKG, "lib/index.js"), path.join(DEST, "lib/index.js"));
fs.copyFileSync(path.join(PKG, "lib/types/index.d.ts"), path.join(DEST, "lib/types/index.d.ts"));
for (const extra of ["lib/types/index.js", "lib/types/index.js.map"]) {
  const p = path.join(DEST, extra);
  if (fs.existsSync(p)) fs.rmSync(p);
}

// 5. diff 校验同步结果
for (const f of ["lib/index.js", "lib/types/index.d.ts"]) {
  const a = fs.readFileSync(path.join(PKG, f));
  const b = fs.readFileSync(path.join(DEST, f));
  if (!a.equals(b)) {
    console.error(`同步校验失败: ${f} 两边不一致`);
    process.exit(1);
  }
}
console.log("同步完成并校验一致：lib/index.js + lib/types/index.d.ts");
console.log("提醒：dsh 是常驻进程，需要重启（杀掉后 node app/start.mjs）才加载新产物。");
