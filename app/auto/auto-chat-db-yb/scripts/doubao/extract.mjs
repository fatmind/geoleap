// 豆包 extract：抓当前会话最后一轮回答的样本字段 → stdout JSON
// 字段对齐 n-4 样本格式：是否搜索/搜索词/引用列表/正文全文（是否召回、点名、吸收说法由 dsh 判断）
import { findTargets, evalJS, sleep, parseArgs, exitErr } from '../common.mjs';

const args = parseArgs(process.argv.slice(2));

const tabs = await findTargets('doubao.com/chat');
if (!tabs.length) exitErr('未找到豆包 tab');
const tab = args.targetId ? tabs.find((t) => t.targetId === args.targetId) : tabs.find((t) => /doubao\.com\/chat\/\d+/.test(t.url));
if (!tab) exitErr('未找到豆包会话页 tab（需要 /chat/<id>）');
const tid = tab.targetId;

// 等回答结束：轮到「正在思考/正在搜尋/生成中」消失且出现「對話/圖片生成」输入区文案（或停止增长）
function waitDoneExpr() {
  return `(() => {
    const t = document.body.innerText;
    const busy = /正在思考|正在搜尋|正在生成|停止生成/.test(t);
    return busy ? false : true;
  })()`;
}

const waitMs = parseInt(args.waitMs || '180000');
const t0 = Date.now();
let done = false;
while (Date.now() - t0 < waitMs) {
  const { value } = await evalJS(tid, waitDoneExpr());
  if (value === true) { done = true; break; }
  await sleep(3000);
}

const { value } = await evalJS(tid, `(() => {
  const main = document.querySelector('main');
  const t = main ? main.innerText : document.body.innerText;
  // 最后一轮：取最后一条用户消息的位置
  const qIdx = ${JSON.stringify(args.question || '')} ? t.lastIndexOf(${JSON.stringify(args.question || '')}) : -1;
  const seg = qIdx >= 0 ? t.slice(qIdx) : t.slice(-4000);
  // 搜索块
  const m = seg.match(/已搜尋\\s*(\\d+)\\s*個關鍵字/);
  // 展开搜索区拿搜索词+引用（尝试点击不在这做，只抓已展开内容）
  return JSON.stringify({ seg: seg.slice(0, 8000), searchedCount: m ? parseInt(m[1]) : 0 });
})()`);

const raw = JSON.parse(value);
console.log(JSON.stringify({
  ok: true,
  url: tab.url,
  done,
  searchedCount: raw.searchedCount,
  lastRoundText: raw.seg,
  extractedAt: new Date().toISOString(),
  note: '搜索词/引用列表若 searchedCount>0 但正文无展开内容，需先模拟点击「已搜尋 N 個關鍵字」再重跑 extract',
}, null, 1));
