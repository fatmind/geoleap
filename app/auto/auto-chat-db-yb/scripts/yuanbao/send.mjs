// 元宝 send（relay 版）：拿前台 tab（优先新建）→ 设模式 → execCommand 输入 Quill → JS click 发送 → 等会话建立
// 用法: node send.mjs --text "问题" [--mode quick|deep] [--timeoutMs 30000]
import { ensureActiveTab, evalTab, sleep, parseArgs, exitErr } from '../common.mjs';

const args = parseArgs(process.argv.slice(2));
const text = args.text;
if (!text) exitErr('缺少 --text');

const URL_HOME = 'https://yuanbao.tencent.com/';
const healthCode = `JSON.stringify({vis: document.visibilityState, healthy: !!document.querySelector('.ql-editor')})`;

const { tabId, fresh } = await ensureActiveTab('yuanbao.tencent.com', URL_HOME, healthCode);

// 1. 设模式（可选）：按钮 JS click 开下拉，选项 JS click 选中
if (args.mode) {
  const modeMap = { quick: '快速回答', deep: '深度思考' };
  const want = modeMap[args.mode];
  if (!want) exitErr(`--mode 只支持 quick|deep，收到 ${args.mode}`);
  const cur = await evalTab(tabId, `(document.querySelector('[data-thinking-mode-switcher-trigger]')||{textContent:'?'}).textContent.trim()`);
  if (cur !== want) {
    await evalTab(tabId, `(() => { document.querySelector('[data-thinking-mode-switcher-trigger]').click(); return 'toggled'; })()`);
    await sleep(700);
    const pick = await evalTab(tabId, `(() => {
      const dd=[...document.querySelectorAll('div')].find(e=>String(e.className).includes('z-[2500]') && e.getBoundingClientRect().width>0 && e.textContent.includes(${JSON.stringify(want)}));
      if(!dd) return 'no-dropdown';
      const opt=[...dd.querySelectorAll('button')].find(b=>b.textContent.includes(${JSON.stringify(want)}));
      if(!opt) return 'no-option';
      opt.click();
      return 'picked';
    })()`);
    if (pick !== 'picked') exitErr(`模式下拉里找不到「${want}」: ${pick}`);
    await sleep(500);
  }
  const modeNow = await evalTab(tabId, `(document.querySelector('[data-thinking-mode-switcher-trigger]')||{textContent:'?'}).textContent.trim()`);
  if (modeNow !== want) exitErr(`模式切换失败：期望 ${want}，实际 ${modeNow}`);
}

// 2. 输入 Quill：focus + execCommand insertText + 补 input 事件（Quill 内部模型同步靠 input）
const typed = await evalTab(tabId, `(() => {
  const q = document.querySelector('.ql-editor');
  if (!q) return 'no-editor';
  q.focus();
  document.execCommand('insertText', false, ${JSON.stringify(text)});
  q.dispatchEvent(new Event('input', {bubbles: true}));
  return 'typed';
})()`);
if (typed !== 'typed') exitErr(`输入失败: ${typed}`);

// 3. 等发送按钮解除 disabled
let ready = false;
for (let i = 0; i < 16; i++) {
  await sleep(500);
  const st = JSON.parse(await evalTab(tabId, `(() => {
    const b = document.querySelector('#yuanbao-send-btn');
    const q = document.querySelector('.ql-editor');
    return JSON.stringify({present: !!b, dis: b ? /disabled/.test(b.className) : null, ql: (q.textContent||'').slice(0,50)});
  })()`));
  if (st.present && st.dis === false && st.ql === text) { ready = true; break; }
  if (i === 15) exitErr(`发送按钮未就绪: ${JSON.stringify(st)}`);
}

// 4. JS click 发送
await evalTab(tabId, `(() => { document.querySelector('#yuanbao-send-btn').click(); return 'clicked'; })()`);

// 5. 等发送成功：编辑器清空
const timeoutMs = parseInt(args.timeoutMs || '30000');
const t0 = Date.now();
while (Date.now() - t0 < timeoutMs) {
  await sleep(800);
  const st = JSON.parse(await evalTab(tabId, `JSON.stringify({qlEmpty: (document.querySelector('.ql-editor')||{textContent:'x'}).textContent===''})`));
  if (st.qlEmpty) {
    console.log(JSON.stringify({ ok: true, tabId, fresh, mode: args.mode || '(tab当前)', sentAt: new Date().toISOString() }));
    process.exit(0);
  }
}
exitErr('发送未确认（编辑器未清空）');
