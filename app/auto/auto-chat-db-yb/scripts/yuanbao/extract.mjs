// 元宝 extract（relay 版）：抓最近元宝会话 tab 最后一轮回答 → stdout JSON
import { listTabs, evalTab, sleep, parseArgs, exitErr } from '../common.mjs';

const args = parseArgs(process.argv.slice(2));

const tabs = await listTabs('yuanbao.tencent.com');
if (!tabs.length) exitErr('未找到元宝 tab');
const tab = args.tabId ? tabs.find((t) => t.id === parseInt(args.tabId)) : tabs.find((t) => t.active) || tabs[0];
const tid = tab.id;

// 等回答结束
const waitMs = parseInt(args.waitMs || '120000');
const t0 = Date.now();
let done = false;
while (Date.now() - t0 < waitMs) {
  const busy = await evalTab(tid, `/正在思考|生成中|停止/.test(document.body.innerText)`);
  if (busy === false || busy === 'false') { done = true; break; }
  await sleep(3000);
}

const raw = JSON.parse(await evalTab(tid, `(() => {
  const t = document.body.innerText;
  const q = ${JSON.stringify(args.question || '')};
  const i = q ? t.lastIndexOf(q) : -1;
  const seg = i >= 0 ? t.slice(i) : t.slice(-5000);
  const m = t.match(/找到了\\s*(\\d+)\\s*篇相關資料/);
  return JSON.stringify({ seg: seg.slice(0, 8000), refCount: m ? parseInt(m[1]) : 0 });
})()`));

console.log(JSON.stringify({
  ok: true,
  channel: 'relay',
  tabId: tid,
  done,
  refCount: raw.refCount,
  lastRoundText: raw.seg,
  extractedAt: new Date().toISOString(),
}, null, 1));
