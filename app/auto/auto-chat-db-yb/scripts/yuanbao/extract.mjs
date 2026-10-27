// 元宝 extract：抓当前会话最后一轮回答 → stdout JSON
import { findTargets, activate, evalJS, sleep, parseArgs, exitErr } from '../common.mjs';

const args = parseArgs(process.argv.slice(2));

const tabs = await findTargets('yuanbao.tencent.com');
if (!tabs.length) exitErr('未找到元宝 tab');
const tab = args.targetId ? tabs.find((t) => t.targetId === args.targetId) : tabs[0];
const tid = tab.targetId;

// 等回答结束（元宝：无「正在思考」类字样且出现输入区）
const waitMs = parseInt(args.waitMs || '120000');
const t0 = Date.now();
let done = false;
while (Date.now() - t0 < waitMs) {
  const { value } = await evalJS(tid, `(() => {
    const t=document.body.innerText;
    return /正在思考|生成中|停止/.test(t) ? false : true;
  })()`);
  if (value === true) { done = true; break; }
  await sleep(3000);
}

const { value } = await evalJS(tid, `(() => {
  const t=document.body.innerText;
  const q=${JSON.stringify(args.question || '')};
  const i=q ? t.lastIndexOf(q) : -1;
  const seg=i>=0 ? t.slice(i) : t.slice(-5000);
  const m=t.match(/找到了\\s*(\\d+)\\s*篇相關資料/);
  return JSON.stringify({ seg: seg.slice(0, 8000), refCount: m ? parseInt(m[1]) : 0 });
})()`);

const raw = JSON.parse(value);
console.log(JSON.stringify({
  ok: true,
  done,
  refCount: raw.refCount,
  lastRoundText: raw.seg,
  extractedAt: new Date().toISOString(),
}, null, 1));
