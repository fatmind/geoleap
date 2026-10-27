// 豆包 send（relay 版）：拿前台 tab（优先新建）→ 设模式 → execCommand 输入 → JS click 发送 → 等会话建立
// 用法: node send.mjs --text "问题" [--mode quick|expert] [--timeoutMs 45000]
import { ensureActiveTab, evalTab, pointerSeqCode, sleep, parseArgs, exitErr } from '../common.mjs';

const args = parseArgs(process.argv.slice(2));
const text = args.text;
if (!text) exitErr('缺少 --text');

const URL_HOME = 'https://www.doubao.com/chat/';
const healthCode = `JSON.stringify({vis: document.visibilityState, healthy: !!document.querySelector('.ProseMirror')})`;

const { tabId, fresh } = await ensureActiveTab('doubao.com/chat', URL_HOME, healthCode);

// 1. 设模式（豆包模式按会话生效；菜单要 pointer 事件序列才开）
if (args.mode) {
  const modeMap = { quick: '快速', expert: '專家' };
  const want = modeMap[args.mode];
  if (!want) exitErr(`--mode 只支持 quick|expert，收到 ${args.mode}`);
  // 新 tab React 渲染滞后：先等模式按钮出现（最多 12s）
  let modeBtn = false;
  for (let i = 0; i < 24; i++) {
    await sleep(500);
    const has = await evalTab(tabId, `!!document.querySelector('[data-testid=chat_input_action_model]')`);
    if (has === true) { modeBtn = true; break; }
  }
  if (!modeBtn) exitErr(`模式按钮 12s 内未出现（React 未渲染）`);
  const cur = await evalTab(tabId, `(document.querySelector('[data-testid=chat_input_action_model]')||{textContent:'?'}).textContent.trim()`);
  if (cur !== want) {
    // pointer 序列打开菜单
    const opened = await evalTab(tabId, pointerSeqCode(`document.querySelector('[data-testid=chat_input_action_model]')`));
    if (opened !== 'ok') exitErr(`模式按钮 pointer 序列失败: ${opened}`);
    await sleep(800);
    // 点目标选项
    const pick = await evalTab(tabId, `(() => {
      const sp=[...document.querySelectorAll('span')].filter(e=>(e.textContent||'').trim()===${JSON.stringify(want)} && e.getBoundingClientRect().width>0 && e.getBoundingClientRect().y<720).pop();
      if(!sp) return 'no-option';
      const el=sp.closest('div.h-38') || sp.parentElement.parentElement;
      const o = {bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true};
      el.dispatchEvent(new PointerEvent('pointerdown', o));
      el.dispatchEvent(new MouseEvent('mousedown', o));
      el.dispatchEvent(new PointerEvent('pointerup', o));
      el.dispatchEvent(new MouseEvent('mouseup', o));
      el.dispatchEvent(new MouseEvent('click', o));
      return 'picked';
    })()`);
    if (pick !== 'picked') exitErr(`模式菜单里找不到「${want}」: ${pick}`);
    await sleep(500);
  }
  const modeNow = await evalTab(tabId, `(document.querySelector('[data-testid=chat_input_action_model]')||{textContent:'?'}).textContent.trim()`);
  if (modeNow !== want) exitErr(`模式切换失败：期望 ${want}，实际 ${modeNow}`);
}

// 2. 输入：execCommand insertText 进 ProseMirror + 补 input 事件（relay 全 JS 链路）
const typed = await evalTab(tabId, `(() => {
  const pm = document.querySelector('.ProseMirror');
  if (!pm) return 'no-editor';
  pm.focus();
  document.execCommand('insertText', false, ${JSON.stringify(text)});
  pm.dispatchEvent(new Event('input', {bubbles: true}));
  return 'typed';
})()`);
if (typed !== 'typed') exitErr(`输入失败: ${typed}`);

// 3. 等发送按钮出现并点亮（新 tab 上 React 渲染可能滞后 1-2 拍）
let ready = false;
for (let i = 0; i < 16; i++) {
  await sleep(500);
  const st = JSON.parse(await evalTab(tabId, `(() => {
    const b = document.querySelector('[data-testid=chat_input_send_button]');
    const pm = document.querySelector('.ProseMirror');
    return JSON.stringify({present: !!b, dis: b ? b.disabled : null, pm: (pm.textContent||'').slice(0,50)});
  })()`));
  if (st.present && st.dis === false && st.pm === text) { ready = true; break; }
  if (i === 15) exitErr(`发送按钮未就绪: ${JSON.stringify(st)}`);
}

// 4. JS click 发送
await evalTab(tabId, `(() => { document.querySelector('[data-testid=chat_input_send_button]').click(); return 'clicked'; })()`);

// 5. 等发送成功：编辑器清空 + URL 变会话页
const timeoutMs = parseInt(args.timeoutMs || '45000');
const t0 = Date.now();
while (Date.now() - t0 < timeoutMs) {
  await sleep(800);
  const st = JSON.parse(await evalTab(tabId, `(() => {
    const pm = document.querySelector('.ProseMirror');
    return JSON.stringify({pmEmpty: (pm.textContent||'')==='', url: location.href});
  })()`));
  if (st.pmEmpty && /doubao\.com\/chat\/\d+/.test(st.url)) {
    console.log(JSON.stringify({ ok: true, tabId, fresh, url: st.url, mode: args.mode || '(tab当前)', sentAt: new Date().toISOString() }));
    process.exit(0);
  }
}
exitErr('发送未确认（编辑器未清空或 URL 未变）');
