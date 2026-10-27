// 豆包 extract（relay 版）：抓最近豆包会话 tab 最后一轮回答 → stdout JSON
// 字段对齐 n-4 样本格式：是否搜索/搜索词/引用列表/正文全文（是否召回、点名、吸收说法由 dsh 判断）
import { listTabs, evalTab, sleep, parseArgs, exitErr } from '../common.mjs';

const args = parseArgs(process.argv.slice(2));

const tabs = await listTabs('doubao.com/chat');
if (!tabs.length) exitErr('未找到豆包 tab');
// 会话页优先（/chat/<id>）；传 --tabId 指定
const tab = args.tabId
  ? tabs.find((t) => t.id === parseInt(args.tabId))
  : tabs.find((t) => /doubao\.com\/chat\/\d+/.test(t.url)) || tabs.find((t) => t.active) || tabs[0];
if (!tab) exitErr('未找到豆包会话 tab');
const tid = tab.id;

// 等回答结束：「正在思考/正在搜尋/停止生成」消失
const waitMs = parseInt(args.waitMs || '180000');
const t0 = Date.now();
let done = false;
while (Date.now() - t0 < waitMs) {
  const busy = await evalTab(tid, `/正在思考|正在搜尋|正在生成|停止生成/.test(document.body.innerText)`);
  if (busy === false || busy === 'false') { done = true; break; }
  await sleep(3000);
}

const raw = JSON.parse(await evalTab(tid, `(() => {
  const main = document.querySelector('main');
  const t = main ? main.innerText : document.body.innerText;
  const q = ${JSON.stringify(args.question || '')};
  const qIdx = q ? t.lastIndexOf(q) : -1;
  const seg = qIdx >= 0 ? t.slice(qIdx) : t.slice(-4000);
  const m = seg.match(/已搜尋\\s*(\\d+)\\s*個關鍵字/);
  return JSON.stringify({ seg: seg.slice(0, 8000), searchedCount: m ? parseInt(m[1]) : 0 });
})()`));

console.log(JSON.stringify({
  ok: true,
  channel: 'relay',
  tabId: tid,
  url: tab.url,
  done,
  searchedCount: raw.searchedCount,
  lastRoundText: raw.seg,
  extractedAt: new Date().toISOString(),
  note: '搜索词/引用列表若 searchedCount>0 但正文无展开内容，需先展开「已搜尋 N 個關鍵字」再重跑 extract',
}, null, 1));
